package com.journey.api_rest_v1.dto.character;

import java.util.List;

import com.journey.api_rest_v1.domain.characters.CharacterStatus;
import com.journey.api_rest_v1.domain.races.RaceSize;

/**
 * A whole character sheet.
 */
public record CharacterDto(
    String id,
    /** The player the character belongs to (a storyteller may be editing it). */
    String userId,
    String name,
    CharacterStatus status,
    String description,
    String motive,
    String ideals,
    String strengths,
    String flaws,
    String history,
    String importantCharacters,
    String notes,
    NamedRefDto characterSheet,
    NamedRefDto job,
    RaceSize size,
    List<CharacterRaceDto> races,
    NamedRefDto languageRace,
    String raceLanguages,
    String learnedLanguages,
    /** The content sources (besides the core rules) the character is built from. */
    List<String> sourceIds,
    /** The campaign this is a campaign version for; null for the player's own characters. */
    NamedRefDto campaign,
    int startingExp,
    int jobPoints,
    CharacterCapacitiesDto capacities,
    CharacterStatsDto stats,
    CharacterBudgetDto budget,
    List<CharacterAttributeDto> attributes,
    List<CharacterSkillDto> skills,
    List<CharacterTraitDto> traits,
    List<CharacterPowerDto> powers,
    /** Summons, pets, mounts, and familiars. */
    List<CharacterCompanionDto> companions,
    /** The player's notes, in the player's order. */
    List<CharacterNoteDto> characterNotes,
    String createdAt,
    String updatedAt
) {
}
