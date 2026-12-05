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
    /** The head admin (created at first start from ADMIN_PASSWORD): cannot be blocked or lose admin rights. */
    boolean headAdmin,
    /** When the account was blocked, or null when it is not. */
    OffsetDateTime blockedAt,
    /** Why the account was blocked (emailed to the user), or null. */
    String blockedReason,
    OffsetDateTime lastLoginAt,
    OffsetDateTime createdAt,
    /** Whether a reset email can be sent (the account has a password and an email address). */
    boolean canResetPassword
) {
}
