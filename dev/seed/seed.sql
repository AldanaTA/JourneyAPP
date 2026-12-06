-- Test data for the dev database: run by "dev/dev.sh seed" (see dev/README.md), never in production.
--
-- Adds made-up content and accounts so every part of the app has something to show:
--   accounts     sage (storyteller), quill (co-storyteller), rowan / mira / tobin (players), helper (admin),
--                blocked (a blocked account); every password is the dev ADMIN_PASSWORD
--   compendium   races, jobs, traits, powers, items, and creatures in Core and Calthora, a paid book
--                (Sunken Archive, owned by rowan only), and generated filler so lists are long enough to scroll
--   rules        chapters in Journey 100, the Calthora book, and Sunken Archive, with content cards and links
--   characters   finished characters with traits, powers, gear, companions, notes, and EXP awards, plus a draft
--   campaigns    The Ashen Road (sage's, with its own content, rules, notes, chat, and campaign characters) and
--                Whispering Fen (mira's: she is a storyteller there and a player in The Ashen Road)
--   feedback     a few bug reports and ideas for the admin page
--
-- The API must have started once first (it creates the tables and the head admin). Everything runs in one
-- transaction: if any part fails, nothing is added. Content is written by name; helper functions (pg_temp, gone
-- when the session ends) look up ids, so text can say {{creature:Dire Wolf}} and gets [Dire Wolf](creature:<id>).
--
-- Expects the psql variable seed_password (dev.sh passes ADMIN_PASSWORD).

\set ON_ERROR_STOP on
\o /dev/null
SELECT set_config('seed.password', :'seed_password', true);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM auth_identities WHERE provider = 'password' AND provider_subject = 'sage') THEN
        RAISE EXCEPTION 'The dev database is already seeded (the account "sage" exists). Run dev/dev.sh reset first.';
    END IF;
END $$;

-- ============================================================================================================
-- Helpers
-- ============================================================================================================

-- An official source (Core, Calthora, ...) or a campaign, by name.
CREATE FUNCTION pg_temp.src(n TEXT) RETURNS UUID AS $$
DECLARE r UUID;
BEGIN
    SELECT id INTO r FROM content_sources WHERE source_name = n;
    IF r IS NULL THEN RAISE EXCEPTION 'Seed: no content source called "%"', n; END IF;
    RETURN r;
END $$ LANGUAGE plpgsql;

CREATE FUNCTION pg_temp.uid(username TEXT) RETURNS UUID AS $$
DECLARE r UUID;
BEGIN
    SELECT user_id INTO r FROM auth_identities WHERE provider = 'password' AND provider_subject = username;
    IF r IS NULL THEN RAISE EXCEPTION 'Seed: no account called "%"', username; END IF;
    RETURN r;
END $$ LANGUAGE plpgsql;

-- A trait, power, item, race, job, or creature by name (names are unique across sources).
CREATE FUNCTION pg_temp.entity(kind TEXT, n TEXT) RETURNS UUID AS $$
DECLARE r UUID;
BEGIN
    EXECUTE format('SELECT id FROM %I WHERE %I = lower(trim($1))',
                   CASE kind WHEN 'trait' THEN 'traits' WHEN 'power' THEN 'powers' WHEN 'item' THEN 'items'
                             WHEN 'race' THEN 'races' WHEN 'job' THEN 'jobs' WHEN 'creature' THEN 'creatures' END,
                   CASE kind WHEN 'trait' THEN 'trait_name_key' ELSE 'name_key' END)
        INTO r USING n;
    IF r IS NULL THEN RAISE EXCEPTION 'Seed: no % called "%"', kind, n; END IF;
    RETURN r;
END $$ LANGUAGE plpgsql;

CREATE FUNCTION pg_temp.lookup(tbl TEXT, n TEXT) RETURNS UUID AS $$
DECLARE r UUID;
BEGIN
    EXECUTE format('SELECT id FROM %I WHERE name_key = lower(trim($1))', tbl) INTO r USING n;
    IF r IS NULL THEN RAISE EXCEPTION 'Seed: no row in % called "%"', tbl, n; END IF;
    RETURN r;
END $$ LANGUAGE plpgsql;

-- Replaces {{kind:Name}} with the app's entity link [Name](kind:<id>). Alone on a line it shows as a card.
CREATE FUNCTION pg_temp.links(body TEXT) RETURNS TEXT AS $$
DECLARE
    m TEXT[];
    result TEXT := body;
BEGIN
    FOR m IN SELECT regexp_matches(body, '\{\{(trait|power|item|race|job|creature):([^}]+)\}\}', 'g') LOOP
        result := replace(result, '{{' || m[1] || ':' || m[2] || '}}',
                          format('[%s](%s:%s)', m[2], m[1], pg_temp.entity(m[1], m[2])));
    END LOOP;
    RETURN result;
END $$ LANGUAGE plpgsql;

CREATE FUNCTION pg_temp.add_user(username TEXT, display TEXT, admin BOOLEAN DEFAULT FALSE,
        seen INTERVAL DEFAULT '1 hour') RETURNS UUID AS $$
DECLARE new_id UUID;
BEGIN
    INSERT INTO users (display_name, email, email_verified, is_admin, last_login_at, created_at)
    VALUES (display, username || '@example.test', TRUE, admin, NOW() - seen, NOW() - INTERVAL '60 days')
    RETURNING users.id INTO new_id;
    INSERT INTO auth_identities (user_id, provider, provider_subject, email, email_verified, password_hash,
                                 password_updated_at, created_at)
    VALUES (new_id, 'password', username, username || '@example.test', TRUE,
            crypt(current_setting('seed.password'), gen_salt('bf', 10)), NOW(), NOW() - INTERVAL '60 days');
    RETURN new_id;
END $$ LANGUAGE plpgsql;

CREATE FUNCTION pg_temp.add_trait(source TEXT, name TEXT, cost INT, effect TEXT, description TEXT,
        categories TEXT[], lvl_up_cost INT DEFAULT NULL, uses INT DEFAULT 0, mp INT DEFAULT 0, ep INT DEFAULT 0,
        tp INT DEFAULT 0, lvl_up_effect TEXT DEFAULT 'None') RETURNS UUID AS $$
DECLARE new_id UUID;
BEGIN
    INSERT INTO traits (source_id, trait_name, lvl, purchase_cost, lvl_up_cost, trait_desc, trait_uses, mp_cost,
                        ep_cost, tp_cost, trait_effect, lvl_up_effect)
    VALUES (pg_temp.src(source), name, 1, cost, COALESCE(lvl_up_cost, cost / 2), description, uses, mp, ep, tp,
            effect, lvl_up_effect)
    RETURNING traits.id INTO new_id;
    INSERT INTO trait_categories (trait_id, category) SELECT new_id, c::trait_category FROM unnest(categories) c;
    RETURN new_id;
END $$ LANGUAGE plpgsql;

CREATE FUNCTION pg_temp.add_power(source TEXT, name TEXT, lvl INT, kind TEXT, effect TEXT, categories TEXT[],
        tp INT DEFAULT 2, mp INT DEFAULT NULL, ep INT DEFAULT NULL, hp INT DEFAULT NULL,
        components TEXT DEFAULT 'None', verbal BOOLEAN DEFAULT TRUE, sight BOOLEAN DEFAULT TRUE,
        somatic BOOLEAN DEFAULT TRUE, is_distinct BOOLEAN DEFAULT FALSE, concentration BOOLEAN DEFAULT FALSE,
        range TEXT DEFAULT '60', area TEXT DEFAULT '0', duration TEXT DEFAULT 'Instantaneous',
        empower TEXT DEFAULT 'None', lvl_up TEXT DEFAULT 'None') RETURNS UUID AS $$
DECLARE new_id UUID;
BEGIN
    INSERT INTO powers (source_id, name, lvl, type, tp_cost, hp_cost, mp_cost, ep_cost, material_components, verbal,
                        sight, somatic, is_distinct, concentration, range, area, duration, effect, empower_effect,
                        lvl_up_effect)
    VALUES (pg_temp.src(source), name, lvl, kind::power_type, tp, hp, mp, ep, components, verbal, sight, somatic,
            is_distinct, concentration, range, area, duration, effect, empower, lvl_up)
    RETURNING powers.id INTO new_id;
    INSERT INTO power_categories (power_id, category) SELECT new_id, c::power_category FROM unnest(categories) c;
    RETURN new_id;
END $$ LANGUAGE plpgsql;

CREATE FUNCTION pg_temp.add_item(source TEXT, name TEXT, kind TEXT, rarity TEXT, cost INT, description TEXT,
        effect TEXT DEFAULT NULL, magic BOOLEAN DEFAULT FALSE, attune BOOLEAN DEFAULT FALSE,
        charges INT DEFAULT NULL, stack INT DEFAULT 1, bundle INT DEFAULT 1, details JSONB DEFAULT '{}',
        base TEXT DEFAULT NULL, material TEXT DEFAULT NULL) RETURNS UUID AS $$
DECLARE new_id UUID;
BEGIN
    INSERT INTO items (source_id, name, item_type, base_item_id, material_id, is_magic, rarity, description, effect,
                       cost_bronze, stack_limit, bundle_quantity, requires_attunement, charges, details)
    VALUES (pg_temp.src(source), name, kind::item_type,
            CASE WHEN base IS NULL THEN NULL ELSE pg_temp.entity('item', base) END,
            CASE WHEN material IS NULL THEN NULL ELSE pg_temp.entity('item', material) END,
            magic, rarity::item_rarity, description, effect, cost, stack, bundle, attune, charges, details)
    RETURNING items.id INTO new_id;
    RETURN new_id;
END $$ LANGUAGE plpgsql;

-- Weapon stats and properties for an item.
CREATE FUNCTION pg_temp.weapon(item TEXT, weapon_type TEXT, dice TEXT, damage_type TEXT, bonus TEXT DEFAULT NULL,
        range_ft INT DEFAULT NULL, mag INT DEFAULT NULL, properties TEXT[] DEFAULT '{}') RETURNS VOID AS $$
BEGIN
    INSERT INTO item_weapons (item_id, weapon_type_id, damage_dice, damage_bonus, damage_type_id, range_ft, mag)
    VALUES (pg_temp.entity('item', item), pg_temp.lookup('weapon_types', weapon_type), dice, bonus,
            pg_temp.lookup('damage_types', damage_type), range_ft, mag);
    INSERT INTO item_weapon_properties (item_id, property_id)
    SELECT pg_temp.entity('item', item), pg_temp.lookup('weapon_properties', p) FROM unnest(properties) p;
END $$ LANGUAGE plpgsql;

CREATE FUNCTION pg_temp.add_race(source TEXT, name TEXT, min_size TEXT, max_size TEXT, movement INT,
        languages TEXT, description TEXT, racial_traits TEXT[]) RETURNS UUID AS $$
DECLARE new_id UUID;
BEGIN
    INSERT INTO races (source_id, race_name, min_race_size, max_race_size, movement, languages, race_description)
    VALUES (pg_temp.src(source), name, min_size::size, max_size::size, movement, languages, description)
    RETURNING races.id INTO new_id;
    INSERT INTO race_traits (race_id, trait_id, trait_name, sort_order)
    SELECT new_id, pg_temp.entity('trait', t), t, ord FROM unnest(racial_traits) WITH ORDINALITY AS x(t, ord);
    RETURN new_id;
END $$ LANGUAGE plpgsql;

CREATE FUNCTION pg_temp.add_job(source TEXT, name TEXT, description TEXT, job_traits TEXT[],
        primary_category TEXT, other_categories TEXT[] DEFAULT '{}') RETURNS UUID AS $$
DECLARE new_id UUID;
BEGIN
    INSERT INTO jobs (source_id, name, description) VALUES (pg_temp.src(source), name, description)
    RETURNING jobs.id INTO new_id;
    INSERT INTO job_traits (job_id, trait_id, sort_order)
    SELECT new_id, pg_temp.entity('trait', t), ord FROM unnest(job_traits) WITH ORDINALITY AS x(t, ord);
    INSERT INTO job_category_assignments (job_id, category_id, is_primary)
    SELECT new_id, jc.id, jc.category = primary_category
    FROM job_categories jc WHERE jc.category = primary_category OR jc.category = ANY (other_categories);
    RETURN new_id;
END $$ LANGUAGE plpgsql;

-- skills: '[{"skill": "Brawl", "rating": 60}]'. The creature type must belong to the creature's source.
CREATE FUNCTION pg_temp.add_creature(source TEXT, name TEXT, creature_type TEXT, threat INT, min_size TEXT,
        hp INT, description TEXT, max_size TEXT DEFAULT NULL, lore TEXT DEFAULT NULL,
        languages TEXT DEFAULT NULL, wp INT DEFAULT NULL, mp INT DEFAULT 0, ep INT DEFAULT 0, prio INT DEFAULT 1,
        movement INT DEFAULT 30, pd INT DEFAULT 0, md INT DEFAULT 0, skills JSONB DEFAULT '[]') RETURNS UUID AS $$
DECLARE
    new_id UUID;
    type_id UUID;
BEGIN
    SELECT ct.id INTO type_id FROM creature_types ct
    WHERE ct.source_id = pg_temp.src(source) AND ct.name_key = lower(creature_type);
    IF type_id IS NULL THEN RAISE EXCEPTION 'Seed: % has no creature type "%"', source, creature_type; END IF;
    INSERT INTO creatures (source_id, name, creature_type_id, threat_lvl, min_size, max_size, description, languages,
                           lore, hp, wp, mp, ep, prio, movement, pd, md, skills)
    VALUES (pg_temp.src(source), name, type_id, threat, min_size::size, max_size::size, description, languages, lore,
            hp, wp, mp, ep, prio, movement, pd, md, skills)
    RETURNING creatures.id INTO new_id;
    RETURN new_id;
END $$ LANGUAGE plpgsql;

CREATE FUNCTION pg_temp.attack(creature TEXT, name TEXT, skill TEXT, dice TEXT, damage_type TEXT,
        bonus TEXT DEFAULT 'PD', range_ft INT DEFAULT NULL, mag INT DEFAULT NULL,
        properties TEXT[] DEFAULT '{}') RETURNS VOID AS $$
DECLARE new_id UUID;
BEGIN
    INSERT INTO creature_attacks (creature_id, name, skill, range_ft, damage_dice, damage_bonus, damage_type_id, mag,
                                  sort_order)
    VALUES (pg_temp.entity('creature', creature), name, skill, range_ft, dice, bonus,
            pg_temp.lookup('damage_types', damage_type), mag,
            (SELECT COUNT(*) FROM creature_attacks a WHERE a.creature_id = pg_temp.entity('creature', creature)))
    RETURNING creature_attacks.id INTO new_id;
    INSERT INTO creature_attack_properties (attack_id, property_id)
    SELECT new_id, pg_temp.lookup('weapon_properties', p) FROM unnest(properties) p;
END $$ LANGUAGE plpgsql;

CREATE FUNCTION pg_temp.ability(creature TEXT, timing TEXT, name TEXT, effect TEXT, trait TEXT DEFAULT NULL,
        power TEXT DEFAULT NULL, lvl INT DEFAULT NULL, uses INT DEFAULT NULL, mp INT DEFAULT NULL,
        ep INT DEFAULT NULL, tp INT DEFAULT NULL) RETURNS VOID AS $$
BEGIN
    INSERT INTO creature_abilities (creature_id, timing, name, effect, trait_id, power_id, lvl, uses, mp_cost, ep_cost,
                                    tp_cost, sort_order)
    VALUES (pg_temp.entity('creature', creature), timing::ability_timing, name, effect,
            CASE WHEN trait IS NULL THEN NULL ELSE pg_temp.entity('trait', trait) END,
            CASE WHEN power IS NULL THEN NULL ELSE pg_temp.entity('power', power) END,
            lvl, uses, mp, ep, tp,
            (SELECT COUNT(*) FROM creature_abilities a WHERE a.creature_id = pg_temp.entity('creature', creature)));
END $$ LANGUAGE plpgsql;

-- An immunity, resistance, or weakness to a damage type or a status condition (whichever has that name).
CREATE FUNCTION pg_temp.augment(creature TEXT, kind TEXT, target TEXT) RETURNS VOID AS $$
BEGIN
    INSERT INTO creature_augments (creature_id, kind, target, damage_type_id, status_condition_id)
    VALUES (pg_temp.entity('creature', creature), kind::augment_kind, target,
            (SELECT id FROM damage_types WHERE name_key = lower(target)),
            (SELECT id FROM status_conditions WHERE name_key = lower(target)));
END $$ LANGUAGE plpgsql;

-- ---------- Rules ----------

CREATE FUNCTION pg_temp.add_chapter(book TEXT, title TEXT, number INT, description TEXT) RETURNS UUID AS $$
DECLARE
    new_id UUID;
    v_book UUID;
    v_source UUID;
BEGIN
    SELECT b.id, b.source_id INTO v_book, v_source FROM books b WHERE b.title_key = lower(book);
    IF v_book IS NULL THEN RAISE EXCEPTION 'Seed: no book called "%"', book; END IF;
    INSERT INTO rule_chapters (source_id, title, chapter_key, number, description)
    VALUES (v_source, title, 'seed-' || trim(both '-' FROM regexp_replace(lower(title), '[^a-z0-9]+', '-', 'g')),
            number, description)
    RETURNING rule_chapters.id INTO new_id;
    INSERT INTO book_chapters (book_id, chapter_id, sort_order)
    VALUES (v_book, new_id, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM book_chapters bc WHERE bc.book_id = v_book));
    RETURN new_id;
