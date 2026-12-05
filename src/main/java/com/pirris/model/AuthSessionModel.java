package com.pirris.model;

import java.time.LocalDateTime;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

/** Persistent, individually revocable refresh session for a remembered login. */
@Entity
@Table(name = "auth_session")
public class AuthSessionModel extends AuditedModel {

    @NotNull
    @Column(name = "account_id", nullable = false)
    public UUID accountId;

    @NotBlank
    @Column(name = "refresh_token_hash", nullable = false, unique = true, length = 64)
    public String refreshTokenHash;

    @Column(name = "token_version", nullable = false)
    public int tokenVersion;

    @NotNull
    @Column(name = "last_used_at", nullable = false)
    public LocalDateTime lastUsedAt;

    @Column(name = "revoked_at")
    public LocalDateTime revokedAt;
}
