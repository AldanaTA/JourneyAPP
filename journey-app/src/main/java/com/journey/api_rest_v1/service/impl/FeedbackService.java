package com.journey.api_rest_v1.service.impl;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.journey.api_rest_v1.dto.feedback.FeedbackDto;
import com.journey.api_rest_v1.dto.feedback.FeedbackPageDto;
import com.journey.api_rest_v1.dto.feedback.SendFeedbackRequest;
import com.journey.api_rest_v1.dto.feedback.UpdateFeedbackRequest;
import com.journey.api_rest_v1.security.RateLimiter;
import com.journey.api_rest_v1.security.TooManyRequestsException;

/**
 * Bug reports and feedback: users send them, admins read them in the Admin page and mark them read or resolved.
 * Every new one is also emailed to the admins that have an email address.
 */
@Service
public class FeedbackService {

    private static final Logger log = LoggerFactory.getLogger(FeedbackService.class);
    public static final int MAX_PAGE_SIZE = 100;
    /** Per user, so the form cannot flood the admins' inboxes. */
    private static final RateLimiter.Rule SEND_LIMIT = new RateLimiter.Rule("feedback", 10, Duration.ofHours(1));
    private static final String KIND_LABEL_BUG = "bug report";

    private static final String SELECT = """
            SELECT f.id, CAST(f.kind AS TEXT) AS kind, CAST(f.status AS TEXT) AS status, f.message, f.page, f.user_agent,
                   f.error_reference, f.admin_note, f.user_id, u.display_name AS user_name, u.email AS user_email,
                   h.display_name AS handled_by_name, f.created_at, f.updated_at
            FROM feedback f
            LEFT JOIN users u ON u.id = f.user_id
            LEFT JOIN users h ON h.id = f.handled_by_user_id
            """;

    private final NamedParameterJdbcTemplate jdbc;
    private final RateLimiter rateLimiter;
    private final ApplicationEventPublisher events;
    private final MailTemplates mail;

    public FeedbackService(NamedParameterJdbcTemplate jdbc, RateLimiter rateLimiter, ApplicationEventPublisher events,
            MailTemplates mail) {
        this.jdbc = jdbc;
        this.rateLimiter = rateLimiter;
        this.events = events;
        this.mail = mail;
    }

    /** Saves a report from the signed-in user and emails the admins. */
    @Transactional
    public void send(UUID userId, SendFeedbackRequest r, String userAgent) {
        RateLimiter.Decision allowed = rateLimiter.tryConsume(SEND_LIMIT, userId.toString());
        if (!allowed.allowed()) {
            throw new TooManyRequestsException("You have sent a lot of feedback in the last hour. Thank you! Try again later.",
                    allowed.retryAfterSeconds());
        }
        UUID id = jdbc.queryForObject("""
                INSERT INTO feedback (user_id, kind, message, page, user_agent, error_reference)
                VALUES (:user, CAST(:kind AS feedback_kind), :message, :page, :agent, :reference) RETURNING id
                """, new MapSqlParameterSource("user", userId).addValue("kind", r.kind())
                .addValue("message", r.message().trim()).addValue("page", trimTo(r.page(), 500))
                .addValue("agent", trimTo(userAgent, 500)).addValue("reference", trimTo(r.error_reference(), 100)), UUID.class);

        String from = jdbc.queryForObject("SELECT display_name FROM users WHERE id = :user",
                new MapSqlParameterSource("user", userId), String.class);
        String kind = "bug".equals(r.kind()) ? KIND_LABEL_BUG : "idea".equals(r.kind()) ? "idea" : "feedback";
        for (String adminEmail : jdbc.queryForList("""
                SELECT email FROM users WHERE is_admin AND disabled_at IS NULL AND email IS NOT NULL AND email <> ''
                """, new MapSqlParameterSource(), String.class)) {
            events.publishEvent(mail.feedbackReceived(adminEmail, kind, from, r.page(), r.message().trim()));
        }
        log.info("Feedback {} ({}) from user {}", id, r.kind(), userId);
    }

    /** Feedback for admins, newest first; {@code status} "all" or one status. */
    @Transactional(readOnly = true)
    public FeedbackPageDto list(String status, int page, int size) {
        String filter = status == null || status.isBlank() || "all".equalsIgnoreCase(status) ? null : status.toLowerCase();
        if (filter != null && !List.of("new", "read", "resolved").contains(filter)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Status is all, new, read, or resolved");
        }
        int safeSize = Math.max(1, Math.min(MAX_PAGE_SIZE, size));
        int safePage = Math.max(0, page);
        MapSqlParameterSource params = new MapSqlParameterSource("status", filter == null ? "" : filter)
                .addValue("limit", safeSize).addValue("offset", (long) safePage * safeSize);
        String where = " WHERE (:status = '' OR CAST(f.status AS TEXT) = :status) ";
        List<FeedbackDto> items = jdbc.query(SELECT + where + " ORDER BY f.created_at DESC, f.id LIMIT :limit OFFSET :offset",
                params, (rs, i) -> toDto(rs));
        Long total = jdbc.queryForObject("SELECT COUNT(*) FROM feedback f" + where, params, Long.class);
        Long fresh = jdbc.queryForObject("SELECT COUNT(*) FROM feedback WHERE status = 'new'", params, Long.class);
        return new FeedbackPageDto(items, total == null ? 0 : total, fresh == null ? 0 : fresh, safePage, safeSize);
    }

    /** Marks feedback read or resolved and/or changes the admins' note. */
    @Transactional
    public FeedbackDto update(UUID adminId, UUID feedbackId, UpdateFeedbackRequest r) {
        int changed = jdbc.update("""
                UPDATE feedback SET
                    status = COALESCE(CAST(:status AS feedback_status), status),
                    admin_note = CASE WHEN :setNote THEN :note ELSE admin_note END,
                    handled_by_user_id = :admin, updated_at = NOW()
                WHERE id = :id
                """, new MapSqlParameterSource("id", feedbackId).addValue("admin", adminId).addValue("status", r.status())
                .addValue("setNote", r.admin_note() != null).addValue("note", trimTo(r.admin_note(), 2000)));
        if (changed == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Feedback not found");
        return jdbc.query(SELECT + " WHERE f.id = :id", new MapSqlParameterSource("id", feedbackId), (rs, i) -> toDto(rs))
                .get(0);
    }

    private static FeedbackDto toDto(ResultSet rs) throws SQLException {
        UUID user = rs.getObject("user_id", UUID.class);
        return new FeedbackDto(rs.getObject("id", UUID.class).toString(), rs.getString("kind"), rs.getString("status"),
                rs.getString("message"), rs.getString("page"), rs.getString("user_agent"), rs.getString("error_reference"),
                rs.getString("admin_note"), user == null ? null : user.toString(), rs.getString("user_name"),
                rs.getString("user_email"), rs.getString("handled_by_name"),
                rs.getObject("created_at", OffsetDateTime.class), rs.getObject("updated_at", OffsetDateTime.class));
    }

    private static String trimTo(String value, int max) {
        if (value == null || value.isBlank()) return null;
        String trimmed = value.trim();
        return trimmed.length() > max ? trimmed.substring(0, max) : trimmed;
    }
}
