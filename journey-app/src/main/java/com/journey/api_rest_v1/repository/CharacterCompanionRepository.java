package com.journey.api_rest_v1.repository;

import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import com.journey.api_rest_v1.domain.characters.CharacterCompanion;

/** Data access for a character's companions. */
@Repository
public interface CharacterCompanionRepository extends JpaRepository<CharacterCompanion, UUID> {

    List<CharacterCompanion> findByCharacterIdOrderBySortOrderAscCreatedAtAsc(UUID characterId);
}
