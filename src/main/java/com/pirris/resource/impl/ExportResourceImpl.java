package com.pirris.resource.impl;

import java.time.LocalDate;

import com.pirris.dto.export.ExportDto;
import com.pirris.resource.ExportResource;
import com.pirris.service.ExportService;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.core.Response;

/**
 * Implementation of {@link ExportResource}. Thin: forwards to {@link ExportService}.
 * The class-level {@code @Path} is repeated because Quarkus REST registers the
 * root resource from the concrete class.
 */
@Path("/export")
@ApplicationScoped
public class ExportResourceImpl implements ExportResource {

    @Inject
    ExportService exportService;

    @Override
    public ExportDto exportJson(LocalDate from, LocalDate to, boolean includePersonalData) {
        return exportService.export(from, to, includePersonalData);
    }

    @Override
    public Response exportCsv(String entity, LocalDate from, LocalDate to, boolean includePersonalData) {
        String body = exportService.exportCsv(entity, from, to, includePersonalData);
        return Response.ok(body)
                .header("Content-Disposition", "attachment; filename=\"" + fileName(entity) + ".csv\"")
                .build();
    }

    /** Only letters are kept so a crafted path value cannot inject header content. */
    private static String fileName(String entity) {
        String safe = entity == null ? "" : entity.replaceAll("[^A-Za-z]", "");
        return safe.isEmpty() ? "export" : safe.toLowerCase();
    }
}
