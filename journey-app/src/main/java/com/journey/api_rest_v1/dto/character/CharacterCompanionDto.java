package com.journey.api_rest_v1.dto.character;

/**
 * A summon, pet, mount, or familiar on a character sheet: its own stats and current capacities. {@code creature} is
 * the creature its stats were copied from (null for a custom companion).
 */
public record CharacterCompanionDto(
    String id,
    NamedRefDto creature,
    String name,
    String kind,
    boolean active,
    int hp,
    Integer wp,
    int mp,
    int ep,
    int prio,
    int movement,
    int pd,
    int md,
    int currentHp,
    Integer currentWp,
    int currentMp,
    int currentEp,
    String notes,
    int sortOrder
) {
}
