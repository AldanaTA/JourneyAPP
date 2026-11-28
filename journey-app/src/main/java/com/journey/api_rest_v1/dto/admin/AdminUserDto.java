package com.journey.api_rest_v1.dto.admin;

import java.time.OffsetDateTime;

/** A user as admins see it in the user list. */
public record AdminUserDto(
    String id,
    /** The password sign-in name, or null for accounts that sign in another way. */
    String username,
    String displayName,
    String email,
    boolean admin,
    /** When the account was blocked, or null when it is not. */
    OffsetDateTime blockedAt,
    OffsetDateTime lastLoginAt,
    OffsetDateTime createdAt,
    /** Whether a reset email can be sent (the account has a password and an email address). */
    boolean canResetPassword
) {
}
