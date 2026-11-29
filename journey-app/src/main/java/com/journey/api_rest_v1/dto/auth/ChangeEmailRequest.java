package com.journey.api_rest_v1.dto.auth;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Request body for changing the signed-in user's email: their password, and the new address. */
public record ChangeEmailRequest(
    @NotBlank(message = "Enter your password") String password,
    @NotBlank(message = "Enter the new email") @Email(message = "That does not look like an email address")
    @Size(max = 254) String new_email
) {
}
