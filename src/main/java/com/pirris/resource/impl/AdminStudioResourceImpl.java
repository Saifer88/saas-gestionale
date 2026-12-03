package com.pirris.resource.impl;

import java.util.List;
import java.util.UUID;

import org.eclipse.microprofile.jwt.JsonWebToken;
import org.jboss.resteasy.reactive.multipart.FileUpload;
import org.jboss.resteasy.reactive.NoCache;

import com.pirris.dto.admin.AdminStudioDraftDto;
import com.pirris.dto.admin.AdminStudioDto;
import com.pirris.resource.AdminStudioResource;
import com.pirris.service.AdminStudioImportService;
import com.pirris.service.AdminStudioService;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.core.Response;
import io.smallrye.common.annotation.Blocking;

/**
 * Implementation of {@link AdminStudioResource}; {@code @Path} repeated as required by
 * Quarkus REST, role rules live on the interface.
 */
@Path("/admin/studios")
@ApplicationScoped
public class AdminStudioResourceImpl implements AdminStudioResource {

    @Inject
    AdminStudioService service;

    @Inject
    AdminStudioImportService importer;

    @Inject
    JsonWebToken jwt;

    @Override
    public List<AdminStudioDto> list(String q, String status) {
        return service.list(q, status);
    }

    @Override
    public Response create(AdminStudioDraftDto request) {
        return Response.status(Response.Status.CREATED)
                .entity(service.create(AdminActor.id(jwt), request)).build();
    }

    @Override
    @NoCache
    public boolean isHttpImportAllowed() {
        return importer.isHttpAllowed();
    }

    @Override
    @Blocking
    public Response importBackup(String name, String timeZone, String password, FileUpload backup, UUID requestId) {
        return Response.status(Response.Status.CREATED)
                .entity(importer.importBackup(AdminActor.id(jwt), requestId, name, timeZone, password,
                        backup == null ? null : backup.uploadedFile(), backup == null ? 0 : backup.size()))
                .build();
    }

    @Override
    public AdminStudioDto get(UUID id) {
        return service.get(id);
    }

    @Override
    public AdminStudioDto update(UUID id, AdminStudioDraftDto request) {
        return service.update(AdminActor.id(jwt), id, request);
    }

    @Override
    public AdminStudioDto deactivate(UUID id) {
        return service.deactivate(AdminActor.id(jwt), id);
    }

    @Override
    public AdminStudioDto reactivate(UUID id) {
        return service.reactivate(AdminActor.id(jwt), id);
    }
}
