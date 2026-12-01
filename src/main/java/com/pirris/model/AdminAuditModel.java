package com.pirris.model;

import java.util.UUID;

import com.pirris.model.enums.AdminAuditAction;
import com.pirris.model.enums.AdminAuditActionConverter;
import com.pirris.model.enums.AdminAuditTarget;
import com.pirris.model.enums.AdminAuditTargetConverter;

import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import jakarta.validation.constraints.NotNull;

/**
 * Audit row of one admin mutation (table {@code admin_audit_log}). Platform-level,
 * not tenant-scoped; no foreign keys so the log survives its targets. {@code detail}
 * lists changed field names only, never secrets.
 */
@Entity
@Table(name = "admin_audit_log")
public class AdminAuditModel extends AuditedModel {

    @NotNull
    @Column(name = "actor_account_id", nullable = false)
    public UUID actorAccountId;

    @Convert(converter = AdminAuditActionConverter.class)
    @Column(name = "action_raw", nullable = false)
    public AdminAuditAction action = AdminAuditAction.ACCOUNT_UPDATE;

    @Convert(converter = AdminAuditTargetConverter.class)
    @Column(name = "target_type_raw", nullable = false)
    public AdminAuditTarget targetType = AdminAuditTarget.ACCOUNT;

    @NotNull
    @Column(name = "target_id", nullable = false)
    public UUID targetId;

    @Column(name = "detail", length = 500)
    public String detail;
}
