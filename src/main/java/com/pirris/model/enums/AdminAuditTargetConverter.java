package com.pirris.model.enums;

import jakarta.persistence.AttributeConverter;
import jakarta.persistence.Converter;

/** Persists {@link AdminAuditTarget} through its raw value in {@code target_type_raw}. */
@Converter(autoApply = false)
public class AdminAuditTargetConverter implements AttributeConverter<AdminAuditTarget, String> {

    @Override
    public String convertToDatabaseColumn(AdminAuditTarget attribute) {
        return (attribute == null ? AdminAuditTarget.ACCOUNT : attribute).raw();
    }

    @Override
    public AdminAuditTarget convertToEntityAttribute(String dbData) {
        return AdminAuditTarget.fromRaw(dbData);
    }
}
