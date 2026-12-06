-- Companions (summons, pets, mounts, familiars) and notes on characters, and copying both with a character
-- (run after V15__character_play.sql: this replaces its copy function with one that also copies them).

-- ----------------------------
-- Companions
-- ----------------------------

-- A companion's stats are its own: picking a creature copies the creature's stats, which the player can then change,
-- so later edits to the creature (or deleting it) never change a companion. creature_id only remembers which creature
-- it came from, to show that creature's full stat block. Current HP/WP/MP/EP are tracked during play.
CREATE TABLE IF NOT EXISTS character_companions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    character_id UUID NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    creature_id UUID REFERENCES creatures(id) ON DELETE SET NULL,

    name TEXT NOT NULL CHECK (btrim(name) <> ''),
    kind TEXT NOT NULL DEFAULT 'COMPANION'
        CHECK (kind IN ('COMPANION', 'PET', 'SUMMON', 'MOUNT', 'FAMILIAR')),
    -- Dismissed summons (or pets left at home) stay on the sheet, set aside.
    active BOOLEAN NOT NULL DEFAULT TRUE,

    hp INT NOT NULL DEFAULT 0 CHECK (hp >= 0),
    wp INT CHECK (wp >= 0),
    mp INT NOT NULL DEFAULT 0 CHECK (mp >= 0),
    ep INT NOT NULL DEFAULT 0 CHECK (ep >= 0),
    prio INT NOT NULL DEFAULT 0,
    movement INT NOT NULL DEFAULT 30 CHECK (movement >= 0),
    pd INT NOT NULL DEFAULT 0,
    md INT NOT NULL DEFAULT 0,

    current_hp INT NOT NULL DEFAULT 0,
    current_wp INT,
    current_mp INT NOT NULL DEFAULT 0,
    current_ep INT NOT NULL DEFAULT 0,

    notes TEXT NOT NULL DEFAULT '',
    sort_order INT NOT NULL DEFAULT 0,

    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_character_companions_character_id
ON character_companions (character_id);

CREATE INDEX IF NOT EXISTS idx_character_companions_creature_id
ON character_companions (creature_id);

-- ----------------------------
-- Notes
-- ----------------------------

-- The player's notes on a character: as many as they like, each with a title and a markdown body. Like the rest of
-- the sheet, a campaign character's notes can be read by the campaign's storytellers.
CREATE TABLE IF NOT EXISTS character_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    character_id UUID NOT NULL REFERENCES characters(id) ON DELETE CASCADE,

    title TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    pinned BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INT NOT NULL DEFAULT 0,

    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_character_notes_character_id
ON character_notes (character_id);

-- The single notes box (characters.notes) becomes each character's first note. The column stays, empty, so older
-- clients still work; the editor no longer shows it.
INSERT INTO character_notes (character_id, title, body, sort_order)
SELECT id, 'Notes', notes, 0
FROM characters
WHERE btrim(coalesce(notes, '')) <> ''
  AND NOT EXISTS (SELECT 1 FROM character_notes n WHERE n.character_id = characters.id);

UPDATE characters SET notes = '' WHERE btrim(coalesce(notes, '')) <> '';

-- ----------------------------
-- Copying characters
-- ----------------------------

-- The copy function of V15__character_play.sql, now also copying companions and notes.
-- When a column is added to a character table, add it to the matching INSERT here.
CREATE OR REPLACE FUNCTION copy_character(source_character UUID, target_campaign UUID) RETURNS UUID AS $$
DECLARE
    original characters%ROWTYPE;
    copy_id UUID;
    slot RECORD;
    slot_map JSONB := '{}'::jsonb;
