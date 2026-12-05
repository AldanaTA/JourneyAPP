package com.journey.api_rest_v1.service.impl;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.journey.api_rest_v1.domain.users.User;
import com.journey.api_rest_v1.dto.admin.AdminUserDto;
import com.journey.api_rest_v1.dto.admin.AdminUserPageDto;
import com.journey.api_rest_v1.repository.AccessTokenRepository;
import com.journey.api_rest_v1.repository.PasswordResetTokenRepository;
import com.journey.api_rest_v1.repository.RefreshTokenRepository;
import com.journey.api_rest_v1.repository.UserRepository;
import com.journey.api_rest_v1.service.AuthService;
import com.journey.api_rest_v1.service.AuthService.ClientInfo;

/**
 * User management for admins: finding users, blocking and unblocking them, and emailing them a password reset
 * link. Blocking needs a reason, which is emailed to the user (and shown when they try to sign in); unblocking
 * emails them too. Blocking signs the user out everywhere at once (every session and access token is revoked); sign-in,
 * refresh, and password reset already refuse blocked accounts.
 *
 * <p>The head admin (created at first start from ADMIN_PASSWORD) alone grants and removes admin rights and blocks other admins.
 * Nobody can block the head admin or take its admin rights. Who is the head admin is read from the database, not
 * the access token, so it cannot go stale.</p>
 */
@Service
public class AdminUserService {

    public static final int MAX_PAGE_SIZE = 100;
    public static final int MAX_REASON = 1000;

    private static final Logger log = LoggerFactory.getLogger(AdminUserService.class);

    /** Which users to list. */
    public enum Status { ALL, ACTIVE, BLOCKED, ADMIN }

    private static final String LIST_SQL = """
            SELECT u.id, u.display_name, u.email, u.is_admin, u.is_head_admin, u.disabled_at, u.blocked_reason, u.last_login_at, u.created_at,
                   p.provider_subject AS username, (p.id IS NOT NULL) AS has_password,
                   COUNT(*) OVER () AS total
            FROM users u
            LEFT JOIN auth_identities p ON p.user_id = u.id AND p.provider = 'password'
            WHERE (:pattern = ''
                   OR u.display_name ILIKE :pattern ESCAPE '\\'
                   OR u.email ILIKE :pattern ESCAPE '\\'
                   OR p.provider_subject ILIKE :pattern ESCAPE '\\')
              AND (:status = 'ALL'
                   OR (:status = 'ACTIVE' AND u.disabled_at IS NULL)
                   OR (:status = 'BLOCKED' AND u.disabled_at IS NOT NULL)
                   OR (:status = 'ADMIN' AND u.is_admin))
            ORDER BY u.created_at DESC NULLS LAST, u.id
            LIMIT :limit OFFSET :offset
            """;

    private final NamedParameterJdbcTemplate jdbc;
    private final UserRepository users;
    private final RefreshTokenRepository refreshTokens;
    private final AccessTokenRepository accessTokens;
    private final PasswordResetTokenRepository resetTokens;
    private final AuthService authService;
    private final ApplicationEventPublisher events;
    private final MailTemplates mail;
    private final boolean mailConfigured;

    public AdminUserService(NamedParameterJdbcTemplate jdbc, UserRepository users, RefreshTokenRepository refreshTokens,
            AccessTokenRepository accessTokens, PasswordResetTokenRepository resetTokens, AuthService authService,
            ApplicationEventPublisher events, MailTemplates mail, @Value("${spring.mail.host:}") String mailHost) {
        this.events = events;
        this.mail = mail;
        this.jdbc = jdbc;
        this.users = users;
        this.refreshTokens = refreshTokens;
        this.accessTokens = accessTokens;
        this.resetTokens = resetTokens;
        this.authService = authService;
        this.mailConfigured = mailHost != null && !mailHost.isBlank();
    }

    /** Users matching {@code query} (display name, username, or email), newest first. */
    @Transactional(readOnly = true)
    public AdminUserPageDto list(String query, Status status, int page, int size) {
        int safeSize = Math.max(1, Math.min(MAX_PAGE_SIZE, size));
        int safePage = Math.max(0, page);
        String trimmed = query == null ? "" : query.trim();
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("pattern", trimmed.isEmpty() ? "" : "%" + escapeLike(trimmed) + "%")
                .addValue("status", (status == null ? Status.ALL : status).name())
                .addValue("limit", safeSize)
                .addValue("offset", (long) safePage * safeSize);
        long[] total = {0};
        List<AdminUserDto> rows = jdbc.query(LIST_SQL, params, (rs, i) -> {
            total[0] = rs.getLong("total");
            return toDto(rs);
        });
        // A page past the end has no rows to read the total from; count separately then.
        if (rows.isEmpty() && safePage > 0) {
            total[0] = count(params);
        }
        return new AdminUserPageDto(rows, total[0], safePage, safeSize);
    }

