package com.journey.api_rest_v1.dto.feedback;

import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** Marks feedback read or resolved, and/or sets the admins' note. Null fields stay as they are. */
public record UpdateFeedbackRequest(
    @Pattern(regexp = "new|read|resolved", message = "Status is new, read, or resolved") String status,
    @Size(max = 2000) String admin_note
) {
}
