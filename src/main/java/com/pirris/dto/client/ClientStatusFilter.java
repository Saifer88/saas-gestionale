package com.pirris.dto.client;

import com.pirris.resource.error.BusinessRuleException;

/** Archive filter of the Clienti list ({@code ?status=active|archived|all}). */
public enum ClientStatusFilter {
    ACTIVE,
    ARCHIVED,
    ALL;

    /** Absent/blank = {@link #ACTIVE}; unknown values are a 400. */
    public static ClientStatusFilter parse(String value) {
        if (value == null || value.isBlank()) {
            return ACTIVE;
        }
        for (ClientStatusFilter candidate : values()) {
            if (candidate.name().equalsIgnoreCase(value.trim())) {
                return candidate;
            }
        }
        throw new BusinessRuleException("Parametri non validi.");
    }
}
