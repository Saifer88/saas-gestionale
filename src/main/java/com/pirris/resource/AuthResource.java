package com.pirris.resource;

import com.pirris.dto.auth.ChangePasswordRequest;
import com.pirris.dto.auth.LoginRequest;
import com.pirris.dto.auth.RefreshTokenRequest;
import com.pirris.dto.auth.TokenResponse;

import jakarta.annotation.security.PermitAll;
import jakarta.annotation.security.RolesAllowed;
import jakarta.validation.Valid;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;

/**
 * Public authentication endpoints. Implemented by {@link AuthResourceImpl}.
 */
@Path("/auth")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public interface AuthResource {

    /** Exchange credentials for a JWT. Public; {@code rememberMe} issues a non-expiring token. */
    @POST
    @Path("/login")
    @PermitAll
    TokenResponse login(@Valid LoginRequest request);

    /** Refresh a remembered session's short-lived access token. */
    @POST
    @Path("/refresh")
    @PermitAll
    TokenResponse refresh(@Valid RefreshTokenRequest request);

    /** Revoke the remembered session represented by this refresh token. */
    @POST
    @Path("/logout")
    @PermitAll
    Response logout(@Valid RefreshTokenRequest request);

    /** Change the own password; returns a fresh token (the old one is revoked). Any logged-in role. */
    @POST
    @Path("/change-password")
    @RolesAllowed({ "admin", "user" })
    TokenResponse changePassword(@Valid ChangePasswordRequest request);
}
