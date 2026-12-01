package com.pirris.resource.impl;

import java.util.UUID;

import org.eclipse.microprofile.jwt.JsonWebToken;

/** Resolves the acting admin's account id from the JWT subject (null for non-JWT identities). */
final class AdminActor {

    private AdminActor() {
    }

    static UUID id(JsonWebToken jwt) {
        try {
            String subject = jwt == null ? null : jwt.getSubject();
            return subject == null ? null : UUID.fromString(subject);
        } catch (RuntimeException e) {
            return null;
        }
    }
}
