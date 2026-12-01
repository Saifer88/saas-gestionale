package com.pirris.service;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

import com.pirris.dto.lessonpackage.LessonPackageDto;
import com.pirris.mapper.LessonPackageMapper;
import com.pirris.model.LessonPackageModel;
import com.pirris.repository.SessionParticipantRepository;
import com.pirris.resource.error.BusinessRuleException;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;

/**
 * Derived package accounting: credits are never stored. Used credits are the
 * participants carrying the package whose session is completed; remaining
 * credits are {@code capacity − used} (not clamped, so an overdraft shows as a
 * negative number). Also owns the booking-time rules: expiry and the package
 * service matching the session service.
 */
@ApplicationScoped
public class PackageService {

    @Inject
    SessionParticipantRepository participants;

    @Inject
    LessonPackageMapper mapper;

    /**
     * Used credits per package: participants with that package whose session is
     * completed, ignoring {@code excludeSessionId} when not null. Packages with
     * no usage are absent from the map.
     */
    public Map<UUID, Integer> usedCredits(Collection<UUID> packageIds, UUID excludeSessionId) {
        return participants.listCompletedByPackages(packageIds, excludeSessionId).stream()
                .collect(Collectors.groupingBy(p -> p.packageId,
                        Collectors.collectingAndThen(Collectors.counting(), Long::intValue)));
    }

    /** One package with its derived counters. */
    public LessonPackageDto toDto(LessonPackageModel lessonPackage) {
        int used = usedCredits(List.of(lessonPackage.id), null).getOrDefault(lessonPackage.id, 0);
        return mapper.toDto(lessonPackage, used, lessonPackage.capacity - used);
    }

    /** Packages with their derived counters, computed with one query. */
    public List<LessonPackageDto> toDtos(List<LessonPackageModel> lessonPackages) {
        Map<UUID, Integer> used = usedCredits(lessonPackages.stream().map(p -> p.id).toList(), null);
        return lessonPackages.stream()
                .map(p -> {
                    int count = used.getOrDefault(p.id, 0);
                    return mapper.toDto(p, count, p.capacity - count);
                })
                .toList();
    }

    /** True when the package has an expiry strictly before {@code at}. */
    public static boolean isExpired(LessonPackageModel lessonPackage, LocalDateTime at) {
        return lessonPackage.expiresOn != null && lessonPackage.expiresOn.isBefore(at);
    }

    /** Rejects (400) booking a package that is already expired at the session start. */
    public void checkBookable(LessonPackageModel lessonPackage, LocalDateTime sessionStart) {
        if (isExpired(lessonPackage, sessionStart)) {
            throw new BusinessRuleException("Il pacchetto è scaduto.");
        }
    }

    /**
     * Rejects (400) using a package on a session of another service: a package
     * pays only for sessions whose service equals its own, so a session without
     * a service cannot use any package. Whether the service is archived does not
     * matter (packages already bought stay usable).
     */
    public static void checkServiceMatch(LessonPackageModel lessonPackage, UUID sessionServiceId) {
        if (!lessonPackage.serviceId.equals(sessionServiceId)) {
            throw new BusinessRuleException("Il pacchetto non è valido per il servizio della sessione.");
        }
    }
}