END $$ LANGUAGE plpgsql;

-- A section at the end of the chapter; its body goes through links().
CREATE FUNCTION pg_temp.add_section(chapter UUID, parent UUID, title TEXT, level INT, body TEXT) RETURNS UUID AS $$
DECLARE new_id UUID;
BEGIN
    INSERT INTO rule_sections (chapter_id, parent_id, title, level, slug, body, sort_order)
    VALUES (chapter, parent, title, level, trim(both '-' FROM regexp_replace(lower(title), '[^a-z0-9]+', '-', 'g')),
            pg_temp.links(body), (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM rule_sections s WHERE s.chapter_id = chapter))
    RETURNING rule_sections.id INTO new_id;
    RETURN new_id;
END $$ LANGUAGE plpgsql;

-- ---------- Characters ----------

-- A character as the API makes one (a row per attribute and per skill, an inventory), with its race, the race's
-- traits, and its sources. Stays a draft until finish().
CREATE FUNCTION pg_temp.new_character(owner TEXT, name TEXT, sheet TEXT, race TEXT DEFAULT NULL,
        job TEXT DEFAULT NULL, csize TEXT DEFAULT NULL, sources TEXT[] DEFAULT '{}', description TEXT DEFAULT '',
        motive TEXT DEFAULT '', ideals TEXT DEFAULT '', strengths TEXT DEFAULT '', flaws TEXT DEFAULT '',
        history TEXT DEFAULT '', important TEXT DEFAULT '', learned_languages TEXT DEFAULT '') RETURNS UUID AS $$
DECLARE
    cid UUID;
    rid UUID;
BEGIN
    INSERT INTO characters (user_id, status, name, description, motive, ideals, strengths, flaws, history,
                            important_characters, learned_languages, character_sheet_id, job_id, size,
                            created_at, updated_at)
    VALUES (pg_temp.uid(owner), 'draft', name, description, motive, ideals, strengths, flaws, history, important,
            learned_languages, (SELECT id FROM character_sheets WHERE name_key = lower(sheet)),
            CASE WHEN job IS NULL THEN NULL ELSE pg_temp.entity('job', job) END, csize::size,
            NOW() - INTERVAL '30 days', NOW() - INTERVAL '2 days')
    RETURNING id INTO cid;
    INSERT INTO character_attributes (character_id, attribute)
    SELECT cid, a FROM unnest(enum_range(NULL::character_attribute)) a;
    INSERT INTO character_skills (character_id, skill_id) SELECT cid, id FROM skills;
    INSERT INTO character_inventories (character_id) VALUES (cid);
    IF race IS NOT NULL THEN
        rid := pg_temp.entity('race', race);
        INSERT INTO character_races (character_id, race_id) VALUES (cid, rid);
        INSERT INTO character_traits (character_id, trait_id, source, race_id)
        SELECT cid, trait_id, 'racial', rid FROM race_traits WHERE race_id = rid;
        UPDATE characters SET language_race_id = rid WHERE id = cid;
    END IF;
    INSERT INTO character_content_sources (character_id, source_id) SELECT cid, pg_temp.src(s) FROM unnest(sources) s;
    RETURN cid;
END $$ LANGUAGE plpgsql;

-- Makes the character active, at full HP/WP/EP/MP.
CREATE FUNCTION pg_temp.finish(cid UUID) RETURNS VOID AS $$
BEGIN
    UPDATE characters c SET status = 'active', current_hp = s.max_hp, current_wp = s.max_wp, current_ep = s.max_ep,
                            current_mp = s.max_mp
    FROM character_stats s WHERE s.character_id = c.id AND c.id = cid;
END $$ LANGUAGE plpgsql;

-- (SQL helpers below use $1, $2, ... because a column wins over a parameter of the same name.)
CREATE FUNCTION pg_temp.attr(cid UUID, attribute TEXT, exp INT, job_points INT DEFAULT 0) RETURNS VOID AS $$
    UPDATE character_attributes SET exp_spent = $3, job_points_spent = $4
    WHERE character_id = $1 AND attribute = $2::character_attribute;
$$ LANGUAGE sql;

-- swap: the creation swap (must balance within combat skills and within life skills).
CREATE FUNCTION pg_temp.skill(cid UUID, skill TEXT, swap INT DEFAULT 0, exp INT DEFAULT 0,
        failures INT DEFAULT 0) RETURNS VOID AS $$
    UPDATE character_skills SET creation_adjustment = $3, exp_spent = $4, failures = $5
    WHERE character_id = $1 AND skill_id = pg_temp.lookup('skills', $2);
$$ LANGUAGE sql;

-- A trait from the character's job, paid with job points (levels past 1 are paid with EXP).
CREATE FUNCTION pg_temp.job_trait(cid UUID, trait TEXT, lvl INT DEFAULT 1, notes TEXT DEFAULT '') RETURNS VOID AS $$
    INSERT INTO character_traits (character_id, trait_id, source, job_id, lvl, job_points_spent, exp_spent, notes)
    SELECT $1, t.id, 'job', c.job_id, $3, t.purchase_cost, t.lvl_up_cost * ($3 - 1), $4
    FROM traits t, characters c WHERE t.id = pg_temp.entity('trait', $2) AND c.id = $1;
$$ LANGUAGE sql;

CREATE FUNCTION pg_temp.buy_trait(cid UUID, trait TEXT, lvl INT DEFAULT 1, notes TEXT DEFAULT '',
        uses_spent INT DEFAULT 0) RETURNS VOID AS $$
    INSERT INTO character_traits (character_id, trait_id, source, lvl, exp_spent, notes, uses_spent)
    SELECT $1, t.id, 'purchased', $3, t.purchase_cost + t.lvl_up_cost * ($3 - 1), $4, $5
    FROM traits t WHERE t.id = pg_temp.entity('trait', $2);
$$ LANGUAGE sql;

-- 10 EXP to learn a power, 5 more per level gained.
CREATE FUNCTION pg_temp.learn(cid UUID, power TEXT, lvl INT DEFAULT 1, notes TEXT DEFAULT '') RETURNS VOID AS $$
    INSERT INTO character_powers (character_id, power_id, lvl, exp_spent, notes)
    VALUES (cid, pg_temp.entity('power', power), lvl, 10 + 5 * (lvl - 1), notes);
$$ LANGUAGE sql;

CREATE FUNCTION pg_temp.award(cid UUID, amount INT, reason TEXT, by_user TEXT, ago INTERVAL) RETURNS VOID AS $$
    INSERT INTO character_exp_awards (character_id, amount, reason, awarded_by_user_id, created_at)
    VALUES (cid, amount, reason, pg_temp.uid(by_user), NOW() - ago);
$$ LANGUAGE sql;

CREATE FUNCTION pg_temp.money(cid UUID, platinum INT, gold INT, silver INT, bronze INT) RETURNS VOID AS $$
    UPDATE character_inventories SET platinum = $2, gold = $3, silver = $4, bronze = $5 WHERE character_id = $1;
$$ LANGUAGE sql;

-- Inventory slots "<group> 1" .. "<group> n".
CREATE FUNCTION pg_temp.slots(cid UUID, grp TEXT, n INT) RETURNS VOID AS $$
    INSERT INTO character_inventory_slots (character_id, label, group_name, sort_order)
    SELECT cid, grp || ' ' || i, grp, (SELECT COUNT(*) FROM character_inventory_slots s WHERE s.character_id = cid) + i
    FROM generate_series(1, n) i;
$$ LANGUAGE sql;

-- An item at a place (armor, left_hand, right_hand, both_hands, bag, components, quest) or in a slot, by label.
CREATE FUNCTION pg_temp.give(cid UUID, item TEXT, place TEXT, slot TEXT DEFAULT NULL, qty INT DEFAULT 1,
        attuned BOOLEAN DEFAULT FALSE, charges INT DEFAULT NULL, custom_name TEXT DEFAULT NULL,
        notes TEXT DEFAULT '') RETURNS VOID AS $$
DECLARE slot_id UUID;
BEGIN
    IF slot IS NOT NULL THEN
        SELECT s.id INTO slot_id FROM character_inventory_slots s WHERE s.character_id = cid AND s.label = slot;
        IF slot_id IS NULL THEN RAISE EXCEPTION 'Seed: no slot "%"', slot; END IF;
    END IF;
    INSERT INTO character_items (character_id, item_id, custom_name, location, slot_id, quantity, attuned,
                                 charges_remaining, notes, sort_order)
    VALUES (cid, CASE WHEN item IS NULL THEN NULL ELSE pg_temp.entity('item', item) END, custom_name,
            place::inventory_location, slot_id, qty, attuned, charges, notes,
            (SELECT COUNT(*) FROM character_items ci WHERE ci.character_id = cid));
END $$ LANGUAGE plpgsql;

-- A companion copied from a creature's stats (creature given) or entered by hand.
CREATE FUNCTION pg_temp.companion(cid UUID, name TEXT, kind TEXT, creature TEXT DEFAULT NULL, hp INT DEFAULT NULL,
        mp INT DEFAULT 0, ep INT DEFAULT 0, prio INT DEFAULT 1, movement INT DEFAULT 30, pd INT DEFAULT 0,
        md INT DEFAULT 0, hp_lost INT DEFAULT 0, active BOOLEAN DEFAULT TRUE, notes TEXT DEFAULT '') RETURNS VOID AS $$
DECLARE c creatures%ROWTYPE;
BEGIN
    IF creature IS NOT NULL THEN
        SELECT * INTO c FROM creatures WHERE id = pg_temp.entity('creature', creature);
    ELSE
        c.hp := hp; c.wp := NULL; c.mp := mp; c.ep := ep; c.prio := prio; c.movement := movement; c.pd := pd; c.md := md;
    END IF;
    INSERT INTO character_companions (character_id, creature_id, name, kind, active, hp, wp, mp, ep, prio, movement,
                                      pd, md, current_hp, current_wp, current_mp, current_ep, notes, sort_order)
    VALUES (cid, c.id, name, kind, active, c.hp, c.wp, c.mp, c.ep, c.prio, c.movement, c.pd, c.md,
            GREATEST(0, c.hp - hp_lost), c.wp, c.mp, c.ep, notes,
            (SELECT COUNT(*) FROM character_companions x WHERE x.character_id = cid));
END $$ LANGUAGE plpgsql;

CREATE FUNCTION pg_temp.note(cid UUID, title TEXT, body TEXT, pinned BOOLEAN DEFAULT FALSE,
        ago INTERVAL DEFAULT '1 day') RETURNS VOID AS $$
    INSERT INTO character_notes (character_id, title, body, pinned, sort_order, created_at, updated_at)
    VALUES (cid, title, pg_temp.links(body), pinned,
            (SELECT COUNT(*) FROM character_notes n WHERE n.character_id = cid), NOW() - ago - INTERVAL '3 days',
            NOW() - ago);
$$ LANGUAGE sql;

-- ---------- Campaigns ----------

-- As the API makes one: a content source, the campaign row, the owner, and Calthora's creature types.
CREATE FUNCTION pg_temp.add_campaign(owner TEXT, name TEXT, description TEXT, join_open BOOLEAN DEFAULT TRUE)
        RETURNS UUID AS $$
DECLARE new_id UUID;
BEGIN
    INSERT INTO content_sources (source_name, source_desc, kind, visibility, owner_user_id, created_at)
    VALUES (name, description, 'campaign', 'members', pg_temp.uid(owner), NOW() - INTERVAL '40 days')
    RETURNING content_sources.id INTO new_id;
    INSERT INTO campaigns (id, join_enabled, created_at) VALUES (new_id, join_open, NOW() - INTERVAL '40 days');
    INSERT INTO source_members (source_id, user_id, role) VALUES (new_id, pg_temp.uid(owner), 'owner');
    INSERT INTO creature_types (source_id, name, description)
    SELECT new_id, t.name, t.description FROM creature_types t WHERE t.source_id = pg_temp.src('Calthora');
    RETURN new_id;
