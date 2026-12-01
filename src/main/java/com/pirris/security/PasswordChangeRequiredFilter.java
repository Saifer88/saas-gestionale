package com.pirris.security;

import java.util.Optional;

import org.eclipse.microprofile.jwt.JsonWebToken;
import org.jboss.resteasy.reactive.server.ServerRequestFilter;

import com.pirris.resource.error.ApiError;
import com.pirris.service.AuthService;

import jakarta.ws.rs.container.ContainerRequestContext;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;

/**
 * Server-side enforcement of the forced password change: a token whose {@code mcp}
 * claim is true is refused (403 {@code PASSWORD_CHANGE_REQUIRED}) on every endpoint
 * except {@code POST /auth/change-password} and the push-subscription removal used
 * by logout. The claim can be trusted because every change of the flag bumps the
 * account's token version, which revokes older tokens.
 */
public class PasswordChangeRequiredFilter {

    public static final String CODE = "PASSWORD_CHANGE_REQUIRED";

    @ServerRequestFilter
    public Optional<Response> filter(ContainerRequestContext ctx) {
        if (!(ctx.getSecurityContext().getUserPrincipal() instanceof JsonWebToken jwt)
                || !AccountStatusAugmentor.booleanClaim(jwt.getClaim(AuthService.MUST_CHANGE_CLAIM))) {
            return Optional.empty();
        }
        String path = ctx.getUriInfo().getPath();
        String method = ctx.getMethod();
        if (("POST".equals(method) && path.endsWith("/auth/change-password"))
                || ("DELETE".equals(method) && path.endsWith("/push/subscriptions"))) {
            return Optional.empty();
        }
        ApiError body = ApiError.ofCode(Response.Status.FORBIDDEN.getStatusCode(), "Forbidden",
                "Devi impostare una nuova password prima di continuare.", null, CODE);
        return Optional.of(Response.status(Response.Status.FORBIDDEN)
                .type(MediaType.APPLICATION_JSON).entity(body).build());
    }
}
