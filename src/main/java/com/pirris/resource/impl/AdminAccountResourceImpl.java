package com.pirris.resource.impl;

import java.util.List;
import java.util.UUID;

import org.eclipse.microprofile.jwt.JsonWebToken;
import org.jboss.resteasy.reactive.RestResponse;

import com.pirris.dto.admin.AdminAccountCreateDto;
import com.pirris.dto.admin.AdminAccountCreatedDto;
import com.pirris.dto.admin.AdminAccountDto;
import com.pirris.dto.admin.AdminAccountUpdateDto;
import com.pirris.dto.admin.TemporaryPasswordDto;
import com.pirris.resource.AdminAccountResource;
import com.pirris.service.AdminUserService;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.ws.rs.Path;

/**
 * Implementation of {@link AdminAccountResource}.
 *
 * <p>Quarkus REST registers a root resource from the concrete class, so the
 * {@code @Path} is repeated here; role rules live on the interface.</p>
 */
@Path("/admin/accounts")
@ApplicationScoped
public class AdminAccountResourceImpl implements AdminAccountResource {

    @Inject
    AdminUserService service;

    @Inject
    JsonWebToken jwt;

    @Override
    public List<AdminAccountDto> list(String q, String status, UUID studioId, String role) {
        return service.list(q, status, studioId, role);
    }

    @Override
    public RestResponse<AdminAccountCreatedDto> create(AdminAccountCreateDto request) {
        return RestResponse.status(RestResponse.Status.CREATED, service.create(AdminActor.id(jwt), request));
    }

    @Override
    public AdminAccountDto get(UUID id) {
        return service.get(id);
    }

    @Override
    public AdminAccountDto update(UUID id, AdminAccountUpdateDto request) {
        return service.update(AdminActor.id(jwt), id, request);
    }

    @Override
    public AdminAccountDto deactivate(UUID id) {
        return service.deactivate(AdminActor.id(jwt), id);
    }

    @Override
    public AdminAccountDto reactivate(UUID id) {
        return service.reactivate(AdminActor.id(jwt), id);
    }

    @Override
    public TemporaryPasswordDto resetPassword(UUID id) {
        return service.resetPassword(AdminActor.id(jwt), id);
    }
}
