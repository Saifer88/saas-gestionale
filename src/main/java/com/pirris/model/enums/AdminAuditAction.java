package com.pirris.model.enums;

/** Admin mutation recorded in {@code admin_audit_log}. */
public enum AdminAuditAction {
    ACCOUNT_CREATE("account_create"),
    ACCOUNT_UPDATE("account_update"),
    ACCOUNT_DEACTIVATE("account_deactivate"),
    ACCOUNT_REACTIVATE("account_reactivate"),
    ACCOUNT_RESET_PASSWORD("account_reset_password"),
    STUDIO_CREATE("studio_create"),
    STUDIO_UPDATE("studio_update"),
    STUDIO_DEACTIVATE("studio_deactivate"),
    STUDIO_REACTIVATE("studio_reactivate");

    private final String raw;

    AdminAuditAction(String raw) {
        this.raw = raw;
    }

    public String raw() {
        return raw;
    }

    public static AdminAuditAction fromRaw(String value) {
        return RawEnums.fromRaw(values(), AdminAuditAction::raw, value, ACCOUNT_UPDATE);
    }
}
