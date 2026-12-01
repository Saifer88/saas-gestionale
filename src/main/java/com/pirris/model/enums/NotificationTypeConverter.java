package com.pirris.model.enums;

import jakarta.persistence.AttributeConverter;
import jakarta.persistence.Converter;

/** Persists {@link NotificationType} through its raw value in the {@code type_raw} column. */
@Converter(autoApply = false)
public class NotificationTypeConverter implements AttributeConverter<NotificationType, String> {

    @Override
    public String convertToDatabaseColumn(NotificationType attribute) {
        return (attribute == null ? NotificationType.LESSON_START : attribute).raw();
    }

    @Override
    public NotificationType convertToEntityAttribute(String dbData) {
        return NotificationType.fromRaw(dbData);
    }
}
