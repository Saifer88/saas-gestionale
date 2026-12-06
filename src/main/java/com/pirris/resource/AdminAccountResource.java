package com.pirris.resource;

import java.util.List;
import java.util.UUID;

import org.eclipse.microprofile.openapi.annotations.media.Content;
import org.eclipse.microprofile.openapi.annotations.media.Schema;
import org.eclipse.microprofile.openapi.annotations.responses.APIResponse;
import org.jboss.resteasy.reactive.RestResponse;

import com.pirris.dto.admin.AdminAccountCreateDto;
import com.pirris.dto.admin.AdminAccountCreatedDto;
import com.pirris.dto.admin.AdminAccountDto;
import com.pirris.dto.admin.AdminAccountUpdateDto;
import com.pirris.dto.admin.TemporaryPasswordDto;

import jakarta.annotation.security.RolesAllowed;
import jakarta.validation.Valid;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.PUT;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.MediaType;

/**
 * Admin-only account management. Implemented by {@link AdminAccountResourceImpl}.
 */
@Path("/admin/accounts")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
@RolesAllowed("admin")
public interface AdminAccountResource {

    /** Search accounts of every studio. status: active|inactive|all (default all). */
    @GET
    List<AdminAccountDto> list(@QueryParam("q") String q, @QueryParam("status") String status,
            @QueryParam("studioId") UUID studioId, @QueryParam("role") String role);

    /** Create an account with a generated temporary password (returned once). */
    @POST
    @APIResponse(responseCode = "201", description = "Account creato",
            content = @Content(schema = @Schema(implementation = AdminAccountCreatedDto.class)))
    RestResponse<AdminAccountCreatedDto> create(@Valid AdminAccountCreateDto request);

    @GET
    @Path("/{id}")
    AdminAccountDto get(@PathParam("id") UUID id);

    @PUT
    @Path("/{id}")
    AdminAccountDto update(@PathParam("id") UUID id, @Valid AdminAccountUpdateDto request);

    @POST
    @Path("/{id}/deactivate")
    AdminAccountDto deactivate(@PathParam("id") UUID id);

    @POST
    @Path("/{id}/reactivate")
    AdminAccountDto reactivate(@PathParam("id") UUID id);

    /** New temporary password; the account must change it at next login. */
    @POST
    @Path("/{id}/reset-password")
    TemporaryPasswordDto resetPassword(@PathParam("id") UUID id);
}
