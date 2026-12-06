package com.journey.api_rest_v1.dto.character;

/** One of the player's notes on a character: a title and a markdown body. */
public record CharacterNoteDto(
    String id,
    String title,
    String body,
    boolean pinned,
    int sortOrder,
    String createdAt,
    String updatedAt
) {
}
