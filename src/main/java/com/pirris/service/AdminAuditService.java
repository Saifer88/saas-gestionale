package com.pirris.service;

import java.util.UUID;

import com.pirris.model.AdminAuditModel;
import com.pirris.model.enums.AdminAuditAction;
import com.pirris.model.enums.AdminAuditTarget;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.transaction.Transactional;

/**
 * Writes the admin audit trail. Joins the transaction of the mutation it records
 * (so both commit or neither does). {@code detail} must list field names only,
 * never passwords or other secrets.
 */
@ApplicationScoped
public class AdminAuditService {

    @Transactional
    public void log(UUID actorId, AdminAuditAction action, AdminAuditTarget targetType,
            UUID targetId, String detail) {
        AdminAuditModel row = new AdminAuditModel();
        row.actorAccountId = actorId;
        row.action = action;
        row.targetType = targetType;
        row.targetId = targetId;
        row.detail = detail == null ? null : detail.length() > 500 ? detail.substring(0, 500) : detail;
        row.persist();
    }
}