END $$ LANGUAGE plpgsql;

-- role: editor (co-storyteller) or viewer (player).
CREATE FUNCTION pg_temp.member(campaign UUID, username TEXT, role TEXT) RETURNS VOID AS $$
    INSERT INTO source_members (source_id, user_id, role, granted_by_user_id)
    VALUES (campaign, pg_temp.uid(username), role::source_role,
            (SELECT owner_user_id FROM content_sources WHERE id = campaign));
$$ LANGUAGE sql;

-- Brings a character into a campaign as the API does: a deep copy that can also use the campaign's content.
CREATE FUNCTION pg_temp.bring(cid UUID, campaign UUID) RETURNS UUID AS $$
DECLARE copy_id UUID;
BEGIN
    copy_id := copy_character_to_campaign(cid, campaign);
    INSERT INTO character_content_sources (character_id, source_id) VALUES (copy_id, campaign) ON CONFLICT DO NOTHING;
    RETURN copy_id;
END $$ LANGUAGE plpgsql;

CREATE FUNCTION pg_temp.folder(campaign UUID, parent UUID, name TEXT, author TEXT, ord INT) RETURNS UUID AS $$
    INSERT INTO campaign_note_folders (campaign_id, parent_id, name, author_user_id, sort_order)
    VALUES (campaign, parent, name, pg_temp.uid(author), ord) RETURNING id;
$$ LANGUAGE sql;

CREATE FUNCTION pg_temp.campaign_note(campaign UUID, folder UUID, title TEXT, body TEXT, author TEXT, ord INT,
        ago INTERVAL DEFAULT '2 days', editor TEXT DEFAULT NULL) RETURNS VOID AS $$
    INSERT INTO campaign_notes (campaign_id, folder_id, title, body, author_user_id, edited_by_user_id, sort_order,
                                created_at, updated_at)
    VALUES (campaign, folder, title, pg_temp.links(body), pg_temp.uid(author),
            pg_temp.uid(COALESCE(editor, author)), ord, NOW() - ago - INTERVAL '5 days', NOW() - ago);
$$ LANGUAGE sql;

-- Chat. to: whisper recipients (a whisper with none goes to the storytellers only).
CREATE FUNCTION pg_temp.say(campaign UUID, sender TEXT, body TEXT, ago INTERVAL, whisper BOOLEAN DEFAULT FALSE,
        "to" TEXT[] DEFAULT '{}') RETURNS VOID AS $$
DECLARE new_id UUID;
BEGIN
    INSERT INTO campaign_messages (campaign_id, kind, sender_user_id, is_whisper, body, created_at)
    VALUES (campaign, 'message', pg_temp.uid(sender), whisper, pg_temp.links(body), NOW() - ago)
    RETURNING campaign_messages.id INTO new_id;
    INSERT INTO campaign_message_recipients (message_id, user_id) SELECT new_id, pg_temp.uid(u) FROM unnest("to") u;
END $$ LANGUAGE plpgsql;

CREATE FUNCTION pg_temp.system_message(campaign UUID, body TEXT, ago INTERVAL) RETURNS VOID AS $$
    INSERT INTO campaign_messages (campaign_id, kind, body, created_at) VALUES (campaign, 'system', body, NOW() - ago);
$$ LANGUAGE sql;

-- A d100 skill roll, with the degree worked out as the API does (DiceRoller.degree).
CREATE FUNCTION pg_temp.skill_roll(campaign UUID, sender TEXT, label TEXT, rating INT, rolled INT, ago INTERVAL,
        whisper BOOLEAN DEFAULT FALSE) RETURNS VOID AS $$
DECLARE degree TEXT;
BEGIN
    degree := CASE WHEN rolled >= 96 THEN 'FUMBLE' WHEN rolled <= 5 THEN 'CRITICAL' WHEN rolled > rating THEN 'FAILURE'
                   WHEN rolled * 4 < rating THEN 'SUPERIOR' WHEN rolled * 2 < rating THEN 'MAJOR' ELSE 'SUCCESS' END;
    INSERT INTO campaign_messages (campaign_id, kind, sender_user_id, is_whisper, body, data, created_at)
    VALUES (campaign, 'roll', pg_temp.uid(sender), whisper,
            label || ': ' || rolled || ' vs ' || rating || '% — '
                || CASE degree WHEN 'CRITICAL' THEN 'Critical success' WHEN 'SUPERIOR' THEN 'Superior success'
                               WHEN 'MAJOR' THEN 'Major success' WHEN 'SUCCESS' THEN 'Success'
                               WHEN 'FAILURE' THEN 'Failure' ELSE 'Fumble' END,
            jsonb_build_object('type', 'skill', 'label', label, 'formula', '1d100', 'skillRating', rating,
                               'modifier', 0, 'rating', rating, 'roll', rolled, 'total', rolled, 'degree', degree,
                               'success', degree IN ('CRITICAL', 'SUPERIOR', 'MAJOR', 'SUCCESS')),
            NOW() - ago);
END $$ LANGUAGE plpgsql;

-- A dice roll of one group (count x sides, the faces given) plus a modifier.
CREATE FUNCTION pg_temp.dice_roll(campaign UUID, sender TEXT, label TEXT, sides INT, faces INT[], modifier INT,
        ago INTERVAL) RETURNS VOID AS $$
DECLARE
    formula TEXT := cardinality(faces) || 'd' || sides
                    || CASE WHEN modifier > 0 THEN ' + ' || modifier WHEN modifier < 0 THEN ' - ' || abs(modifier) ELSE '' END;
    total INT := (SELECT SUM(f) FROM unnest(faces) f) + modifier;
BEGIN
    INSERT INTO campaign_messages (campaign_id, kind, sender_user_id, body, data, created_at)
    VALUES (campaign, 'roll', pg_temp.uid(sender),
            label || ': ' || formula || ' = ' || total
                || CASE WHEN cardinality(faces) > 1 OR modifier <> 0 THEN ' (' || array_to_string(faces, ', ') || ')' ELSE '' END,
            jsonb_build_object('type', 'dice', 'label', label, 'formula', formula,
                               'dice', jsonb_build_array(jsonb_build_object('count', cardinality(faces), 'sides', sides,
                                                                            'negative', FALSE, 'results', to_jsonb(faces))),
                               'modifier', modifier, 'total', total),
            NOW() - ago);
END $$ LANGUAGE plpgsql;

-- ============================================================================================================
-- Accounts
-- ============================================================================================================

SELECT pg_temp.add_user('sage', 'Sage', seen => '20 minutes');
SELECT pg_temp.add_user('quill', 'Quill', seen => '3 hours');
SELECT pg_temp.add_user('rowan', 'Rowan', seen => '10 minutes');
SELECT pg_temp.add_user('mira', 'Mira', seen => '1 day');
SELECT pg_temp.add_user('tobin', 'Tobin', seen => '4 days');
SELECT pg_temp.add_user('helper', 'Helper (admin)', admin => TRUE, seen => '2 days');
SELECT pg_temp.add_user('blocked', 'Blocked Tester', seen => '12 days');
UPDATE users SET disabled_at = NOW() - INTERVAL '10 days',
                 blocked_reason = 'Posted spam in campaign chats (test account for the admin page).'
WHERE id = pg_temp.uid('blocked');

-- ============================================================================================================
-- A paid book: only rowan owns it, so it shows for rowan and is hidden from the other players.
-- ============================================================================================================

INSERT INTO content_sources (source_name, source_desc, kind, visibility)
VALUES ('Sunken Archive', 'A drowned library beneath the Fen Kingdoms: deep-sea traits, powers, and relics. (Test book: only rowan owns it.)',
        'book', 'entitled');
INSERT INTO books (source_id, title, description)
VALUES (pg_temp.src('Sunken Archive'), 'Sunken Archive', 'Secrets of the drowned library.');
INSERT INTO user_entitlements (user_id, source_id, origin) VALUES (pg_temp.uid('rowan'), pg_temp.src('Sunken Archive'), 'gift');
INSERT INTO creature_types (source_id, name, description)
VALUES (pg_temp.src('Sunken Archive'), 'Aques', 'Creatures that live in water.');

-- ============================================================================================================
-- Traits
-- ============================================================================================================

