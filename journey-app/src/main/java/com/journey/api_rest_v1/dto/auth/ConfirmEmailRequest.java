package com.journey.api_rest_v1.dto.auth;

import jakarta.validation.constraints.NotBlank;

/** Request body for confirming a new email with the token from the confirmation link. */
public record ConfirmEmailRequest(@NotBlank String token) {
}
