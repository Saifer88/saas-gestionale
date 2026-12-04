package com.pirris.mapper;

import java.time.LocalTime;
import java.time.format.DateTimeFormatter;

import org.mapstruct.Mapper;
import org.mapstruct.MappingConstants;

import com.pirris.dto.notification.NotificationPreferencesDto;
import com.pirris.model.NotificationPreferenceModel;

/** Compile-time mapper between the preference row and its DTO (MapStruct, CDI bean). */
@Mapper(componentModel = MappingConstants.ComponentModel.CDI)
public interface NotificationMapper {

    DateTimeFormatter HH_MM = DateTimeFormatter.ofPattern("HH:mm");

    default NotificationPreferencesDto toDto(NotificationPreferenceModel model) {
        return new NotificationPreferencesDto(
                toLessonStart(model),
                toDailySummary(model));
    }

    default NotificationPreferencesDto.LessonStart toLessonStart(NotificationPreferenceModel model) {
        return new NotificationPreferencesDto.LessonStart(model.lessonStartEnabled, model.lessonStartMinutesBefore);
    }

    default NotificationPreferencesDto.DailySummary toDailySummary(NotificationPreferenceModel model) {
        return new NotificationPreferencesDto.DailySummary(model.dailySummaryEnabled,
                model.dailySummaryMinutesBefore, model.dailySummaryTime.format(HH_MM), model.dailySummaryIncludeAmount);
    }

    /** Applies the DTO onto the (new or existing) row. */
    default void apply(NotificationPreferenceModel model, NotificationPreferencesDto dto) {
        model.lessonStartEnabled = dto.lessonStart().enabled();
        model.lessonStartMinutesBefore = dto.lessonStart().minutesBefore();
        model.dailySummaryEnabled = dto.dailySummary().enabled();
        if (dto.dailySummary().minutesBefore() != null) {
            model.dailySummaryMinutesBefore = dto.dailySummary().minutesBefore();
        }
        if (dto.dailySummary().time() != null) {
            model.dailySummaryTime = LocalTime.parse(dto.dailySummary().time(), HH_MM);
        }
        model.dailySummaryIncludeAmount = dto.dailySummary().includeAmount();
    }
}