    /** Blocks the user and signs them out everywhere. Blocking an already blocked user changes nothing. */
    @Transactional
    public AdminUserDto block(UUID adminId, UUID userId, String reason) {
        String why = reason == null ? "" : reason.trim();
        if (why.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Give a reason; it is emailed to the user");
        }
        if (why.length() > MAX_REASON) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Keep the reason under " + MAX_REASON + " characters");
        }
        if (adminId.equals(userId)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "You cannot block your own account");
        }
        User user = find(userId);
        if (user.isHeadAdmin()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "The head admin cannot be blocked");
        }
        if (user.isAdmin() && !find(adminId).isHeadAdmin()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "Only the head admin can block another admin; ask them, or have them remove the admin rights first");
        }
        if (user.getDisabledAt() == null) {
            OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
            user.setDisabledAt(now);
            refreshTokens.revokeAllForUser(userId, now, "admin");
            accessTokens.revokeAllForUser(userId, now);
            resetTokens.invalidateAllForUser(userId, now);
            user.setBlockedReason(why);
            events.publishEvent(mail.blocked(user.getEmail(), user.getDisplayName(), why));
            log.info("Admin {} blocked user {}", adminId, userId);
        }
        return one(userId);
    }

    /**
     * Grants or removes admin rights (head admin only). The user's current access tokens are revoked so the change
     * applies at once: their next request refreshes the session and gets a token with the new rights, without
     * signing them out.
     */
    @Transactional
    public AdminUserDto setAdmin(UUID actorId, UUID userId, boolean admin) {
        if (!find(actorId).isHeadAdmin()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only the head admin can grant or remove admin rights");
        }
        User user = find(userId);
        if (user.isHeadAdmin()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The head admin always keeps admin rights");
        }
        if (admin && user.getDisabledAt() != null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "This account is blocked; unblock it first");
        }
        if (user.isAdmin() != admin) {
            user.setAdmin(admin);
            accessTokens.revokeAllForUser(userId, OffsetDateTime.now(ZoneOffset.UTC));
            log.info("Head admin {} {} admin rights {} user {}", actorId, admin ? "granted" : "removed", admin ? "to" : "from", userId);
        }
        return one(userId);
    }

    /** Lets the user sign in again (they sign in afresh; their old sessions stay ended). */
    @Transactional
    public AdminUserDto unblock(UUID adminId, UUID userId) {
        User user = find(userId);
        if (user.isAdmin() && !find(adminId).isHeadAdmin()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only the head admin can unblock another admin");
        }
        if (user.getDisabledAt() != null) {
            events.publishEvent(mail.unblocked(user.getEmail(), user.getDisplayName()));
            log.info("Admin {} unblocked user {}", adminId, userId);
        }
        user.setDisabledAt(null);
        user.setBlockedReason(null);
        return one(userId);
    }

    /** Emails the user a password reset link. */
    public void sendPasswordReset(UUID userId, ClientInfo client) {
        if (!mailConfigured) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                    "No mail server is configured (MAIL_HOST), so no email can be sent");
        }
        authService.sendPasswordReset(userId, client);
    }

    private User find(UUID userId) {
        return users.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
    }

    private AdminUserDto one(UUID userId) {
        users.flush();
        return jdbc.query(LIST_SQL.replace("WHERE (", "WHERE u.id = :id AND ("),
                new MapSqlParameterSource().addValue("id", userId).addValue("pattern", "")
                        .addValue("status", Status.ALL.name()).addValue("limit", 1).addValue("offset", 0),
                (rs, i) -> toDto(rs)).stream().findFirst().orElseThrow();
    }

    private static AdminUserDto toDto(ResultSet rs) throws SQLException {
        String email = rs.getString("email");
        return new AdminUserDto(
                rs.getObject("id", UUID.class).toString(),
                rs.getString("username"),
                rs.getString("display_name"),
                email,
                rs.getBoolean("is_admin"),
                rs.getBoolean("is_head_admin"),
                rs.getObject("disabled_at", OffsetDateTime.class),
                rs.getString("blocked_reason"),
                rs.getObject("last_login_at", OffsetDateTime.class),
                rs.getObject("created_at", OffsetDateTime.class),
                rs.getBoolean("has_password") && email != null && !email.isBlank());
    }

    private long count(MapSqlParameterSource params) {
        String sql = "SELECT COUNT(*) FROM (" + LIST_SQL.substring(0, LIST_SQL.indexOf("ORDER BY")) + ") matching";
        Long n = jdbc.queryForObject(sql, params, Long.class);
        return n == null ? 0 : n;
    }

    private static String escapeLike(String text) {
        return text.toLowerCase(Locale.ROOT).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }
}
