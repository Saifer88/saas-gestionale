package com.pirris.resource.impl;

import java.time.LocalDate;

import com.pirris.dto.report.ForfettarioDto;
import com.pirris.dto.report.ReportDto;
import com.pirris.dto.report.ReportGranularity;
import com.pirris.resource.ReportResource;
import com.pirris.service.ReportService;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.ws.rs.Path;

/**
 * Implementation of {@link ReportResource}. Thin: defaults the range to the
 * current calendar year, the granularity to MONTH and the forfettario year to the
 * current one, then forwards to {@link ReportService}. The class-level
 * {@code @Path} is repeated because Quarkus REST registers the root resource
 * from the concrete class.
 */
@Path("/report")
@ApplicationScoped
public class ReportResourceImpl implements ReportResource {

    @Inject
    ReportService reportService;

    @Override
    public ReportDto report(LocalDate from, LocalDate to, ReportGranularity granularity) {
        LocalDate today = LocalDate.now();
        return reportService.report(
                from != null ? from : today.withDayOfYear(1),
                to != null ? to : today.withMonth(12).withDayOfMonth(31),
                granularity != null ? granularity : ReportGranularity.MONTH);
    }

    @Override
    public ForfettarioDto forfettario(Integer year) {
        return reportService.forfettario(year != null ? year : LocalDate.now().getYear());
    }
}
