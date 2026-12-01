package com.pirris.model.enums;

/** Kind of entity an admin action refers to. */
public enum AdminAuditTarget {
    ACCOUNT("account"),
    STUDIO("studio");

    private final String raw;

    AdminAuditTarget(String raw) {
        this.raw = raw;
    }

    public String raw() {
        return raw;
    }

    public static AdminAuditTarget fromRaw(String value) {
        return RawEnums.fromRaw(values(), AdminAuditTarget::raw, value, ACCOUNT);
    }
}
