package com.journey.api_rest_v1.dto.power;

import java.util.List;

import com.journey.api_rest_v1.domain.powers.PowerCategory;
import com.journey.api_rest_v1.domain.powers.PowerType;

public record PowerFilterRequest(
    PowerType type,
    List<PowerCategory> categories,
    Boolean matchAll,
    Integer page,
    Integer size,
    Integer tpCost,
    String tpOperator,
    /** The power's level, compared with lvlOperator (e.g. LVL 3 or below for Destructive Spells). */
    Integer lvl,
    String lvlOperator,
    Integer hpCost,
    String hpOperator,
    Integer mpCost,
    String mpOperator,
    Integer epCost,
    String epOperator,
    String name,
    /** Only content from these sources (the character\'s chosen books); empty = every source. */
    List<String> sourceIds,
    /*
     * Components (V, O, S, D, C): true = only powers with the component, false = only powers without it (e.g. no
     * Verbal while Silenced, no Sight while Blinded), null = either.
     */
    Boolean verbal,
    Boolean sight,
    Boolean somatic,
    Boolean distinct,
    Boolean concentration
) {
    public boolean getMatchAll() {
        return matchAll != null && matchAll;
    }

    public int getPage() {
        return page != null ? page : 0;
    }

    public int getSize() {
        return size != null && size > 0 ? size : 5;
    }

    public String getLvlOperator() {
        return normalizeOperator(lvlOperator);
    }

    public String getTpOperator() {
        return normalizeOperator(tpOperator);
    }

    public String getHpOperator() {
        return normalizeOperator(hpOperator);
    }

    public String getMpOperator() {
        return normalizeOperator(mpOperator);
    }

    public String getEpOperator() {
        return normalizeOperator(epOperator);
    }
    private static String normalizeOperator(String operator) {
        if (operator == null || operator.isBlank()) {
            return "lte";
        }
        return operator.trim().toLowerCase();
    }
    
}
