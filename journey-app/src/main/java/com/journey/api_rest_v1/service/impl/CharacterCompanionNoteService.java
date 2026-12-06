package com.journey.api_rest_v1.service.impl;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import com.journey.api_rest_v1.domain.characters.CharacterCompanion;
import com.journey.api_rest_v1.domain.characters.CharacterNote;
import com.journey.api_rest_v1.domain.creatures.Creature;
import com.journey.api_rest_v1.dto.character.CharacterCompanionDto;
import com.journey.api_rest_v1.dto.character.CharacterNoteDto;
import com.journey.api_rest_v1.dto.character.NamedRefDto;
import com.journey.api_rest_v1.dto.character.SaveCharacterRequest;
import com.journey.api_rest_v1.repository.CharacterCompanionRepository;
import com.journey.api_rest_v1.repository.CharacterNoteRepository;
import com.journey.api_rest_v1.repository.CreatureRepository;

/**
 * A character's companions (summons, pets, mounts, familiars) and notes: read for the sheet, and saved as whole lists
 * with the rest of the character (part of PUT /characters/{id}).
 *
 * <p>Saving updates rows that are already saved (an entry's key is its id) in place, adds the new ones, and removes
 * those left out, so a note keeps its id and its created time across saves.</p>
 */
@Service
public class CharacterCompanionNoteService {

    private final CharacterCompanionRepository companionRepository;
    private final CharacterNoteRepository noteRepository;
    private final CreatureRepository creatureRepository;

    public CharacterCompanionNoteService(CharacterCompanionRepository companionRepository,
            CharacterNoteRepository noteRepository,
            CreatureRepository creatureRepository) {
        this.companionRepository = companionRepository;
        this.noteRepository = noteRepository;
        this.creatureRepository = creatureRepository;
    }

    public List<CharacterCompanionDto> companions(UUID characterId) {
        List<CharacterCompanion> rows = companionRepository.findByCharacterIdOrderBySortOrderAscCreatedAtAsc(characterId);
        Map<UUID, Creature> creatures = creatureRepository.findAllById(rows.stream().map(CharacterCompanion::getCreatureId)
                .filter(Objects::nonNull).collect(Collectors.toSet())).stream()
                .collect(Collectors.toMap(Creature::getId, Function.identity()));
        return rows.stream().map(c -> {
            Creature creature = c.getCreatureId() == null ? null : creatures.get(c.getCreatureId());
            return new CharacterCompanionDto(c.getId().toString(),
                    creature == null ? null : new NamedRefDto(creature.getId().toString(), creature.getName()),
                    c.getName(), c.getKind(), c.isActive(), c.getHp(), c.getWp(), c.getMp(), c.getEp(), c.getPrio(),
                    c.getMovement(), c.getPd(), c.getMd(), c.getCurrentHp(), c.getCurrentWp(), c.getCurrentMp(),
                    c.getCurrentEp(), c.getNotes(), c.getSortOrder());
        }).toList();
    }

    public List<CharacterNoteDto> notes(UUID characterId) {
        return noteRepository.findByCharacterIdOrderBySortOrderAscCreatedAtAsc(characterId).stream()
                .map(n -> new CharacterNoteDto(n.getId().toString(), n.getTitle(), n.getBody(), n.isPinned(),
                        n.getSortOrder(), String.valueOf(n.getCreatedAt()), String.valueOf(n.getUpdatedAt())))
                .toList();
    }

    /** Makes the character's companions exactly {@code entries}. Call inside the save's transaction. */
    public void replaceCompanions(UUID characterId, List<SaveCharacterRequest.CompanionEntry> entries) {
        Map<UUID, CharacterCompanion> existing = byId(companionRepository.findByCharacterIdOrderBySortOrderAscCreatedAtAsc(characterId),
                CharacterCompanion::getId);
        List<UUID> creatureIds = entries.stream().map(e -> CharacterAccess.parseOptionalUuid(e.creature_id(), "creature"))
                .filter(Objects::nonNull).distinct().toList();
        if (creatureRepository.findAllById(creatureIds).size() != creatureIds.size()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A companion's creature was not found");
        }
        List<CharacterCompanion> keep = new ArrayList<>();
        for (SaveCharacterRequest.CompanionEntry e : entries) {
            if (e.wp() == null && e.current_wp() != null) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, e.name().trim() + " has no WP to track");
            }
            CharacterCompanion c = existing.remove(asId(e.key()));
            if (c == null) {
                c = new CharacterCompanion();
                c.setCharacterId(characterId);
            }
            c.setCreatureId(CharacterAccess.parseOptionalUuid(e.creature_id(), "creature"));
            c.setName(e.name().trim());
            c.setKind(e.kind());
            c.setActive(e.active());
            c.setHp(e.hp());
            c.setWp(e.wp());
            c.setMp(e.mp());
            c.setEp(e.ep());
            c.setPrio(e.prio());
            c.setMovement(e.movement());
            c.setPd(e.pd());
            c.setMd(e.md());
            c.setCurrentHp(e.current_hp());
            c.setCurrentWp(e.current_wp());
            c.setCurrentMp(e.current_mp());
            c.setCurrentEp(e.current_ep());
            c.setNotes(e.notes() == null ? "" : e.notes());
            c.setSortOrder(e.sort_order());
            keep.add(c);
        }
        companionRepository.deleteAll(existing.values());
        companionRepository.saveAll(keep);
        companionRepository.flush();
    }

    /** Makes the character's notes exactly {@code entries}. Call inside the save's transaction. */
    public void replaceNotes(UUID characterId, List<SaveCharacterRequest.NoteEntry> entries) {
        Map<UUID, CharacterNote> existing = byId(noteRepository.findByCharacterIdOrderBySortOrderAscCreatedAtAsc(characterId),
                CharacterNote::getId);
        List<CharacterNote> keep = new ArrayList<>();
        for (SaveCharacterRequest.NoteEntry e : entries) {
            CharacterNote n = existing.remove(asId(e.key()));
            if (n == null) {
                n = new CharacterNote();
                n.setCharacterId(characterId);
            }
            n.setTitle(e.title() == null ? "" : e.title().trim());
            n.setBody(e.body() == null ? "" : e.body());
            n.setPinned(e.pinned());
            n.setSortOrder(e.sort_order());
            keep.add(n);
        }
        noteRepository.deleteAll(existing.values());
        noteRepository.saveAll(keep);
        noteRepository.flush();
    }

    /** An entry's key as a saved row's id, or null for a key the editor made up. */
    private static UUID asId(String key) {
        if (key == null) return null;
        try {
            return UUID.fromString(key);
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }

    private static <T> Map<UUID, T> byId(List<T> rows, Function<T, UUID> id) {
        Map<UUID, T> map = new HashMap<>();
        for (T row : rows) map.put(id.apply(row), row);
        return map;
    }
}
