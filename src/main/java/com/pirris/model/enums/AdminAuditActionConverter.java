package com.pirris.model.enums;

import jakarta.persistence.AttributeConverter;
import jakarta.persistence.Converter;

/** Persists {@link AdminAuditAction} through its raw value in {@code action_raw}. */
@Converter(autoApply = false)
public class AdminAuditActionConverter implements AttributeConverter<AdminAuditAction, String> {

    @Override
    public String convertToDatabaseColumn(AdminAuditAction attribute) {
        return (attribute == null ? AdminAuditAction.ACCOUNT_UPDATE : attribute).raw();
    }

    @Override
    public AdminAuditAction convertToEntityAttribute(String dbData) {
        return AdminAuditAction.fromRaw(dbData);
    }
}
