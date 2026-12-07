package com.pirris.repository;

import java.util.List;
import java.util.UUID;

import com.pirris.dto.overview.OverviewDto.UnpaidByClient;
import com.pirris.model.enums.SessionStatus;
import com.pirris.security.TenantContext;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import jakarta.persistence.Tuple;

@ApplicationScoped
public class OverviewReceivablesRepository {

    @Inject
    EntityManager entityManager;
    @Inject
    TenantContext tenant;

    public List<UnpaidByClient> listByClient() {
        return entityManager.createQuery("""
                select debt.clientId as clientId,
                       case when c.firstName is not null then concat(c.firstName, ' ', c.lastName) end as clientName,
                       sum(debt.sessionCount) as sessionCount, sum(debt.lessonCents) as lessonCents,
                       sum(debt.packageCount) as packageCount, sum(debt.packageCents) as packageCents,
                       sum(debt.lessonCents + debt.packageCents) as totalCents
                from (
                    select p.clientId as clientId, count(distinct p.sessionId) as sessionCount,
                           sum(p.priceCents) as lessonCents, 0L as packageCount, 0L as packageCents
                    from SessionParticipantModel p
                    join TrainingSessionModel s on s.id = p.sessionId and s.studioId = :studio
                    where p.studioId = :studio and s.status = :completed
                      and p.packageId is null and p.paid = false and p.priceCents > 0
                    group by p.clientId
                    union all
                    select p.clientId as clientId, 0L as sessionCount, 0L as lessonCents,
                           count(*) as packageCount, sum(p.priceCents) as packageCents
                    from LessonPackageModel p
                    where p.studioId = :studio and p.paid = false and p.priceCents > 0
                    group by p.clientId
                ) debt
                left join ClientModel c on c.id = debt.clientId and c.studioId = :studio
                group by debt.clientId, c.firstName, c.lastName
                order by totalCents desc,
                         case when c.firstName is null then '' else lower(concat(c.lastName, ' ', c.firstName)) end,
                         debt.clientId
                """, Tuple.class)
                .setParameter("studio", tenant.currentStudioId())
                .setParameter("completed", SessionStatus.COMPLETED)
                .getResultList().stream()
                .map(row -> new UnpaidByClient(
                        row.get("clientId", UUID.class),
                        row.get("clientName", String.class),
                        Math.toIntExact(row.get("sessionCount", Long.class)),
                        row.get("lessonCents", Long.class),
                        Math.toIntExact(row.get("packageCount", Long.class)),
                        row.get("packageCents", Long.class),
                        row.get("totalCents", Long.class)))
                .toList();
    }
}