-- Racial traits (each race's add up to 50 EXP).
SELECT pg_temp.add_trait('Core', 'Ember Blood', 25,
    'You are resistant to Fire damage. When you take Fire damage, your next Destruction Magic roll this round has a 10% bonus.',
    'The fire of the forge-mountains runs in Emberkin veins.', '{racial,passive,defense}');
SELECT pg_temp.add_trait('Core', 'Kindle Spark', 25,
    'As a declared action, throw a spark at a creature within 30 ft: it takes 1d6 Fire damage (Dodge to avoid).',
    'Emberkin can coax a spark from their fingertips.', '{racial,declared,damage}', uses => 2, tp => 2,
    lvl_up_effect => 'The damage increases by 1d6.');
SELECT pg_temp.add_trait('Core', 'Stone Skin', 30,
    'You gain 5 temporary HP at the start of each combat. You are resistant to Bludgeoning damage while not wearing heavy armor.',
    'Stoneborn skin hardens like granite when danger is near.', '{racial,passive,defense}');
SELECT pg_temp.add_trait('Core', 'Tremor Sense', 20,
    'You sense the location of creatures moving on the ground within 30 ft, even when blinded.',
    'Stoneborn feel footsteps through the earth.', '{racial,passive,utility_exploration}');
SELECT pg_temp.add_trait('Core', 'Gill Breathing', 20,
    'You can breathe air and water, and you have a swim speed equal to your movement.',
    'Tidewalkers are as at home in the sea as on land.', '{racial,passive,mobility}');
SELECT pg_temp.add_trait('Core', 'Undertow Grip', 30,
    'When you hit a creature with a melee attack, you can spend 1 TP to pull it 5 ft toward you; it has a 20% penalty on its next Dodge roll.',
    'A Tidewalker''s grip drags like the tide.', '{racial,triggered,control}', tp => 1);
SELECT pg_temp.add_trait('Calthora', 'Fade Step', 25,
    'Once per round, after you take the dash action, you become Invisible until the start of your next turn.',
    'Mistlings slip between moments.', '{racial,triggered,stealth_deception,mobility}', uses => 3);
SELECT pg_temp.add_trait('Calthora', 'Mist Veil', 25,
    'You can cast a 10 ft cloud of mist centred on yourself (2 TP). Creatures inside are lightly obscured until the end of the round.',
    'A thin fog follows Mistlings wherever they go.', '{racial,declared,stealth_deception}', tp => 2, mp => 5);
SELECT pg_temp.add_trait('Calthora', 'Bark Hide', 20,
    'Your PD counts as 2 higher when you defend with Resilience.', 'Thornfolk skin is rough as bark.',
    '{racial,passive,defense}');
SELECT pg_temp.add_trait('Calthora', 'Thorn Lash', 30,
    'Your unarmed strikes deal 1d6 Piercing damage and have reach.', 'Thornfolk grow thorny vines along their arms.',
    '{racial,passive,weapon,damage}');

-- Job traits.
SELECT pg_temp.add_trait('Core', 'Shield Wall', 20,
    'While you hold a shield, allies within 5 ft of you have a 10% bonus on Dodge rolls.',
    'Vanguards lock shields with the people beside them.', '{defense,passive}');
SELECT pg_temp.add_trait('Core', 'Rallying Cry', 15,
    'As a declared action (1 TP), each ally who can hear you gains 1d6 temporary HP.',
    'A shout that steadies the line.', '{buff,declared,healing_recovery}', uses => 2, tp => 1, ep => 5);
SELECT pg_temp.add_trait('Core', 'Hold the Line', 15,
    'Creatures that start their turn within 5 ft of you have their movement halved.',
    'Nobody gets past a Vanguard without a fight.', '{control,passive}');
SELECT pg_temp.add_trait('Core', 'Brace', 10,
    'When you are hit by a melee attack, spend 1 TP to reduce the damage by your PD.', 'Plant your feet and take it.',
    '{defense,triggered}', tp => 1);
SELECT pg_temp.add_trait('Core', 'Arcane Recovery', 20,
    'Once per long rest, during a short rest, regain MP equal to half your Magic attribute.',
    'Arcanists learn to draw power back from the world around them.', '{magic,resource_economy,healing_recovery}', uses => 1);
SELECT pg_temp.add_trait('Core', 'Spell Echo', 20,
    'When you cast a Destruction power, you can spend its MP cost again to cast it a second time at a new target.',
    'A spell that rings twice.', '{magic,damage,triggered}', uses => 1);
SELECT pg_temp.add_trait('Core', 'Mana Shield', 15,
    'When you take damage, you can spend MP instead of HP, 2 MP for each point.', 'A shimmer of raw mana.',
    '{magic,defense,triggered}');
SELECT pg_temp.add_trait('Core', 'Trailblazer', 15,
    'Difficult terrain does not slow you or allies who follow your path.', 'Wayfinders always know the way through.',
    '{mobility,utility_exploration,passive}');
SELECT pg_temp.add_trait('Core', 'Hunter''s Mark', 20,
    'As a declared action (1 TP), mark a creature you can see. Your attacks against it deal an extra 1d6 damage until it drops.',
    'Pick your prey.', '{damage,declared,debuff}', uses => 3, tp => 1, lvl_up_effect => 'The extra damage becomes 1d8.');
SELECT pg_temp.add_trait('Core', 'Keen Eye', 15,
    'Your Perception rating is 10% higher, and you can read tracks up to a week old.', 'Nothing escapes a Wayfinder.',
    '{skill,utility_exploration,passive}');
SELECT pg_temp.add_trait('Core', 'Soothing Verse', 20,
    'As a declared action (2 TP), sing to restore 1d8 + MD HP to one ally who can hear you.',
    'A gentle song that closes wounds.', '{healing_recovery,declared,social_roleplay}', mp => 6, tp => 2);
SELECT pg_temp.add_trait('Core', 'Battle Hymn', 20,
    'Allies within 30 ft who can hear you gain the Inspired condition until the end of the round.',
    'The rhythm of war.', '{buff,declared,status_conditions}', uses => 2, mp => 8, tp => 2);
SELECT pg_temp.add_trait('Core', 'Silver Tongue', 10,
    'You have a 15% bonus on Convince rolls against creatures that are not hostile.', 'Words are a Hearthsinger''s blade.',
    '{social_roleplay,skill,passive}');
SELECT pg_temp.add_trait('Calthora', 'Bone Servant', 25,
    'You raise a Restless Skeleton that obeys your commands. It acts on your turn. If it drops to 0 HP it crumbles until your next long rest.',
    'Gravewardens keep the dead close.', '{summoning_companions,declared}', uses => 1, mp => 10, tp => 3);
SELECT pg_temp.add_trait('Calthora', 'Death Ward', 25,
    'The first time each day you would drop to 0 HP, you drop to 1 HP instead.', 'The grave refuses you, for now.',
    '{defense,triggered,healing_recovery}', uses => 1);
SELECT pg_temp.add_trait('Calthora', 'Whisper of the Grave', 10,
    'Ask a corpse up to three questions. It answers truthfully but briefly.', 'The dead remember.',
    '{utility_exploration,social_roleplay}', uses => 1, mp => 5);

-- Traits anyone can buy.
SELECT pg_temp.add_trait('Core', 'Quick Reflexes', 20,
    'You gain +1 Priority, and you cannot be surprised while conscious.', 'Always first to react.', '{passive,buff}');
SELECT pg_temp.add_trait('Core', 'Second Wind', 15,
    'Once per short rest, as a declared action (1 TP), regain 2d6 + Body/10 HP.', 'Dig deep and keep going.',
    '{healing_recovery,declared}', uses => 1, tp => 1);
SELECT pg_temp.add_trait('Core', 'Pack Mule', 10,
    'You have 2 extra inventory slots.', 'You can carry far more than you should.', '{crafting_items,passive}');
SELECT pg_temp.add_trait('Core', 'Stable Body', 20,
    'You can attune to 1 more item.', 'Your body holds magic well.', '{magic,passive,resource_economy}',
    lvl_up_effect => 'One more attunement per level.');
SELECT pg_temp.add_trait('Core', 'Night Vision', 10,
    'You see in darkness up to 60 ft as if it were dim light.', 'Eyes that drink in the faintest light.',
    '{passive,utility_exploration}');
SELECT pg_temp.add_trait('Core', 'Lucky Break', 25,
    'Once per long rest, after you roll, you can reroll a skill roll and use either result.', 'Fortune smiles on you.',
    '{triggered,other}', uses => 1);
SELECT pg_temp.add_trait('Calthora', 'Fen Stalker', 15,
    'You move through swamps and marshes at full speed and have a 15% bonus on Stealth there.', 'Born in the reeds.',
    '{stealth_deception,environmental,mobility}');
SELECT pg_temp.add_trait('Sunken Archive', 'Drowned Memory', 20,
    'Once per long rest, recall a fact from a book you have never read (the storyteller answers truthfully).',
    'Knowledge from the drowned library seeps into your dreams.', '{utility_exploration,other}', uses => 1);
SELECT pg_temp.add_trait('Sunken Archive', 'Pressure Sense', 15,
    'You know the depth and direction of open water within a mile.', 'You feel the weight of the deep.',
    '{passive,environmental}');

-- ============================================================================================================
-- Powers
-- ============================================================================================================

SELECT pg_temp.add_power('Core', 'Ember Bolt', 1, 'Destruction',
    'Make a Destruction Magic attack against a creature in range. On a hit it takes 1d10 + MD Fire damage.',
    '{damage,fire,magic,light_attack}', mp => 4, empower => 'Spend 4 more MP to deal 2d10 + MD instead.',
    lvl_up => 'The damage increases by 1d10 every 2 levels.');
SELECT pg_temp.add_power('Core', 'Frost Lance', 2, 'Destruction',
    'A spear of ice hits every creature in a 60 ft line: 2d8 + MD Cold damage (Dodge to avoid).',
    '{damage,cold,magic,strong_attack}', tp => 3, mp => 8, range => 'Self', area => '60 ft line');
SELECT pg_temp.add_power('Core', 'Chain Spark', 3, 'Destruction',
    'Lightning hits a creature in range, then jumps to up to two others within 15 ft of it. Each takes 2d6 + MD Lightning damage.',
    '{damage,lightning,magic}', tp => 3, mp => 12, range => '90');
SELECT pg_temp.add_power('Core', 'Mending Light', 1, 'Support',
    'A creature you touch regains 1d8 + MD HP.', '{healing_recovery,light}', mp => 5, range => 'Touch', sight => FALSE,
    lvl_up => 'Heals 1d8 more per level.');
SELECT pg_temp.add_power('Core', 'Barrier of Will', 2, 'Support',
    'A shimmering barrier surrounds a creature in range: it gains temporary HP equal to 10 + MD for the duration.',
    '{defense,buff}', mp => 8, duration => '1 minute', concentration => TRUE, range => '30');
SELECT pg_temp.add_power('Core', 'Haste', 4, 'Support',
    'A willing creature in range gains the Rush condition and +10 ft movement for the duration.',
    '{buff,rush,mobility}', tp => 2, mp => 15, duration => '1 minute', concentration => TRUE, range => '30',
    components => 'A shaving of licorice root');
SELECT pg_temp.add_power('Core', 'Hex of Frailty', 2, 'Sabotage',
    'A creature in range must make a Self roll or become Enfeebled and Cursed for the duration.',
    '{debuff,enfeeble,cursed,dark}', mp => 8, duration => '3 rounds', concentration => TRUE);
SELECT pg_temp.add_power('Core', 'Binding Roots', 1, 'Sabotage',
    'Roots burst from the ground in a 10 ft square. Creatures there make a Dodge roll or are Restrained until they break free (Athletics, 2 TP).',
    '{control,restrained}', mp => 6, area => '10 ft square', duration => '2 rounds');
SELECT pg_temp.add_power('Core', 'Mind Fog', 3, 'Sabotage',
    'Creatures in a 20 ft sphere make a Mind roll or are Dazed and take 1d6 Psychic damage at the start of each round.',
    '{debuff,psychic,dazed,control}', mp => 12, area => '20 ft sphere', duration => '1 minute', concentration => TRUE,
    verbal => FALSE);
SELECT pg_temp.add_power('Core', 'Feather Fall', 1, 'Utility',
    'Up to five falling creatures in range slow down and take no falling damage.', '{mobility,triggered}', tp => 0,
    mp => 3, somatic => FALSE, range => '60', duration => '1 minute');
SELECT pg_temp.add_power('Core', 'Light Mote', 1, 'Utility',
    'A floating mote of light sheds bright light in a 20 ft radius. You can move it 30 ft as a free action.',
    '{light,magic}', tp => 1, mp => 1, duration => '1 hour', range => '30');
SELECT pg_temp.add_power('Core', 'Raise Bones', 3, 'Utility',
    'Raise a Restless Skeleton from a corpse in range. It obeys you until the end of the duration.',
    '{summoning_companions,dark}', tp => 3, mp => 15, components => 'A corpse or a pile of bones',
    duration => '8 hours', range => '10', is_distinct => TRUE);
SELECT pg_temp.add_power('Calthora', 'Tidecall', 2, 'Destruction',
    'A wave crashes through a 30 ft cone: 2d6 + MD Bludgeoning damage and creatures are knocked Prone (Dodge to avoid both).',
    '{damage,bludgeoning,prone,control}', tp => 3, mp => 10, range => 'Self', area => '30 ft cone');
SELECT pg_temp.add_power('Sunken Archive', 'Abyssal Call', 4, 'Sabotage',
    'A creature in range hears the call of the deep: it is Frightened of you and Silenced for the duration (Mind roll to resist).',
    '{debuff,frightened,silenced,psychic}', mp => 16, duration => '2 rounds', range => '60');

-- ============================================================================================================
-- Items (cost in bronze: 100 bronze = 1 gold)
-- ============================================================================================================

SELECT pg_temp.add_item('Core', 'Iron', 'metal', 'common', 500, 'Plain, dependable iron.',
    details => '{"armor_effect": "No effect.", "weapon_effect": "No effect."}');
SELECT pg_temp.add_item('Core', 'Steel', 'metal', 'uncommon', 2000, 'Folded steel, lighter and harder than iron.',
    details => '{"armor_effect": "Dodge penalties from the armor are reduced by 5%.", "weapon_effect": "Light attacks gain a 5% bonus."}');

SELECT pg_temp.add_item('Core', 'Iron Long Sword', 'weapon', 'common', 1500, 'A straight, double-edged sword.', material => 'Iron');
SELECT pg_temp.weapon('Iron Long Sword', 'Martial', '1d8', 'Slashing', 'PD', properties => '{Versatile}');
SELECT pg_temp.add_item('Core', 'Iron Dagger', 'weapon', 'common', 200, 'A short blade, easy to hide.', material => 'Iron');
SELECT pg_temp.weapon('Iron Dagger', 'Simple', '1d4', 'Piercing', 'PD', properties => '{Light,Finesse,Thrown}');
SELECT pg_temp.add_item('Core', 'Iron Warhammer', 'weapon', 'common', 1800, 'A heavy hammer with a spiked back.', material => 'Iron');
SELECT pg_temp.weapon('Iron Warhammer', 'Martial', '1d10', 'Bludgeoning', 'PD', properties => '{Heavy,Crusher}');
SELECT pg_temp.add_item('Core', 'Steel Greatsword', 'weapon', 'uncommon', 5000, 'A blade as tall as its wielder.', material => 'Steel');
SELECT pg_temp.weapon('Steel Greatsword', 'Colossal', '2d8', 'Slashing', 'PD', properties => '{Colossal,Two-Hand}');
SELECT pg_temp.add_item('Core', 'Oak Longbow', 'weapon', 'common', 2500, 'A tall bow of seasoned oak.');
SELECT pg_temp.weapon('Oak Longbow', 'Bow', '1d8', 'Piercing', NULL, 120, NULL, '{Ammunition,Two-Hand,Drawed}');
SELECT pg_temp.add_item('Core', 'Flintlock Pistol', 'weapon', 'uncommon', 7500, 'Loud, smoky, and very effective.');
SELECT pg_temp.weapon('Flintlock Pistol', 'Firearm', '2d6', 'Piercing', NULL, 60, 1, '{Ammunition,Loading}');
SELECT pg_temp.add_item('Core', 'Ash Staff', 'weapon', 'common', 1000, 'A staff of pale ash wood that hums with mana.');
SELECT pg_temp.weapon('Ash Staff', 'Arcane Focus', '1d6', 'Force', 'MD', 60, NULL, '{Two-Hand,Magic Shield}');
-- A magic weapon based on another: it keeps the sword's stats but deals Fire damage.
SELECT pg_temp.add_item('Core', 'Emberbrand', 'weapon', 'rare', 60000, 'A long sword whose edge glows like a coal.',
    effect => 'Deals Fire damage instead of Slashing. Once per round on a hit, spend 5 MP to deal an extra 1d6 Fire damage.',
    magic => TRUE, attune => TRUE, base => 'Iron Long Sword');
SELECT pg_temp.weapon('Emberbrand', 'Martial', '1d8', 'Fire', 'PD', properties => '{Versatile}');

SELECT pg_temp.add_item('Core', 'Leather Armor', 'armor', 'common', 1000, 'Boiled leather, light and quiet.',
    details => '{"strength_req": 0, "modifiers": [{"skill": "Dodge", "value": 10}]}');
SELECT pg_temp.add_item('Core', 'Chain Shirt', 'armor', 'common', 5000, 'Interlocking iron rings.', material => 'Iron',
    details => '{"strength_req": 45, "modifiers": [{"skill": "Dodge", "value": -10}, {"skill": "Resilience", "value": 15}]}');
SELECT pg_temp.add_item('Core', 'Plate Armor', 'armor', 'uncommon', 150000, 'Full plate, heavy and loud.', material => 'Steel',
    details => '{"strength_req": 60, "modifiers": [{"skill": "Dodge", "value": -20}, {"skill": "Resilience", "value": 30}, {"skill": "Stealth", "value": -30}]}');
SELECT pg_temp.add_item('Core', 'Wooden Buckler', 'shield', 'common', 500, 'A small round shield.',
    details => '{"strength_req": 0, "modifiers": [{"skill": "Dodge", "value": 5}]}');

SELECT pg_temp.add_item('Core', 'Standard Arrows', 'ammunition', 'common', 100, 'A bundle of fletched arrows.',
    stack => 40, bundle => 20, details => '{"ammo_type": "arrow"}');
SELECT pg_temp.add_item('Core', 'Lead Shot', 'ammunition', 'common', 200, 'Shot and powder for firearms.',
    stack => 20, bundle => 10, details => '{"ammo_type": "bullet"}');

SELECT pg_temp.add_item('Core', 'Minor Healing Potion', 'potion', 'common', 5000, 'A red draught that tastes of cherries.',
    effect => 'Drink (1 TP) to regain 2d4 + 2 HP.', stack => 5);
SELECT pg_temp.add_item('Core', 'Mana Tonic', 'potion', 'uncommon', 8000, 'A blue, fizzing tonic.',
    effect => 'Drink (1 TP) to regain 15 MP.', stack => 5);
SELECT pg_temp.add_item('Core', 'Common Bag', 'bag', 'common', 200, 'A sturdy canvas backpack.',
    details => '{"inventory_slots": 4}');
SELECT pg_temp.add_item('Core', 'Bag of Holding', 'bag', 'rare', 400000, 'Bigger on the inside.', magic => TRUE,
    effect => 'Holds far more than it should. Turning it inside out empties it.', details => '{"inventory_slots": 10}');
SELECT pg_temp.add_item('Core', 'Field Med Kit', 'med_kit', 'common', 2500, 'Bandages, salves, and a needle.',
    effect => 'Spend a charge and 2 TP to make a First Aid roll with a 20% bonus.', charges => 5);
SELECT pg_temp.add_item('Core', 'Primer of Alchemy', 'skill_book', 'uncommon', 10000, 'A well-thumbed alchemy textbook.',
    details => '{"skills": ["Alchemy"], "skill_bonus": 10, "sessions": 2}');
SELECT pg_temp.add_item('Core', 'Alchemist''s Kit', 'tool', 'common', 5000, 'Glassware, burners, and reagents.',
    details => '{"discipline": "alchemy"}');
SELECT pg_temp.add_item('Core', 'Smithing Hammer', 'tool', 'common', 1500, 'A balanced cross-peen hammer.',
    details => '{"discipline": "smithing"}');
SELECT pg_temp.add_item('Core', 'Glowcap Mushroom', 'alchemy_ingredient', 'common', 50, 'A faintly glowing mushroom.',
    stack => 10, details => '{"role": "tonic"}');
SELECT pg_temp.add_item('Core', 'Nightshade Berry', 'alchemy_ingredient', 'uncommon', 300, 'Deadly in small doses.',
    stack => 10, details => '{"role": "poison"}');
SELECT pg_temp.add_item('Core', 'Trail Rations', 'cooking_ingredient', 'common', 50, 'Dried meat, hard bread, nuts.',
    stack => 10);
SELECT pg_temp.add_item('Core', 'Ruby', 'gem', 'rare', 50000, 'A deep red gem.',
    details => '{"magic_item_effect": "Set into a magic item, its Fire damage increases by 1d4."}');
SELECT pg_temp.add_item('Core', 'Ring of Warding', 'accessory', 'uncommon', 25000, 'A silver ring set with a moonstone.',
    effect => 'Spend a charge when you are hit to gain a 20% bonus on the Dodge roll. Regains all charges at dawn.',
    magic => TRUE, attune => TRUE, charges => 3);
SELECT pg_temp.add_item('Core', 'Wand of Sparks', 'magic_item', 'uncommon', 30000, 'A wand of blackened copper.',
    effect => 'Spend a charge to cast Ember Bolt at level 1 without spending MP. Regains 1d6 charges at dawn.',
    magic => TRUE, attune => TRUE, charges => 7);
SELECT pg_temp.add_item('Core', 'Hemp Rope', 'miscellaneous', 'common', 100, '50 feet of hemp rope.');
SELECT pg_temp.add_item('Core', 'Torch', 'miscellaneous', 'common', 1, 'Burns for an hour.', stack => 5);
SELECT pg_temp.add_item('Calthora', 'Fenlight Lantern', 'miscellaneous', 'uncommon', 4000,
    'A lantern that burns swamp gas and never goes out in the rain.');
SELECT pg_temp.add_item('Sunken Archive', 'Pearl of the Deep', 'gem', 'very_rare', 200000, 'A black pearl as big as an eye.',
    magic => TRUE, details => '{"magic_item_effect": "The item''s wielder can breathe underwater."}');
SELECT pg_temp.add_item('Sunken Archive', 'Coral Blade', 'weapon', 'rare', 40000, 'A sword grown from living coral.',
    magic => TRUE, effect => 'Creatures hit by it take 1d4 Poison damage at the start of the next round.');
SELECT pg_temp.weapon('Coral Blade', 'Martial', '1d8', 'Piercing', 'PD', properties => '{Finesse}');

-- ============================================================================================================
-- Races and jobs
-- ============================================================================================================

SELECT pg_temp.add_race('Core', 'Emberkin', 'M', NULL, 30, 'Common and Ignan',
    'Folk of the forge-mountains with ember-bright eyes and warm skin.', '{Ember Blood,Kindle Spark}');
SELECT pg_temp.add_race('Core', 'Stoneborn', 'M', 'L', 25, 'Common and Terran',
    'Broad, slow, and patient people carved (they say) from the roots of mountains.', '{Stone Skin,Tremor Sense}');
SELECT pg_temp.add_race('Core', 'Tidewalker', 'M', NULL, 30, 'Common and Aquan',
    'Sea-folk with webbed hands who come ashore to trade.', '{Gill Breathing,Undertow Grip}');
SELECT pg_temp.add_race('Calthora', 'Mistling', 'T', 'S', 35, 'Common and Sylvan',
    'Small, quick fey-folk of the Calthoran fens, often mistaken for will-o''-wisps.', '{Fade Step,Mist Veil}');
SELECT pg_temp.add_race('Calthora', 'Thornfolk', 'S', 'M', 30, 'Common and Sylvan',
    'Plant-people of the deep woods, slow to anger and slower to forgive.', '{Bark Hide,Thorn Lash}');

SELECT pg_temp.add_job('Core', 'Vanguard', 'Front-line fighters who hold the line and protect their allies.',
    '{Shield Wall,Rallying Cry,Hold the Line,Brace}', 'Martial', '{Defender}');
SELECT pg_temp.add_job('Core', 'Arcanist', 'Scholars of raw magic who bend mana to their will.',
    '{Arcane Recovery,Spell Echo,Mana Shield}', 'Caster');
SELECT pg_temp.add_job('Core', 'Wayfinder', 'Scouts and hunters who know every trail.',
    '{Trailblazer,Hunter''s Mark,Keen Eye}', 'Scout', '{Ranged,Nature}');
SELECT pg_temp.add_job('Core', 'Hearthsinger', 'Bards whose songs heal friends and steady hearts.',
    '{Soothing Verse,Battle Hymn,Silver Tongue}', 'Support', '{Social,Half-Caster}');
SELECT pg_temp.add_job('Calthora', 'Gravewarden', 'Keepers of the Calthoran barrow-fields who command the restless dead.',
    '{Bone Servant,Death Ward,Whisper of the Grave}', 'Occult', '{Companion}');

-- ============================================================================================================
-- Creatures (Calthora: Core has no creature types)
-- ============================================================================================================

SELECT pg_temp.add_creature('Calthora', 'Goblin Scrapper', 'Humanoid', 1, 'S', 12,
    'A wiry goblin in mismatched armor, armed with whatever it could steal.', languages => 'Goblin',
    lore => 'Goblin scrappers raid caravans in small packs and flee when outnumbered.', wp => 4, ep => 10, prio => 2,
    pd => 2, skills => '[{"skill": "Simple Weapons", "rating": 55}, {"skill": "Stealth", "rating": 60}, {"skill": "Dodge", "rating": 50}]');
SELECT pg_temp.attack('Goblin Scrapper', 'Rusty Dagger', 'Simple Weapons', '1d4', 'Piercing', properties => '{Light}');
SELECT pg_temp.attack('Goblin Scrapper', 'Sling', 'Simple Weapons', '1d4', 'Bludgeoning', range_ft => 30, properties => '{Ammunition}');
SELECT pg_temp.ability('Goblin Scrapper', 'triggered', 'Cowardly Retreat',
    'When an ally drops to 0 HP within sight, the goblin can move half its movement away without triggering reaction attacks.');

SELECT pg_temp.add_creature('Calthora', 'Dire Wolf', 'Beast', 2, 'L', 30,
    'A wolf the size of a pony, with a coat of grey bristles.', wp => 10, ep => 30, prio => 3, movement => 50, pd => 4,
    skills => '[{"skill": "Brawl", "rating": 70}, {"skill": "Perception", "rating": 75}, {"skill": "Dodge", "rating": 55}]');
SELECT pg_temp.attack('Dire Wolf', 'Bite', 'Brawl', '2d6', 'Piercing');
SELECT pg_temp.ability('Dire Wolf', 'passive', 'Pack Tactics', 'Has a 20% bonus on attacks against a creature that one of its allies is within 5 ft of.');
SELECT pg_temp.ability('Dire Wolf', 'triggered', 'Takedown', 'On a straight success with Bite, the target is knocked Prone.');

SELECT pg_temp.add_creature('Calthora', 'Thornback Toad', 'Amphibian', 1, 'S', 8,
    'A fat toad with a ridge of poisonous spines.', prio => 1, movement => 20,
    skills => '[{"skill": "Brawl", "rating": 45}]');
SELECT pg_temp.attack('Thornback Toad', 'Spine Flick', 'Brawl', '1d4', 'Poison', NULL, 15);
SELECT pg_temp.augment('Thornback Toad', 'resistant', 'Poison');

SELECT pg_temp.add_creature('Calthora', 'Lantern Moth', 'Insect', 1, 'T', 4,
    'A moth with glowing wings that lures travellers off the path.', prio => 4, movement => 40,
    skills => '[{"skill": "Dodge", "rating": 80}]');
SELECT pg_temp.ability('Lantern Moth', 'passive', 'Glow', 'Sheds dim light in a 10 ft radius.');
SELECT pg_temp.ability('Lantern Moth', 'declared', 'Hypnotic Wings', 'One creature within 30 ft makes a Mind roll or is Charmed until the end of the round.', tp => 2);
SELECT pg_temp.augment('Lantern Moth', 'weak', 'Fire');

SELECT pg_temp.add_creature('Calthora', 'Restless Skeleton', 'Undead', 1, 'M', 14,
    'Old bones held together by stubbornness and dark magic.', wp => 0, prio => 1, pd => 2,
    skills => '[{"skill": "Martial Weapons", "rating": 50}]');
SELECT pg_temp.attack('Restless Skeleton', 'Notched Sword', 'Martial Weapons', '1d6', 'Slashing');
SELECT pg_temp.augment('Restless Skeleton', 'immune', 'Poison');
SELECT pg_temp.augment('Restless Skeleton', 'immune', 'Exhaustion');
SELECT pg_temp.augment('Restless Skeleton', 'weak', 'Bludgeoning');

SELECT pg_temp.add_creature('Calthora', 'Clockwork Sentinel', 'Construct', 4, 'L', 60,
    'A brass guardian left behind by a vanished guild of artificers.', lore => 'Sentinels follow orders given centuries ago.',
    wp => 0, ep => 40, prio => 1, movement => 25, pd => 6,
    skills => '[{"skill": "Brawl", "rating": 75}, {"skill": "Resilience", "rating": 90}, {"skill": "Perception", "rating": 60}]');
SELECT pg_temp.attack('Clockwork Sentinel', 'Piston Fist', 'Brawl', '2d8', 'Bludgeoning', properties => '{Crusher}');
SELECT pg_temp.ability('Clockwork Sentinel', 'passive', 'Unfeeling', 'Cannot be Charmed, Frightened, or Infatuated.');
SELECT pg_temp.ability('Clockwork Sentinel', 'declared', 'Overclock', 'Gains the Rush condition until the end of the round, then takes 1d6 Force damage.', uses => 2, ep => 10);
SELECT pg_temp.augment('Clockwork Sentinel', 'immune', 'Poison');
SELECT pg_temp.augment('Clockwork Sentinel', 'immune', 'Charmed');
SELECT pg_temp.augment('Clockwork Sentinel', 'resistant', 'Piercing');
SELECT pg_temp.augment('Clockwork Sentinel', 'weak', 'Lightning');

SELECT pg_temp.add_creature('Calthora', 'Fen Hag', 'Fiend', 5, 'M', 55,
    'A crooked woman with moss for hair who bargains for names.', languages => 'Common, Sylvan, Abyssal',
    lore => 'Fen hags trade favours for memories. Those who deal with one forget something they loved.',
    wp => 20, mp => 60, prio => 2, md => 6,
    skills => '[{"skill": "Sabotage Magic", "rating": 85}, {"skill": "Convince", "rating": 80}, {"skill": "Insight", "rating": 75}]');
SELECT pg_temp.attack('Fen Hag', 'Claws', 'Brawl', '1d8', 'Slashing');
SELECT pg_temp.ability('Fen Hag', 'declared', 'Hex', 'Casts Hex of Frailty.', power => 'Hex of Frailty', lvl => 3, mp => 8, tp => 2);
SELECT pg_temp.ability('Fen Hag', 'declared', 'Grasping Mire', 'Casts Binding Roots.', power => 'Binding Roots', lvl => 2, mp => 6, tp => 2);
SELECT pg_temp.ability('Fen Hag', 'passive', 'Fen Stalker', 'Moves through swamps at full speed.', trait => 'Fen Stalker');
SELECT pg_temp.augment('Fen Hag', 'resistant', 'Dark');
SELECT pg_temp.augment('Fen Hag', 'weak', 'Light');

SELECT pg_temp.add_creature('Calthora', 'Ashen Wraith', 'Undead', 6, 'M', 70,
    'A shadow wrapped in drifting ash, with eyes like dying embers.', wp => 0, mp => 40, prio => 3, movement => 40, md => 8,
    skills => '[{"skill": "Destruction Magic", "rating": 80}, {"skill": "Dodge", "rating": 70}, {"skill": "Stealth", "rating": 85}]');
SELECT pg_temp.attack('Ashen Wraith', 'Withering Touch', 'Destruction Magic', '3d6', 'Dark', 'MD');
SELECT pg_temp.ability('Ashen Wraith', 'passive', 'Incorporeal', 'Can move through creatures and objects. Takes half damage from non-magic weapons.');
SELECT pg_temp.ability('Ashen Wraith', 'declared', 'Ember Bolt', 'Casts Ember Bolt.', power => 'Ember Bolt', lvl => 4, mp => 4, tp => 2);
SELECT pg_temp.augment('Ashen Wraith', 'immune', 'Poison');
SELECT pg_temp.augment('Ashen Wraith', 'immune', 'Exhaustion');
SELECT pg_temp.augment('Ashen Wraith', 'resistant', 'Fire');
SELECT pg_temp.augment('Ashen Wraith', 'weak', 'Light');

SELECT pg_temp.add_creature('Calthora', 'Young Ember Drake', 'Dragon', 8, 'L', 120,
    'A young dragon with scales like cooling lava.', max_size => 'H', languages => 'Draconic',
    lore => 'Ember drakes nest in volcanic vents and hoard warm things: coal, copper, and occasionally adventurers.',
    wp => 40, mp => 50, ep => 80, prio => 3, movement => 40, pd => 8, md => 6,
    skills => '[{"skill": "Brawl", "rating": 90}, {"skill": "Destruction Magic", "rating": 80}, {"skill": "Perception", "rating": 70}, {"skill": "Resilience", "rating": 85}]');
SELECT pg_temp.attack('Young Ember Drake', 'Bite', 'Brawl', '2d10', 'Piercing', properties => '{Reach}');
SELECT pg_temp.attack('Young Ember Drake', 'Tail Sweep', 'Brawl', '2d6', 'Bludgeoning', properties => '{Reach,Crusher}');
SELECT pg_temp.ability('Young Ember Drake', 'declared', 'Fire Breath', 'Every creature in a 30 ft cone takes 6d6 Fire damage (Dodge for half).', uses => 2, ep => 20, tp => 3);
SELECT pg_temp.ability('Young Ember Drake', 'passive', 'Ember Blood', 'As the racial trait.', trait => 'Ember Blood');
SELECT pg_temp.augment('Young Ember Drake', 'immune', 'Fire');
SELECT pg_temp.augment('Young Ember Drake', 'weak', 'Cold');

SELECT pg_temp.add_creature('Sunken Archive', 'Archive Eel', 'Aques', 3, 'L', 40,
    'A blind eel that guards the drowned shelves.', movement => 0, prio => 2, pd => 3,
    skills => '[{"skill": "Brawl", "rating": 70}]');
SELECT pg_temp.attack('Archive Eel', 'Shock Bite', 'Brawl', '2d6', 'Lightning');

-- ============================================================================================================
-- Generated filler, so the compendium lists are long enough to scroll, page, and filter
-- ============================================================================================================

INSERT INTO traits (source_id, trait_name, lvl, purchase_cost, lvl_up_cost, trait_desc, trait_uses, mp_cost, ep_cost,
                    tp_cost, trait_effect)
SELECT CASE WHEN n % 3 = 0 THEN pg_temp.src('Calthora') ELSE pg_temp.src('Core') END,
       a || ' ' || b, 1, 10 + (n % 4) * 5, 5 + (n % 3) * 5,
       'Generated test trait #' || n || '.', n % 3, (n % 4) * 3, (n % 5) * 2, n % 3,
       'Gain a ' || (5 + (n % 4) * 5) || '% bonus on ' || s || ' rolls while you are ' || c || '.'
FROM (SELECT a, b, CAST(row_number() OVER (ORDER BY i, j) AS INT) AS n,
             (ARRAY['Dodge', 'Perception', 'Stealth', 'Athletics', 'Mind', 'Insight'])[1 + (i + j) % 6] AS s,
             (ARRAY['hidden', 'wounded', 'outnumbered', 'mounted', 'in darkness'])[1 + (i * j) % 5] AS c
      FROM unnest(ARRAY['Gilded', 'Hollow', 'Crimson', 'Silent', 'Wild', 'Frozen', 'Storm', 'Ancient']) WITH ORDINALITY x(a, i0) CROSS JOIN LATERAL (SELECT CAST(i0 AS INT) AS i) ii
      CROSS JOIN unnest(ARRAY['Focus', 'Instinct', 'Stance', 'Resolve', 'Edge', 'Ward', 'Pulse', 'Oath']) WITH ORDINALITY y(b, j0) CROSS JOIN LATERAL (SELECT CAST(j0 AS INT) AS j) jj) g;
INSERT INTO trait_categories (trait_id, category)
SELECT t.id, (enum_range(NULL::trait_category))[1 + abs(hashtext(t.trait_name)) % cardinality(enum_range(NULL::trait_category))]
FROM traits t WHERE t.trait_desc LIKE 'Generated test trait%';

INSERT INTO powers (source_id, name, lvl, type, tp_cost, mp_cost, verbal, sight, somatic, is_distinct, concentration,
                    range, area, duration, effect)
SELECT CASE WHEN n % 3 = 0 THEN pg_temp.src('Calthora') ELSE pg_temp.src('Core') END,
       a || ' ' || b, 1 + n % 6, (enum_range(NULL::power_type))[1 + n % 4], 1 + n % 3, 2 + (n % 6) * 3,
       n % 2 = 0, TRUE, n % 3 <> 0, n % 7 = 0, n % 4 = 0,
       (ARRAY['Self', 'Touch', '30', '60', '120'])[1 + n % 5], (ARRAY['0', '10 ft sphere', '30 ft cone'])[1 + n % 3],
       (ARRAY['Instantaneous', '1 round', '1 minute', '1 hour'])[1 + n % 4],
       'Generated test power #' || n || ': deals ' || (1 + n % 3) || 'd' || (ARRAY[4, 6, 8, 10])[1 + n % 4]
           || ' + MD ' || d || ' damage to one target.'
FROM (SELECT a, b, CAST(row_number() OVER (ORDER BY i, j) AS INT) AS n,
             (ARRAY['Fire', 'Cold', 'Lightning', 'Force', 'Light', 'Dark', 'Acid', 'Psychic'])[1 + (i + j) % 8] AS d
      FROM unnest(ARRAY['Arc', 'Veil', 'Shard', 'Pulse', 'Wave', 'Brand']) WITH ORDINALITY x(a, i0) CROSS JOIN LATERAL (SELECT CAST(i0 AS INT) AS i) ii
      CROSS JOIN unnest(ARRAY['of Embers', 'of Frost', 'of Thunder', 'of Echoes', 'of Dawn', 'of Dusk', 'of Thorns', 'of Ash']) WITH ORDINALITY y(b, j0) CROSS JOIN LATERAL (SELECT CAST(j0 AS INT) AS j) jj) g;
INSERT INTO power_categories (power_id, category)
SELECT p.id, (enum_range(NULL::power_category))[1 + abs(hashtext(p.name)) % cardinality(enum_range(NULL::power_category))]
FROM powers p WHERE p.effect LIKE 'Generated test power%';

INSERT INTO items (source_id, name, item_type, is_magic, rarity, description, effect, cost_bronze, stack_limit)
SELECT CASE WHEN n % 3 = 0 THEN pg_temp.src('Calthora') ELSE pg_temp.src('Core') END,
       a || ' ' || b, k::item_type, n % 4 = 0, (enum_range(NULL::item_rarity))[1 + n % 4],
       'Generated test item #' || n || '.', CASE WHEN n % 4 = 0 THEN 'Glows faintly when danger is near.' END,
       (1 + n % 9) * 250, CASE WHEN k IN ('potion', 'alchemy_ingredient', 'cooking_ingredient') THEN 5 ELSE 1 END
FROM (SELECT a, b, k, CAST(row_number() OVER (ORDER BY i, j) AS INT) AS n
      FROM unnest(ARRAY['Weathered', 'Polished', 'Cracked', 'Gleaming', 'Rune-etched', 'Smoky', 'Bone', 'Copper']) WITH ORDINALITY x(a, i0) CROSS JOIN LATERAL (SELECT CAST(i0 AS INT) AS i) ii
      CROSS JOIN unnest(ARRAY['Amulet', 'Flask', 'Compass', 'Herb Bundle', 'Spice Pouch', 'Idol', 'Map', 'Charm']) WITH ORDINALITY y(b, j0) CROSS JOIN LATERAL (SELECT CAST(j0 AS INT) AS j) jj
      CROSS JOIN LATERAL (SELECT CASE b WHEN 'Amulet' THEN 'accessory' WHEN 'Charm' THEN 'accessory'
                                        WHEN 'Flask' THEN 'potion' WHEN 'Herb Bundle' THEN 'alchemy_ingredient'
                                        WHEN 'Spice Pouch' THEN 'cooking_ingredient' WHEN 'Idol' THEN 'magic_item'
                                        ELSE 'miscellaneous' END AS k) kk) g;

INSERT INTO creatures (source_id, name, creature_type_id, threat_lvl, min_size, description, hp, wp, mp, ep, prio,
                       movement, pd, md, skills)
SELECT pg_temp.src('Calthora'), a || ' ' || b, t.id, threat, (ARRAY['S', 'M', 'M', 'L', 'H'])[1 + n % 5]::size,
       'Generated test creature #' || n || '.', threat * 12 + n % 10, threat * 3, (n % 3) * 10, threat * 5,
       1 + n % 4, 20 + (n % 5) * 5, threat, n % 4,
       jsonb_build_array(jsonb_build_object('skill', 'Brawl', 'rating', 40 + threat * 6),
                         jsonb_build_object('skill', 'Dodge', 'rating', 35 + (n % 6) * 5))
FROM (SELECT a, b, CAST(row_number() OVER (ORDER BY i, j) AS INT) AS n, 1 + (i * 3 + j) % 10 AS threat, tn
      FROM unnest(ARRAY['Marsh', 'Cinder', 'Gloom', 'Briar', 'Frost', 'Hollow']) WITH ORDINALITY x(a, i0) CROSS JOIN LATERAL (SELECT CAST(i0 AS INT) AS i) ii
      CROSS JOIN unnest(ARRAY['Stalker', 'Crawler', 'Howler', 'Shambler', 'Lurker', 'Wisp', 'Brute']) WITH ORDINALITY y(b, j0) CROSS JOIN LATERAL (SELECT CAST(j0 AS INT) AS j) jj
      CROSS JOIN LATERAL (SELECT (ARRAY['beast', 'monstrosity', 'undead', 'insect', 'sprina', 'fiend', 'reptile'])[j] AS tn) tt) g
JOIN creature_types t ON t.source_id = pg_temp.src('Calthora') AND t.name_key = g.tn;
INSERT INTO creature_attacks (creature_id, name, skill, damage_dice, damage_bonus, damage_type_id, sort_order)
SELECT c.id, 'Claw', 'Brawl', '1d' || (4 + (c.threat_lvl % 4) * 2), 'PD', pg_temp.lookup('damage_types', 'Slashing'), 0
FROM creatures c WHERE c.description LIKE 'Generated test creature%';

-- ============================================================================================================
-- Rules
-- ============================================================================================================

DO $$
DECLARE ch UUID; h1 UUID; h2 UUID;
BEGIN
    ch := pg_temp.add_chapter('Journey 100', 'Getting Started', 1, 'What the game is and how to roll.');
    h1 := pg_temp.add_section(ch, NULL, 'Getting Started', 1,
        E'Journey is a game of heroes, hard choices, and **percentile dice**. One player is the *storyteller*; everyone else plays a character.\n\nThis chapter covers what you need to play and how skill rolls work.');
    PERFORM pg_temp.add_section(ch, h1, 'What You Need', 2,
        E'- A set of dice: d4, d6, d8, d10, d12, and two d10s for percentile rolls\n- A character sheet (the app keeps one for you)\n- Friends, snacks, and a storyteller');
    h2 := pg_temp.add_section(ch, h1, 'Rolling Skills', 2,
        E'Roll 1d100 and compare it to your skill rating. Rolling **at or under** the rating succeeds; how far under decides the degree of success.\n\n| Roll | Result |\n| --- | --- |\n| 1-5 | Critical success |\n| At or under a quarter of the rating | Superior success |\n| At or under half of the rating | Major success |\n| At or under the rating | Success |\n| Over the rating | Failure |\n| 96-100 | Fumble |');
    PERFORM pg_temp.add_section(ch, h2, 'Failures and Growth', 3,
        E'Each failure marks the skill. On a rest, three marks are erased to raise the skill by 1d6. You learn from your mistakes.\n\n> A fumble counts as two failures.');
    PERFORM pg_temp.add_section(ch, h1, 'Your First Character', 2,
        E'Pick a race, a job, and one of the three character sheets. A new player might like a sturdy {{race:Stoneborn}} {{job:Vanguard}}, or a quick {{race:Emberkin}} with a bow.\n\n{{race:Emberkin}}\n\n{{job:Wayfinder}}');

    ch := pg_temp.add_chapter('Journey 100', 'Combat Basics', 2, 'Turns, attacks, and damage.');
    h1 := pg_temp.add_section(ch, NULL, 'Combat Basics', 1,
        E'Combat happens in rounds. In each round every creature acts once, in order of **Priority**.');
    PERFORM pg_temp.add_section(ch, h1, 'Turn Order', 2,
        E'Highest Priority goes first. Ties go to the higher Speed. The {{trait:Quick Reflexes}} trait adds one Priority.');
    h2 := pg_temp.add_section(ch, h1, 'Attacks', 2,
        E'Roll the weapon''s skill. On a success, roll its damage dice and add your Physical Damage (PD) or Magic Damage (MD).\n\n{{item:Iron Long Sword}}\n\nSpellcasters attack with powers such as {{power:Ember Bolt}} instead.');
    PERFORM pg_temp.add_section(ch, h2, 'Damage Types', 3,
        E'Every attack has a damage type. On a straight success, its effect applies too: Fire halves the target''s next damage, Cold halves its movement, and so on.');
    PERFORM pg_temp.add_section(ch, h1, 'Example Encounter', 2,
        E'Three {{creature:Goblin Scrapper}} goblins and a {{creature:Dire Wolf}} make a good first fight for four new characters.\n\n{{creature:Goblin Scrapper}}\n\n{{creature:Dire Wolf}}');

    ch := pg_temp.add_chapter('Journey 100', 'Magic', 3, 'Mana, powers, and casting.');
    h1 := pg_temp.add_section(ch, NULL, 'Magic', 1,
        E'Powers cost MP (and sometimes TP, EP, or HP). Your Magic attribute sets your maximum MP.');
    PERFORM pg_temp.add_section(ch, h1, 'Casting Powers', 2,
        E'Roll the power''s magic skill: Destruction, Support, or Sabotage. Utility powers need no roll.\n\n{{power:Mending Light}}\n\n{{power:Binding Roots}}');
    PERFORM pg_temp.add_section(ch, h1, 'Concentration', 2,
        E'You can concentrate on one power at a time. Taking damage forces a Self roll to keep it going: {{power:Haste}} ends if you fail.');

    ch := pg_temp.add_chapter('Calthora Setting Book', 'The World of Calthora', 1, 'An introduction to the setting.');
    h1 := pg_temp.add_section(ch, NULL, 'The World of Calthora', 1,
        E'Calthora is a land of drowned kingdoms, barrow-fields, and fens where the mist remembers.');
    PERFORM pg_temp.add_section(ch, h1, 'The Fen Kingdoms', 2,
        E'Five small kingdoms share the great fen, linked by causeways older than any of them. Travellers carry a {{item:Fenlight Lantern}} and never leave the path.');
    PERFORM pg_temp.add_section(ch, h1, 'Peoples of Calthora', 2,
        E'{{race:Mistling}}\n\n{{race:Thornfolk}}\n\nThe barrow-fields are watched by {{job:Gravewarden}} orders.');
    PERFORM pg_temp.add_section(ch, h1, 'Dangers of the Fen', 2,
        E'Never bargain with a {{creature:Fen Hag}}. Never follow a {{creature:Lantern Moth}}.\n\n{{creature:Fen Hag}}');

    ch := pg_temp.add_chapter('Sunken Archive', 'The Drowned Library', 1, 'Only owners of the book can read this.');
    h1 := pg_temp.add_section(ch, NULL, 'The Drowned Library', 1,
        E'Beneath the fen lies a library that sank in a single night. Its eels still guard the shelves.\n\n{{creature:Archive Eel}}\n\n{{item:Pearl of the Deep}}');
END $$;

-- A long chapter (generated text), so the rules reader has many pages: main headings with sub-headings, one very long
-- section that runs over several pages, a table, and a run of compendium cards.
DO $$
DECLARE ch UUID; h1 UUID; h2 UUID; i INT;
    filler CONSTANT TEXT := 'The storyteller describes the situation, the players say what their characters do, and the dice '
        'decide what happens when the outcome is uncertain. Keep the game moving: when a rule is unclear, make a ruling '
        'at the table and look it up after the session.';
BEGIN
    ch := pg_temp.add_chapter('Journey 100', 'Conditions and Hazards', 4, 'A long reference chapter: conditions, travel, and dangers.');
    h1 := pg_temp.add_section(ch, NULL, 'Conditions and Hazards', 1,
        E'This chapter collects the conditions a creature can suffer and the hazards of the road. It is long on purpose: read it a page at a time.');
    FOR i IN 1..8 LOOP
        h2 := pg_temp.add_section(ch, h1, (ARRAY['Blinded', 'Silenced', 'Dazed', 'Poisoned', 'Burning', 'Frozen', 'Exhausted', 'Frightened'])[i], 2,
            format(E'A creature that is %s suffers the effects below until the condition ends.\n\n%s\n\n%s\n\n- It rolls at a penalty of %s on affected skills.\n- The condition ends after %s rounds, or when healed.',
                   lower((ARRAY['Blinded', 'Silenced', 'Dazed', 'Poisoned', 'Burning', 'Frozen', 'Exhausted', 'Frightened'])[i]),
                   filler, filler, i * 5, i + 1));
        PERFORM pg_temp.add_section(ch, h2, format('Ending %s early', (ARRAY['Blinded', 'Silenced', 'Dazed', 'Poisoned', 'Burning', 'Frozen', 'Exhausted', 'Frightened'])[i]), 3,
            filler || E'\n\n' || filler);
    END LOOP;
    PERFORM pg_temp.add_section(ch, h1, 'Travel', 2,
        (SELECT string_agg(format('**Day %s.** %s', d, filler), E'\n\n' ORDER BY d) FROM generate_series(1, 24) d));
    PERFORM pg_temp.add_section(ch, h1, 'Hazard Table', 2,
        E'Roll 1d6 when the party camps in the wild.\n\n| Roll | Hazard |\n| --- | --- |\n| 1 | A storm: no rest tonight |\n| 2 | Wolves circle the camp |\n| 3 | A sickly well: Poisoned on a failed Body roll |\n| 4 | Quiet night |\n| 5 | A lost traveller asks to share the fire |\n| 6 | Tracks of something huge |');
    PERFORM pg_temp.add_section(ch, h1, 'Things on the Road', 2,
        E'What the party might meet between towns.\n\n{{creature:Dire Wolf}}\n\n{{creature:Goblin Scrapper}}\n\n{{power:Mending Light}}\n\n{{item:Iron Long Sword}}\n\n{{trait:Quick Reflexes}}');
END $$;

-- ============================================================================================================
-- Characters (originals, outside any campaign)
-- ============================================================================================================

DO $$
DECLARE c UUID;
BEGIN
    -- rowan: Emberkin Wayfinder, Core only.
    c := pg_temp.new_character('rowan', 'Kestrel Vane', 'Balanced', 'Emberkin', 'Wayfinder', 'M',
        description => 'A lean archer with soot-dark hair and ember-bright eyes.',
        motive => 'Find the caravan that left her behind as a child.', ideals => 'Freedom. Nobody should be caged.',
        strengths => 'Patient, sharp-eyed, never lost.', flaws => 'Trusts no one with a badge.',
        history => E'Raised by trappers in the forge-mountains.\n\nLeft at sixteen to follow the old trade roads.',
        important => 'Old Hesk, the trapper who raised her.', learned_languages => 'Goblin');
    PERFORM pg_temp.award(c, 25, 'Cleared the goblin warren', 'sage', '20 days');
    PERFORM pg_temp.award(c, 15, 'Escorted the salt caravan', 'sage', '12 days');
    PERFORM pg_temp.attr(c, 'speed', 20);
    PERFORM pg_temp.attr(c, 'magic', 10);
    PERFORM pg_temp.skill(c, 'Bows', swap => 10, exp => 15);
    PERFORM pg_temp.skill(c, 'Brawl', swap => -10);
    PERFORM pg_temp.skill(c, 'Stealth', swap => 10);
    PERFORM pg_temp.skill(c, 'Survival', swap => 5);
    PERFORM pg_temp.skill(c, 'Cooking', swap => -15, failures => 2);
    PERFORM pg_temp.skill(c, 'Perception', exp => 10, failures => 1);
    PERFORM pg_temp.job_trait(c, 'Trailblazer');
    PERFORM pg_temp.job_trait(c, 'Hunter''s Mark', 2, 'Marked: the goblin chief (still alive).');
    PERFORM pg_temp.job_trait(c, 'Keen Eye');
    PERFORM pg_temp.buy_trait(c, 'Quick Reflexes');
    PERFORM pg_temp.learn(c, 'Ember Bolt');
    PERFORM pg_temp.learn(c, 'Light Mote');
    PERFORM pg_temp.money(c, 0, 12, 40, 15);
    PERFORM pg_temp.slots(c, 'Common Bag', 4);
    PERFORM pg_temp.give(c, 'Leather Armor', 'armor');
    PERFORM pg_temp.give(c, 'Oak Longbow', 'both_hands', custom_name => 'Hesk''s Bow', notes => 'A gift from Old Hesk.');
    PERFORM pg_temp.give(c, 'Common Bag', 'bag');
    PERFORM pg_temp.give(c, 'Standard Arrows', 'slot', 'Common Bag 1', 26);
    PERFORM pg_temp.give(c, 'Minor Healing Potion', 'slot', 'Common Bag 2', 2);
    PERFORM pg_temp.give(c, 'Iron Dagger', 'slot', 'Common Bag 3');
    PERFORM pg_temp.give(c, 'Hemp Rope', 'slot', 'Common Bag 4');
    PERFORM pg_temp.give(c, 'Glowcap Mushroom', 'components', qty => 3);
    PERFORM pg_temp.give(c, NULL, 'quest', custom_name => 'Sealed letter for the Magistrate',
                         notes => 'Do not open. (She opened it.)');
    PERFORM pg_temp.companion(c, 'Ash', 'PET', 'Dire Wolf', hp_lost => 6, notes => 'A dire wolf pup. Still growing.');
    PERFORM pg_temp.companion(c, 'Old Bess', 'MOUNT', hp => 20, ep => 30, movement => 50, pd => 2,
                              notes => 'A stubborn mule. Hand-entered, not from a creature.');
    PERFORM pg_temp.note(c, 'Goals', E'## Now\n- Deliver the letter\n- Find out who hired the {{creature:Goblin Scrapper}} gang\n\n## Someday\n1. Find the caravan\n2. Buy a better bow', pinned => TRUE, ago => '2 hours');
    PERFORM pg_temp.note(c, 'Session log', E'**Session 3**: the goblins had a map of the salt road. Someone is *paying* them.\n\n**Session 2**: escorted the caravan, ~~lost~~ found Ash.', ago => '3 days');
    PERFORM pg_temp.note(c, 'Shopping list', 'Arrows, rope, a {{item:Field Med Kit}}.', ago => '6 days');
    PERFORM pg_temp.finish(c);
    UPDATE characters SET current_hp = current_hp - 8, current_mp = current_mp - 4 WHERE id = c;

    -- rowan: a Calthora character with summons.
    c := pg_temp.new_character('rowan', 'Wren Mistvale', 'Magic', 'Mistling', 'Gravewarden', 'T', '{Calthora}',
        description => 'A tiny, solemn Mistling in a cloak of grave-moss.',
        motive => 'Lay the restless dead of the barrow-fields to rest.', flaws => 'Talks to skeletons more than people.');
    PERFORM pg_temp.attr(c, 'magic', 20);
    PERFORM pg_temp.skill(c, 'Sabotage Magic', swap => 20, exp => 20);
    PERFORM pg_temp.skill(c, 'Brawl', swap => -20);
    PERFORM pg_temp.skill(c, 'Runes', swap => 10);
    PERFORM pg_temp.skill(c, 'Athletics', swap => -10);
    PERFORM pg_temp.job_trait(c, 'Bone Servant');
    PERFORM pg_temp.job_trait(c, 'Death Ward');
    PERFORM pg_temp.buy_trait(c, 'Fen Stalker');
    PERFORM pg_temp.learn(c, 'Raise Bones', notes => 'Rattle and Clatter, see Allies.');
    PERFORM pg_temp.learn(c, 'Mind Fog');
    PERFORM pg_temp.learn(c, 'Tidecall', 2);
    PERFORM pg_temp.money(c, 0, 3, 2, 80);
    PERFORM pg_temp.slots(c, 'Bag of Holding', 3);
    PERFORM pg_temp.give(c, 'Wand of Sparks', 'right_hand', attuned => TRUE, charges => 5);
    PERFORM pg_temp.give(c, 'Bag of Holding', 'bag');
    PERFORM pg_temp.give(c, 'Fenlight Lantern', 'left_hand');
    PERFORM pg_temp.give(c, 'Mana Tonic', 'slot', 'Bag of Holding 1', 3);
    PERFORM pg_temp.give(c, 'Torch', 'slot', 'Bag of Holding 2', 4);
    PERFORM pg_temp.companion(c, 'Rattle', 'SUMMON', 'Restless Skeleton', hp_lost => 9);
    PERFORM pg_temp.companion(c, 'Clatter', 'SUMMON', 'Restless Skeleton', active => FALSE, notes => 'Crumbled. Back after a long rest.');
    PERFORM pg_temp.note(c, 'Barrow names', 'Hollin, Marsk, the Weeping Knight.', ago => '9 days');
    PERFORM pg_temp.finish(c);

    -- mira: Thornfolk Hearthsinger, Calthora.
    c := pg_temp.new_character('mira', 'Isolde Fenmarrow', 'Magic', 'Thornfolk', 'Hearthsinger', 'S', '{Calthora}',
        description => 'A Thornfolk singer with flowers growing in her bark-hair.',
        motive => 'Collect a song from every village in Calthora.', ideals => 'Every story deserves an ending.',
        strengths => 'Kind, brave, unshakeable.', flaws => 'Cannot resist an audience.');
    PERFORM pg_temp.award(c, 10, 'Calmed the riot at the fish market', 'sage', '15 days');
    PERFORM pg_temp.attr(c, 'magic', 15);
    PERFORM pg_temp.skill(c, 'Support Magic', swap => 15, exp => 20);
    PERFORM pg_temp.skill(c, 'Martial Weapons', swap => -15);
    PERFORM pg_temp.skill(c, 'Performance', swap => 20, exp => 10);
    PERFORM pg_temp.skill(c, 'Smithing', swap => -20);
    PERFORM pg_temp.job_trait(c, 'Soothing Verse');
    PERFORM pg_temp.job_trait(c, 'Battle Hymn');
    PERFORM pg_temp.job_trait(c, 'Silver Tongue');
    PERFORM pg_temp.learn(c, 'Mending Light', 2);
    PERFORM pg_temp.learn(c, 'Barrier of Will');
    PERFORM pg_temp.buy_trait(c, 'Stable Body', uses_spent => 0);
    PERFORM pg_temp.money(c, 1, 4, 0, 0);
    PERFORM pg_temp.slots(c, 'Common Bag', 4);
    INSERT INTO character_attunement_slots (character_id, label, group_name, sort_order) VALUES (c, 'Stable Body 1', 'Stable Body', 1);
    PERFORM pg_temp.give(c, 'Ash Staff', 'both_hands');
    PERFORM pg_temp.give(c, 'Common Bag', 'bag');
    PERFORM pg_temp.give(c, 'Ring of Warding', 'slot', 'Common Bag 1', attuned => TRUE, charges => 2);
    PERFORM pg_temp.give(c, 'Mana Tonic', 'slot', 'Common Bag 2', 2);
    PERFORM pg_temp.give(c, 'Primer of Alchemy', 'slot', 'Common Bag 3', notes => 'One session read.');
    PERFORM pg_temp.note(c, 'Songs collected', E'1. *The Drowned Bell* (Marrowfen)\n2. *Ash on the Wind* (Cinderfall)\n3. ???', pinned => TRUE, ago => '1 day');
    PERFORM pg_temp.finish(c);

    -- tobin: Stoneborn Vanguard, Core.
    c := pg_temp.new_character('tobin', 'Grum Stonefist', 'Physical', 'Stoneborn', 'Vanguard', 'L',
        description => 'A huge, quiet Stoneborn with moss in his beard.', motive => 'Pay off the debt of his clan.',
        flaws => 'Very, very slow to make decisions.');
    PERFORM pg_temp.award(c, 10, 'Held the bridge', 'sage', '15 days');
    PERFORM pg_temp.attr(c, 'body', 20);
    PERFORM pg_temp.attr(c, 'strength', 15);
    PERFORM pg_temp.skill(c, 'Martial Weapons', swap => 20, exp => 15);
    PERFORM pg_temp.skill(c, 'Destruction Magic', swap => -20);
    PERFORM pg_temp.skill(c, 'Athletics', swap => 10);
    PERFORM pg_temp.skill(c, 'Runes', swap => -10);
    PERFORM pg_temp.job_trait(c, 'Shield Wall');
    PERFORM pg_temp.job_trait(c, 'Rallying Cry');
    PERFORM pg_temp.job_trait(c, 'Hold the Line');
    PERFORM pg_temp.buy_trait(c, 'Second Wind', uses_spent => 1);
    PERFORM pg_temp.buy_trait(c, 'Pack Mule');
    PERFORM pg_temp.money(c, 0, 0, 55, 120);
    PERFORM pg_temp.slots(c, 'Common Bag', 4);
    PERFORM pg_temp.slots(c, 'Pack Mule', 2);
    PERFORM pg_temp.give(c, 'Chain Shirt', 'armor');
    PERFORM pg_temp.give(c, 'Iron Warhammer', 'right_hand');
    PERFORM pg_temp.give(c, 'Wooden Buckler', 'left_hand');
    PERFORM pg_temp.give(c, 'Common Bag', 'bag');
    PERFORM pg_temp.give(c, 'Trail Rations', 'slot', 'Common Bag 1', 8);
    PERFORM pg_temp.give(c, 'Field Med Kit', 'slot', 'Common Bag 2', charges => 3);
    PERFORM pg_temp.give(c, 'Emberbrand', 'slot', 'Pack Mule 1', attuned => TRUE, notes => 'Found in the goblin warren.');
    PERFORM pg_temp.give(c, 'Smithing Hammer', 'slot', 'Pack Mule 2');
    PERFORM pg_temp.finish(c);

    -- tobin: an unfinished draft (no race or job yet).
    PERFORM pg_temp.new_character('tobin', 'Unfinished Hero', 'Balanced', description => 'A draft, still being made.');
END $$;

-- ============================================================================================================
-- Campaign: The Ashen Road (sage; quill co-storyteller; rowan, mira, tobin players)
-- ============================================================================================================

DO $$
DECLARE
    camp UUID;
    f_sessions UUID; f_arc UUID; f_npcs UUID; f_places UUID;
    c UUID;
    ch UUID; h1 UUID;
BEGIN
    camp := pg_temp.add_campaign('sage', 'The Ashen Road',
        'A caravan crosses the ash wastes to Cinderfall. Something in the ash is following it.');
    PERFORM pg_temp.member(camp, 'quill', 'editor');
    PERFORM pg_temp.member(camp, 'rowan', 'viewer');
    PERFORM pg_temp.member(camp, 'mira', 'viewer');
    PERFORM pg_temp.member(camp, 'tobin', 'viewer');
    INSERT INTO campaign_allowed_sources (campaign_id, source_id) VALUES (camp, pg_temp.src('Calthora'));

    -- Its own content.
    PERFORM pg_temp.add_trait('The Ashen Road', 'Ashwalker''s Resolve', 15,
        'You ignore the first level of Exhaustion from travelling through the ash wastes.',
        'Campaign trait: earned by crossing the wastes.', '{environmental,passive}');
    PERFORM pg_temp.add_power('The Ashen Road', 'Cinder Veil', 2, 'Utility',
        'Ash swirls around you in a 15 ft radius: creatures inside are lightly obscured and have a 20% penalty on Perception.',
        '{magic,debuff}', mp => 6, range => 'Self', area => '15 ft radius', duration => '1 minute', concentration => TRUE);
    PERFORM pg_temp.add_item('The Ashen Road', 'Ashen Waystone', 'miscellaneous', 'rare', NULL,
        'A warm grey stone that points toward Cinderfall.', effect => 'Always warm to the touch; colder when the caravan strays.');
    PERFORM pg_temp.add_creature('The Ashen Road', 'Cinder Hound', 'Beast', 3, 'M', 28,
        'A hound made of smouldering ash, with coals for eyes.', ep => 20, prio => 3, movement => 45, pd => 3,
        skills => '[{"skill": "Brawl", "rating": 65}, {"skill": "Perception", "rating": 70}]');
    PERFORM pg_temp.attack('Cinder Hound', 'Burning Bite', 'Brawl', '1d10', 'Fire');
    PERFORM pg_temp.ability('Cinder Hound', 'triggered', 'Ash Burst', 'When it drops to 0 HP, creatures within 5 ft take 1d6 Fire damage.');
    PERFORM pg_temp.augment('Cinder Hound', 'immune', 'Fire');
    PERFORM pg_temp.augment('Cinder Hound', 'weak', 'Cold');

    -- Its own rules.
    INSERT INTO books (source_id, title, description) VALUES (camp, 'Ashen Road House Rules', 'How we play on the road.');
    ch := pg_temp.add_chapter('Ashen Road House Rules', 'House Rules', NULL, 'Rulings for this campaign.');
    h1 := pg_temp.add_section(ch, NULL, 'House Rules', 1, 'Rules that differ from the core book in this campaign.');
    PERFORM pg_temp.add_section(ch, h1, 'Resting on the Road', 2,
        E'A long rest in the ash wastes needs a sheltered camp. Without one you gain a level of Exhaustion unless you have {{trait:Ashwalker''s Resolve}}.');
    PERFORM pg_temp.add_section(ch, h1, 'New Content', 2, E'{{trait:Ashwalker''s Resolve}}\n\n{{power:Cinder Veil}}\n\n{{creature:Cinder Hound}}');

    -- Storyteller notes.
    f_sessions := pg_temp.folder(camp, NULL, 'Sessions', 'sage', 1);
    f_arc := pg_temp.folder(camp, f_sessions, 'Arc 1: The Burning Pass', 'sage', 1);
    f_npcs := pg_temp.folder(camp, NULL, 'NPCs', 'sage', 2);
    f_places := pg_temp.folder(camp, NULL, 'Locations', 'quill', 3);
    PERFORM pg_temp.campaign_note(camp, NULL, 'Campaign pitch',
        E'# The Ashen Road\n\nThe caravan **must** reach Cinderfall before the ash storms close the pass.\n\n- Tone: survival, mystery\n- Big secret: the caravan master is carrying an {{item:Ashen Waystone}} stolen from the wraiths',
        'sage', 1, '20 days');
    PERFORM pg_temp.campaign_note(camp, f_arc, 'Session 1: Into the Ash',
        E'## Recap\nThe party met at the caravan. Grum carried the wagon out of a sinkhole.\n\n## Encounter\nThree hounds at dusk:\n\n{{creature:Cinder Hound}}\n\n## Loot\n- 30 gold\n- {{item:Minor Healing Potion}} x2',
        'sage', 1, '7 days');
    PERFORM pg_temp.campaign_note(camp, f_arc, 'Session 2: The Wraith''s Toll',
        E'## Plan\nThe {{creature:Ashen Wraith}} demands a toll at the bridge. If the party refuses, it attacks with two {{creature:Cinder Hound}} hounds.\n\n{{creature:Ashen Wraith}}\n\n> If Isolde sings, the wraith listens for one round.',
        'sage', 2, '1 day', 'quill');
    PERFORM pg_temp.campaign_note(camp, f_npcs, 'Magistrate Orla Venn',
        E'Cinderfall''s magistrate. Strict, fair, secretly paying the goblins to slow the caravan (she wants the waystone).\n\n*Voice:* clipped, never uses names.',
        'sage', 1, '10 days');
    PERFORM pg_temp.campaign_note(camp, f_npcs, 'Caravan Master Dell', E'Jolly, nervous, hiding something. Knows {{power:Cinder Veil}}.', 'quill', 2, '9 days');
    PERFORM pg_temp.campaign_note(camp, f_places, 'Cinderfall',
        E'A mining town in a volcanic valley. Rumours of a {{creature:Young Ember Drake}} in the vents.\n\n| District | Notes |\n| --- | --- |\n| The Vents | Mines, drake rumours |\n| Ash Market | Black market |\n| Magistry | Orla''s seat |',
        'quill', 1, '4 days');

    -- The players' characters, brought in.
    c := pg_temp.bring((SELECT id FROM characters WHERE name = 'Kestrel Vane' AND campaign_id IS NULL), camp);
    PERFORM pg_temp.award(c, 20, 'Session 1: Into the Ash', 'sage', '7 days');
    PERFORM pg_temp.buy_trait(c, 'Ashwalker''s Resolve');
    PERFORM pg_temp.give(c, 'Ashen Waystone', 'quest', notes => 'Dell asked her to hold it "for a while".');
    UPDATE characters SET current_hp = current_hp - 12 WHERE id = c;
    c := pg_temp.bring((SELECT id FROM characters WHERE name = 'Isolde Fenmarrow' AND campaign_id IS NULL), camp);
    PERFORM pg_temp.award(c, 20, 'Session 1: Into the Ash', 'sage', '7 days');
    PERFORM pg_temp.learn(c, 'Cinder Veil');
    UPDATE characters SET current_mp = current_mp - 14 WHERE id = c;
    c := pg_temp.bring((SELECT id FROM characters WHERE name = 'Grum Stonefist' AND campaign_id IS NULL), camp);
    PERFORM pg_temp.award(c, 20, 'Session 1: Into the Ash', 'sage', '7 days');
    UPDATE characters SET current_hp = 5, temp_hp = 4 WHERE id = c;

    -- Chat, oldest first.
    PERFORM pg_temp.system_message(camp, 'Quill joined the campaign as a co-storyteller', '30 days');
    PERFORM pg_temp.system_message(camp, 'Rowan joined the campaign', '29 days');
    PERFORM pg_temp.system_message(camp, 'Mira joined the campaign', '29 days');
    PERFORM pg_temp.system_message(camp, 'Tobin joined the campaign', '28 days');
    PERFORM pg_temp.say(camp, 'sage', 'Welcome to **The Ashen Road**! First session is Friday at 7.', '28 days');
    PERFORM pg_temp.say(camp, 'tobin', 'Grum is ready. Grum is always ready.', '27 days');
    PERFORM pg_temp.say(camp, 'sage', 'The ash parts. Three shapes pad toward the wagons: {{creature:Cinder Hound}} hounds.', '7 days');
    PERFORM pg_temp.skill_roll(camp, 'rowan', 'Perception', 72, 18, '7 days');
    PERFORM pg_temp.say(camp, 'rowan', 'I loose an arrow at the closest one!', '7 days');
    PERFORM pg_temp.skill_roll(camp, 'rowan', 'Bows', 75, 44, '7 days');
    PERFORM pg_temp.dice_roll(camp, 'rowan', 'Damage', 8, '{6}', 0, '7 days');
    PERFORM pg_temp.skill_roll(camp, 'tobin', 'Martial Weapons', 75, 97, '7 days');
    PERFORM pg_temp.say(camp, 'tobin', 'Grum swings so hard he falls over.', '7 days');
    PERFORM pg_temp.dice_roll(camp, 'mira', 'Soothing Verse', 8, '{3}', 4, '7 days');
    -- An old combat message: the Combat mode is gone, but messages already sent still show.
    INSERT INTO campaign_messages (campaign_id, kind, sender_user_id, body, data, created_at)
    VALUES (camp, 'combat', pg_temp.uid('sage'), 'Cinder Hound 2 takes 9 Fire damage',
            '{"event": "damage", "target": "Cinder Hound 2", "amount": 9, "damageType": "Fire"}', NOW() - INTERVAL '7 days');
    PERFORM pg_temp.say(camp, 'mira', 'Can I check whether Dell is lying?', '2 days', whisper => TRUE);
    PERFORM pg_temp.skill_roll(camp, 'mira', 'Insight', 55, 12, '2 days', whisper => TRUE);
    PERFORM pg_temp.say(camp, 'sage', 'He is. He keeps glancing at Kestrel''s pack.', '2 days', whisper => TRUE, "to" => '{mira}');
    PERFORM pg_temp.say(camp, 'rowan', 'psst, Grum, did you see Dell hide something in my bag??', '1 day', whisper => TRUE, "to" => '{tobin}');
    PERFORM pg_temp.say(camp, 'quill', 'Session 2 notes are up for Sage. Next session we reach the bridge.', '3 hours');
    PERFORM pg_temp.say(camp, 'tobin', 'Grum brings snacks.', '40 minutes');

    -- Read up to different points, so unread counts differ.
    INSERT INTO campaign_chat_reads (campaign_id, user_id, last_read_at) VALUES
        (camp, pg_temp.uid('sage'), NOW() - INTERVAL '2 hours'),
        (camp, pg_temp.uid('rowan'), NOW() - INTERVAL '8 days'),
        (camp, pg_temp.uid('mira'), NOW());
END $$;

-- ============================================================================================================
-- Campaign: Whispering Fen (mira runs it; rowan plays; closed to new players)
-- ============================================================================================================

DO $$
DECLARE camp UUID;
BEGIN
    camp := pg_temp.add_campaign('mira', 'Whispering Fen',
        'A short horror one-shot in the Calthoran barrow-fields. (Joining is closed.)', join_open => FALSE);
    PERFORM pg_temp.member(camp, 'rowan', 'viewer');
    INSERT INTO campaign_allowed_sources (campaign_id, source_id) VALUES (camp, pg_temp.src('Calthora'));
    PERFORM pg_temp.campaign_note(camp, NULL, 'One-shot plan',
        E'1. Fog rolls in\n2. A {{creature:Lantern Moth}} leads them off the causeway\n3. The {{creature:Fen Hag}} offers a way out, for a name',
        'mira', 1, '3 days');
    PERFORM pg_temp.bring((SELECT id FROM characters WHERE name = 'Wren Mistvale' AND campaign_id IS NULL), camp);
    PERFORM pg_temp.system_message(camp, 'Rowan joined the campaign', '3 days');
    PERFORM pg_temp.say(camp, 'mira', 'Fog everywhere. You hear a bell ringing under the water.', '1 day');
END $$;

-- ============================================================================================================
-- Feedback for the admin page
-- ============================================================================================================

INSERT INTO feedback (user_id, kind, message, page, user_agent, status, admin_note, handled_by_user_id, created_at)
VALUES
    (pg_temp.uid('rowan'), 'bug', 'The bow damage shows 1d8 + PD but bows do not add PD. (Seeded test report.)',
     '/characters', 'Mozilla/5.0 (seed)', 'new', NULL, NULL, NOW() - INTERVAL '2 hours'),
    (pg_temp.uid('tobin'), 'idea', 'Could the chat have a button to roll initiative for everyone? (Seeded test report.)',
     '/campaigns', 'Mozilla/5.0 (seed)', 'read', NULL, pg_temp.uid('helper'), NOW() - INTERVAL '3 days'),
    (pg_temp.uid('mira'), 'bug', 'Could not save after renaming a note. (Seeded test report.)',
     '/characters', 'Mozilla/5.0 (seed)', 'resolved', 'Fixed in the notes save; reply sent.', pg_temp.uid('helper'),
     NOW() - INTERVAL '9 days'),
    (NULL, 'other', 'Love the app! (Seeded test report from an account since deleted.)', '/', NULL, 'new', NULL, NULL,
     NOW() - INTERVAL '20 days');

-- ============================================================================================================
-- Finishing up
-- ============================================================================================================

-- Mirror every entity link in a rule section, as the API does when a section is saved.
INSERT INTO rule_section_entities (section_id, trait_id, power_id, item_id, race_id, job_id, creature_id, sort_order)
SELECT section_id,
       CASE WHEN kind = 'trait' THEN entity END, CASE WHEN kind = 'power' THEN entity END,
       CASE WHEN kind = 'item' THEN entity END, CASE WHEN kind = 'race' THEN entity END,
       CASE WHEN kind = 'job' THEN entity END, CASE WHEN kind = 'creature' THEN entity END,
       row_number() OVER (PARTITION BY section_id ORDER BY first_seen) - 1
FROM (SELECT s.id AS section_id, m[1] AS kind, m[2]::uuid AS entity, MIN(ord) AS first_seen
      FROM rule_sections s
      CROSS JOIN LATERAL regexp_matches(s.body, '\]\((trait|power|item|race|job|creature):([0-9a-fA-F-]{36})\)', 'g')
          WITH ORDINALITY AS x(m, ord)
      GROUP BY s.id, m[1], m[2]) links;

-- Every seeded character must meet the rules the API checks, or it could not be saved in the app.
DO $$
DECLARE bad TEXT;
BEGIN
    SELECT string_agg(c.name || ' (' || COALESCE(cs.source_name, 'own') || ')', ', ') INTO bad
    FROM character_point_budget b
    JOIN characters c ON c.id = b.character_id
    LEFT JOIN content_sources cs ON cs.id = c.campaign_id
    WHERE b.exp_remaining < 0 OR b.job_points_remaining < 0
       OR b.combat_skill_adjustment <> 0 OR b.life_skill_adjustment <> 0;
    IF bad IS NOT NULL THEN RAISE EXCEPTION 'Seed: characters break the point rules: %', bad; END IF;
END $$;

\o
SELECT 'accounts' AS what, COUNT(*) FROM users
UNION ALL SELECT 'traits', COUNT(*) FROM traits
UNION ALL SELECT 'powers', COUNT(*) FROM powers
UNION ALL SELECT 'items', COUNT(*) FROM items
UNION ALL SELECT 'creatures', COUNT(*) FROM creatures
UNION ALL SELECT 'races', COUNT(*) FROM races
UNION ALL SELECT 'jobs', COUNT(*) FROM jobs
UNION ALL SELECT 'rule sections', COUNT(*) FROM rule_sections
UNION ALL SELECT 'characters', COUNT(*) FROM characters
UNION ALL SELECT 'campaigns', COUNT(*) FROM campaigns
UNION ALL SELECT 'chat messages', COUNT(*) FROM campaign_messages;
