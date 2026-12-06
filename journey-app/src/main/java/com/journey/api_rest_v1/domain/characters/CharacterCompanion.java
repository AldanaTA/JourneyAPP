package com.journey.api_rest_v1.domain.characters;

import java.time.OffsetDateTime;
import java.util.UUID;

import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;
import org.hibernate.annotations.UuidGenerator;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * JPA entity for a row in the {@code character_companions} table: a summon, pet, mount, or familiar the character keeps,
 * with its own stats (copied from a creature when picked) and its current capacities.
 */
@Entity
@Table(name = "character_companions")
public class CharacterCompanion {

    @Id
    @UuidGenerator(style = UuidGenerator.Style.VERSION_7)
    @Column(name = "id", nullable = false, updatable = false, columnDefinition = "uuid")
    private UUID id;

    @Column(name = "character_id", nullable = false, columnDefinition = "uuid")
    private UUID characterId;

    /** The creature its stats were copied from; null for a custom companion (or a deleted creature). */
    @Column(name = "creature_id", columnDefinition = "uuid")
    private UUID creatureId;

    @Column(name = "name", nullable = false, columnDefinition = "TEXT")
    private String name = "";

    /** COMPANION, PET, SUMMON, MOUNT, or FAMILIAR. */
    @Column(name = "kind", nullable = false, columnDefinition = "TEXT")
    private String kind = "COMPANION";

    /** False while dismissed or left behind; it stays on the sheet. */
    @Column(name = "active", nullable = false)
    private boolean active = true;

    @Column(name = "hp", nullable = false)
    private int hp;

    @Column(name = "wp")
    private Integer wp;

    @Column(name = "mp", nullable = false)
    private int mp;

    @Column(name = "ep", nullable = false)
    private int ep;

    @Column(name = "prio", nullable = false)
    private int prio;

    @Column(name = "movement", nullable = false)
    private int movement = 30;

    @Column(name = "pd", nullable = false)
    private int pd;

    @Column(name = "md", nullable = false)
    private int md;

    @Column(name = "current_hp", nullable = false)
    private int currentHp;

    @Column(name = "current_wp")
    private Integer currentWp;

    @Column(name = "current_mp", nullable = false)
    private int currentMp;

    @Column(name = "current_ep", nullable = false)
    private int currentEp;

    @Column(name = "notes", nullable = false, columnDefinition = "TEXT")
    private String notes = "";

    @Column(name = "sort_order", nullable = false)
    private int sortOrder;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private OffsetDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private OffsetDateTime updatedAt;

    /** No-args constructor required by JPA. */
    public CharacterCompanion() {
    }

    public UUID getId() {
        return id;
    }

    public UUID getCharacterId() {
        return characterId;
    }

    public void setCharacterId(UUID characterId) {
        this.characterId = characterId;
    }

    public UUID getCreatureId() {
        return creatureId;
    }

    public void setCreatureId(UUID creatureId) {
        this.creatureId = creatureId;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getKind() {
        return kind;
    }

    public void setKind(String kind) {
        this.kind = kind;
    }

    public boolean isActive() {
        return active;
    }

    public void setActive(boolean active) {
        this.active = active;
    }

    public int getHp() {
        return hp;
    }

    public void setHp(int hp) {
        this.hp = hp;
    }

    public Integer getWp() {
        return wp;
    }

    public void setWp(Integer wp) {
        this.wp = wp;
    }

    public int getMp() {
        return mp;
    }

    public void setMp(int mp) {
        this.mp = mp;
    }

    public int getEp() {
        return ep;
    }

    public void setEp(int ep) {
        this.ep = ep;
    }

    public int getPrio() {
        return prio;
    }

    public void setPrio(int prio) {
        this.prio = prio;
    }

    public int getMovement() {
        return movement;
    }

    public void setMovement(int movement) {
        this.movement = movement;
    }

    public int getPd() {
        return pd;
    }

    public void setPd(int pd) {
        this.pd = pd;
    }

    public int getMd() {
        return md;
    }

    public void setMd(int md) {
        this.md = md;
    }

    public int getCurrentHp() {
        return currentHp;
    }

    public void setCurrentHp(int currentHp) {
        this.currentHp = currentHp;
    }

    public Integer getCurrentWp() {
        return currentWp;
    }

    public void setCurrentWp(Integer currentWp) {
        this.currentWp = currentWp;
    }

    public int getCurrentMp() {
        return currentMp;
    }

    public void setCurrentMp(int currentMp) {
        this.currentMp = currentMp;
    }

    public int getCurrentEp() {
        return currentEp;
    }

    public void setCurrentEp(int currentEp) {
        this.currentEp = currentEp;
    }

    public String getNotes() {
        return notes;
    }

    public void setNotes(String notes) {
        this.notes = notes;
    }

    public int getSortOrder() {
        return sortOrder;
    }

    public void setSortOrder(int sortOrder) {
        this.sortOrder = sortOrder;
    }

    public OffsetDateTime getCreatedAt() {
        return createdAt;
    }

    public OffsetDateTime getUpdatedAt() {
        return updatedAt;
    }
}
