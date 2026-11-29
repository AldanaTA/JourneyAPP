package com.journey.api_rest_v1.dto.feedback;

import java.time.OffsetDateTime;

/** A feedback entry as admins see it. */
public record FeedbackDto(
    String id,
    String kind,
    String status,
    String message,
    String page,
    String userAgent,
    String errorReference,
    String adminNote,
    /** Who sent it (null when the account was deleted). */
    String userId,
    String userName,
    String userEmail,
    String handledByName,
    OffsetDateTime createdAt,
    OffsetDateTime updatedAt
) {
}
