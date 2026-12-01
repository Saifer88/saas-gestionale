package com.pirris.resource.impl;

import java.time.LocalDate;

import com.pirris.dto.overview.OverviewDto;
import com.pirris.resource.OverviewResource;
import com.pirris.service.OverviewService;
import com.pirris.service.StudioTime;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.ws.rs.Path;

/**
 * Implementation of {@link OverviewResource}. Thin: defaults the reference date
 * to today in the studio time zone and forwards to {@link OverviewService}. The class-level
 * {@code @Path} is repeated because Quarkus REST registers the root resource
 * from the concrete class.
 */
@Path("/overview")
@ApplicationScoped
public class OverviewResourceImpl implements OverviewResource {

    @Inject
    OverviewService overviewService;

    @Inject
    StudioTime studioTime;

    @Override
    public OverviewDto overview(LocalDate reference, LocalDate anchor) {
        LocalDate today = reference != null ? reference : studioTime.today();
        return overviewService.overview(today, anchor != null ? anchor : today);
    }
}
