package com.journey.api_rest_v1.dto.feedback;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * A bug report or feedback. {@code page} is where the user was (app path), {@code error_reference} the reference a
 * "Something went wrong" message gave them, if any.
 */
public record SendFeedbackRequest(
    @NotBlank @Pattern(regexp = "bug|idea|other", message = "Choose bug, idea, or other") String kind,
    @NotBlank(message = "Write what happened or what you would like")
    @Size(max = 5000, message = "Keep it under 5000 characters") String message,
    @Size(max = 500) String page,
    @Size(max = 100) String error_reference
) {
}
