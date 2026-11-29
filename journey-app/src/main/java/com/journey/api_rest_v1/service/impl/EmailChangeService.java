package com.journey.api_rest_v1.service.impl;

import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.journey.api_rest_v1.domain.users.AuthIdentity;
import com.journey.api_rest_v1.domain.users.AuthProvider;
import com.journey.api_rest_v1.domain.users.User;
import com.journey.api_rest_v1.dto.auth.ChangeEmailRequest;
import com.journey.api_rest_v1.repository.AuthIdentityRepository;
import com.journey.api_rest_v1.repository.UserRepository;
import com.journey.api_rest_v1.security.TooManyRequestsException;
import com.journey.api_rest_v1.service.AuthService.ClientInfo;

/**
 * Changing the account email (for users who lost access to the old one). The user enters their password and the
 * new address; a confirmation link goes to the new address, and the email only changes when the link is opened, so
 * a typo cannot send password resets into the void. The old address (if any) is told at both steps, so a stolen
 * session cannot quietly take over the account.
 */
@Service
public class EmailChangeService {

    private static final Logger log = LoggerFactory.getLogger(EmailChangeService.class);
    private static final Duration LINK_LIFETIME = Duration.ofHours(24);
    /** At most this many confirmation emails per account per window, so the form cannot be used to spam. */
    private static final int MAX_PER_WINDOW = 3;
    private static final Duration WINDOW = Duration.ofMinutes(15);
    private static final String INVALID = "This confirmation link is invalid or has expired. Ask for a new one in Account settings.";

    private final NamedParameterJdbcTemplate jdbc;
    private final UserRepository users;
    private final AuthIdentityRepository identities;
    private final PasswordEncoder passwordEncoder;
    private final ApplicationEventPublisher events;
    private final MailTemplates mail;
    private final AccountMailer mailer;

    public EmailChangeService(NamedParameterJdbcTemplate jdbc, UserRepository users, AuthIdentityRepository identities,
            PasswordEncoder passwordEncoder, ApplicationEventPublisher events, MailTemplates mail, AccountMailer mailer) {
        this.jdbc = jdbc;
        this.users = users;
        this.identities = identities;
        this.passwordEncoder = passwordEncoder;
        this.events = events;
        this.mail = mail;
        this.mailer = mailer;
    }

    /** Checks the password and emails a confirmation link to the new address. */
    @Transactional
    public void requestChange(UUID userId, ChangeEmailRequest r, ClientInfo client) {
        if (!mailer.isConfigured()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                    "Email cannot be sent right now, so the email cannot be changed. Try again later.");
        }
        User user = users.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Sign in required"));
        AuthIdentity identity = identities.findByUser_IdAndProvider(userId, AuthProvider.PASSWORD)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "This account has no password"));
        // 400 rather than 401: a 401 would make the app think the session ended and sign the user out.
        if (!passwordEncoder.matches(r.password(), identity.getPasswordHash())) {
            log.info("Email change refused for user {}: wrong password", userId);
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The password is wrong");
        }
        String newEmail = r.new_email().trim();
        if (user.getEmail() != null && user.getEmail().equalsIgnoreCase(newEmail)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "That is already your email");
        }
        if (users.findByEmailIgnoreCase(newEmail).isPresent()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Another account already uses that email");
        }
        OffsetDateTime now = now();
        Long recent = jdbc.queryForObject("SELECT COUNT(*) FROM email_change_tokens WHERE user_id = :user AND created_at > :since",
                new MapSqlParameterSource("user", userId).addValue("since", now.minus(WINDOW)), Long.class);
        if (recent != null && recent >= MAX_PER_WINDOW) {
            throw new TooManyRequestsException("Several confirmation emails were sent in the last " + WINDOW.toMinutes()
                    + " minutes. Check your inbox (and spam folder), or try again later.", WINDOW.toSeconds());
        }

        // A new request makes older links unusable.
        jdbc.update("UPDATE email_change_tokens SET used_at = :now WHERE user_id = :user AND used_at IS NULL",
                new MapSqlParameterSource("user", userId).addValue("now", now));
        String rawToken = TokenHashing.newToken();
        jdbc.update("""
                INSERT INTO email_change_tokens (user_id, new_email, token_hash, expires_at, requested_ip)
                VALUES (:user, :email, :hash, :expires, CAST(:ip AS INET))
                """, new MapSqlParameterSource("user", userId).addValue("email", newEmail)
                .addValue("hash", TokenHashing.sha256(rawToken)).addValue("expires", now.plus(LINK_LIFETIME))
                .addValue("ip", client.ipAddress()));
        events.publishEvent(mail.confirmNewEmail(newEmail, user.getDisplayName(), rawToken, LINK_LIFETIME.toMinutes()));
        if (user.getEmail() != null) {
            events.publishEvent(mail.emailChangeRequested(user.getEmail(), user.getDisplayName(), newEmail));
        }
        log.info("Email change requested by user {}", userId);
    }

    /** Confirms the new email with the link's token; returns the new address. Works signed in or not. */
    @Transactional
    public String confirm(String rawToken) {
        OffsetDateTime now = now();
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT id, user_id, new_email FROM email_change_tokens
                WHERE token_hash = :hash AND used_at IS NULL AND expires_at > :now
                FOR UPDATE
                """, new MapSqlParameterSource("hash", TokenHashing.sha256(rawToken.trim())).addValue("now", now));
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, INVALID);
        UUID tokenId = (UUID) rows.get(0).get("id");
        UUID userId = (UUID) rows.get(0).get("user_id");
        String newEmail = (String) rows.get(0).get("new_email");

        User user = users.findById(userId).filter(u -> u.getDisabledAt() == null)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, INVALID));
        if (users.findByEmailIgnoreCase(newEmail).filter(other -> !other.getId().equals(userId)).isPresent()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Another account started using that email in the meantime. Choose a different one.");
        }
        String oldEmail = user.getEmail();
        jdbc.update("UPDATE email_change_tokens SET used_at = :now WHERE id = :id",
                new MapSqlParameterSource("id", tokenId).addValue("now", now));
        user.setEmail(newEmail);
        user.setEmailVerified(true);
        identities.findByUser_IdAndProvider(userId, AuthProvider.PASSWORD).ifPresent(identity -> {
            identity.setEmail(newEmail);
            identity.setEmailVerified(true);
        });
        // Reset links sent to the old address stop working.
        jdbc.update("UPDATE password_reset_tokens SET used_at = :now WHERE user_id = :user AND used_at IS NULL",
                new MapSqlParameterSource("user", userId).addValue("now", now));
        if (oldEmail != null) {
            events.publishEvent(mail.emailChanged(oldEmail, user.getDisplayName(), newEmail));
        }
        log.info("Email changed for user {}", userId);
        return newEmail;
    }

    private static OffsetDateTime now() {
        return OffsetDateTime.now(ZoneOffset.UTC);
    }
}
