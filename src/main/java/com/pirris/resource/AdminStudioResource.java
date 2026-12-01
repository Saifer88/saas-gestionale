package com.pirris.resource;

import java.util.List;
import java.util.UUID;

import com.pirris.dto.admin.AdminStudioDraftDto;
import com.pirris.dto.admin.AdminStudioDto;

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
import jakarta.ws.rs.core.Response;

/**
 * Admin-only studio management. Implemented by {@link AdminStudioResourceImpl}.
 */
@Path("/admin/studios")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
@RolesAllowed("admin")
public interface AdminStudioResource {

    /** status: active|inactive|all (default active). */
    @GET
    List<AdminStudioDto> list(@QueryParam("q") String q, @QueryParam("status") String status);

    @POST
    Response create(@Valid AdminStudioDraftDto request);

    @GET
    @Path("/{id}")
    AdminStudioDto get(@PathParam("id") UUID id);

    @PUT
    @Path("/{id}")
    AdminStudioDto update(@PathParam("id") UUID id, @Valid AdminStudioDraftDto request);

    @POST
    @Path("/{id}/deactivate")
    AdminStudioDto deactivate(@PathParam("id") UUID id);

    @POST
    @Path("/{id}/reactivate")
    AdminStudioDto reactivate(@PathParam("id") UUID id);
}
