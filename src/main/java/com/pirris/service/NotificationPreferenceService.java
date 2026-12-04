package com.pirris.service;

import java.util.Set;
import java.util.UUID;

import com.pirris.dto.notification.NotificationPreferencesDto;
import com.pirris.mapper.NotificationMapper;
import com.pirris.model.NotificationPreferenceModel;
import com.pirris.repository.NotificationPreferenceRepository;
import com.pirris.resource.error.BusinessRuleException;
import com.pirris.security.TenantContext;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import jakarta.ws.rs.core.Response;

/** Notification settings of the calling account (defaults when none stored). */
@ApplicationScoped
public class NotificationPreferenceService {

    /** Allowed lead times for either notification, in minutes. */
    public static final Set<Integer> LEAD_TIMES = Set.of(0, 5, 15, 30, 60);

    @Inject
    NotificationPreferenceRepository preferences;

    @Inject
    NotificationMapper mapper;

    @Inject
    TenantContext tenant;

    public NotificationPreferencesDto get() {
        UUID accountId = tenant.accountId();
        NotificationPreferenceModel row = preferences.findByAccount(accountId)
                .orElseGet(() -> defaults(accountId));
        return mapper.toDto(row);
    }

    @Transactional
    public NotificationPreferencesDto update(NotificationPreferencesDto dto) {
        if (!LEAD_TIMES.contains(dto.lessonStart().minutesBefore())) {
            throw new BusinessRuleException(Response.Status.BAD_REQUEST,
                    "lessonStart.minutesBefore must be one of 0, 5, 15, 30, 60");
        }
        Integer lead = dto.dailySummary().minutesBefore();
        if (lead == null ? dto.dailySummary().time() == null : !LEAD_TIMES.contains(lead)) {
            throw new BusinessRuleException(Response.Status.BAD_REQUEST,
                    "dailySummary.minutesBefore must be one of 0, 5, 15, 30, 60");
        }
        UUID accountId = tenant.accountId();
        NotificationPreferenceModel row = preferences.findByAccount(accountId).orElse(null);
        boolean created = row == null;
        if (created) {
            row = defaults(accountId);
        }
        mapper.apply(row, dto);
        if (created) {
            preferences.persistForTenant(row);
        }
        return mapper.toDto(row);
    }

    /** Transient row with the default values (never persisted by itself). */
    public static NotificationPreferenceModel defaults(UUID accountId) {
        NotificationPreferenceModel row = new NotificationPreferenceModel();
        row.accountId = accountId;
        return row;
    }
}
