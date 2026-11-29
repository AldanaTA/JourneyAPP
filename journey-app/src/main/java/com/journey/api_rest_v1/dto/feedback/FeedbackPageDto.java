package com.journey.api_rest_v1.dto.feedback;

import java.util.List;

/** One page of feedback, how many match, and how many are still new (for the badge). */
public record FeedbackPageDto(List<FeedbackDto> items, long total, long newCount, int page, int size) {
}
