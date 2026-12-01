package com.pirris.model;

import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

/**
 * A Web Push subscription of one device, bound to an account
 * (table {@code push_subscription}). The {@code endpoint} is unique across all
 * studios: a device belongs to one account at a time.
 */
@Entity
@Table(name = "push_subscription")
public class PushSubscriptionModel extends TenantModel {

    @NotNull
    @Column(name = "account_id", nullable = false)
    public UUID accountId;

    @NotBlank
    @Column(name = "endpoint", nullable = false, length = 2048)
    public String endpoint;

    @NotBlank
    @Column(name = "p256dh", nullable = false)
    public String p256dh;

    @NotBlank
    @Column(name = "auth", nullable = false)
    public String auth;

    /** Informational only. */
    @Column(name = "user_agent", nullable = false, length = 512)
    public String userAgent = "";
}