BEGIN
    SELECT * INTO original FROM characters WHERE id = source_character;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Character % not found', source_character USING ERRCODE = 'no_data_found';
    END IF;

    -- The character, as a draft until its races and language race exist (an active character needs them).
    INSERT INTO characters (user_id, status, name, description, motive, ideals, strengths, flaws, learned_languages,
            history, important_characters, notes, character_sheet_id, job_id, size, starting_exp, job_points,
            current_hp, current_wp, current_ep, current_mp, temp_hp, hp_bonus, wp_bonus, ep_bonus, mp_bonus,
            physical_damage_bonus, magic_damage_bonus, priority_bonus, movement_bonus, campaign_id, origin_character_id)
    VALUES (original.user_id, 'draft', original.name, original.description, original.motive, original.ideals,
            original.strengths, original.flaws, original.learned_languages, original.history,
            original.important_characters, original.notes, original.character_sheet_id, original.job_id, original.size,
            original.starting_exp, original.job_points, original.current_hp, original.current_wp, original.current_ep,
            original.current_mp, original.temp_hp, original.hp_bonus, original.wp_bonus, original.ep_bonus,
            original.mp_bonus, original.physical_damage_bonus, original.magic_damage_bonus, original.priority_bonus,
            original.movement_bonus, target_campaign, original.id)
    RETURNING id INTO copy_id;

    INSERT INTO character_races (character_id, race_id, sort_order)
    SELECT copy_id, race_id, sort_order FROM character_races WHERE character_id = source_character;
    UPDATE characters SET language_race_id = original.language_race_id, status = original.status WHERE id = copy_id;

    INSERT INTO character_attributes (character_id, attribute, exp_spent, job_points_spent, bonus, modifier)
    SELECT copy_id, attribute, exp_spent, job_points_spent, bonus, modifier
    FROM character_attributes WHERE character_id = source_character;

    INSERT INTO character_skills (character_id, skill_id, creation_adjustment, exp_spent, job_points_spent, failures,
            permanent_modifier, temporary_modifier)
    SELECT copy_id, skill_id, creation_adjustment, exp_spent, job_points_spent, failures, permanent_modifier,
           temporary_modifier
    FROM character_skills WHERE character_id = source_character;

    INSERT INTO character_traits (character_id, trait_id, source, race_id, job_id, lvl, exp_spent, job_points_spent,
            notes, uses_spent, trait_name, purchase_cost, lvl_up_cost, trait_desc, trait_uses, mp_cost, ep_cost, tp_cost,
            trait_effect, lvl_up_effect)
    SELECT copy_id, trait_id, source, race_id, job_id, lvl, exp_spent, job_points_spent, notes, uses_spent, trait_name,
           purchase_cost, lvl_up_cost, trait_desc, trait_uses, mp_cost, ep_cost, tp_cost, trait_effect, lvl_up_effect
    FROM character_traits WHERE character_id = source_character;

    INSERT INTO character_powers (character_id, power_id, lvl, exp_spent, notes, name, type, tp_cost, hp_cost, mp_cost,
            ep_cost, material_components, verbal, sight, somatic, is_distinct, concentration, range, area, duration,
            effect, empower_effect, lvl_up_effect)
    SELECT copy_id, power_id, lvl, exp_spent, notes, name, type, tp_cost, hp_cost, mp_cost, ep_cost,
           material_components, verbal, sight, somatic, is_distinct, concentration, range, area, duration, effect,
           empower_effect, lvl_up_effect
    FROM character_powers WHERE character_id = source_character;

    -- EXP awards too, so the copy has the same EXP to spend (the history is the original's up to now).
    INSERT INTO character_exp_awards (character_id, amount, reason, awarded_by_user_id, created_at)
    SELECT copy_id, amount, reason, awarded_by_user_id, created_at
    FROM character_exp_awards WHERE character_id = source_character;

    INSERT INTO character_content_sources (character_id, source_id)
    SELECT copy_id, source_id FROM character_content_sources WHERE character_id = source_character;

    INSERT INTO character_inventories (character_id, platinum, gold, silver, bronze, attunement_limit,
            stack_limit_multiplier, notes)
    SELECT copy_id, platinum, gold, silver, bronze, attunement_limit, stack_limit_multiplier, notes
    FROM character_inventories WHERE character_id = source_character;

    -- Slots get new ids; items follow their slot to the copy's matching slot.
    FOR slot IN SELECT * FROM character_inventory_slots WHERE character_id = source_character LOOP
        slot_map := slot_map || jsonb_build_object(slot.id::text, gen_random_uuid());
        INSERT INTO character_inventory_slots (id, character_id, label, group_name, notes, sort_order, created_at)
        VALUES ((slot_map ->> slot.id::text)::uuid, copy_id, slot.label, slot.group_name, slot.notes, slot.sort_order,
                slot.created_at);
    END LOOP;

    INSERT INTO character_attunement_slots (character_id, label, group_name, notes, sort_order, created_at)
    SELECT copy_id, label, group_name, notes, sort_order, created_at
    FROM character_attunement_slots WHERE character_id = source_character;

    INSERT INTO character_items (character_id, item_id, custom_name, location, slot_id, quantity, stack_limit,
            attuned, charges_remaining, notes, sort_order, created_at)
    SELECT copy_id, item_id, custom_name, location, (slot_map ->> slot_id::text)::uuid, quantity, stack_limit,
           attuned, charges_remaining, notes, sort_order, created_at
    FROM character_items WHERE character_id = source_character;

    INSERT INTO character_companions (character_id, creature_id, name, kind, active, hp, wp, mp, ep, prio, movement,
            pd, md, current_hp, current_wp, current_mp, current_ep, notes, sort_order, created_at)
    SELECT copy_id, creature_id, name, kind, active, hp, wp, mp, ep, prio, movement, pd, md, current_hp, current_wp,
           current_mp, current_ep, notes, sort_order, created_at
    FROM character_companions WHERE character_id = source_character;

    INSERT INTO character_notes (character_id, title, body, pinned, sort_order, created_at, updated_at)
    SELECT copy_id, title, body, pinned, sort_order, created_at, updated_at
    FROM character_notes WHERE character_id = source_character;

    RETURN copy_id;
END;
$$ LANGUAGE plpgsql;
