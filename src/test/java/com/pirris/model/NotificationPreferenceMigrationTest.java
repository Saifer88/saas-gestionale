package com.pirris.model;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.sql.DriverManager;
import java.time.LocalTime;

import org.junit.jupiter.api.Test;

import liquibase.Liquibase;
import liquibase.changelog.ChangeLogParameters;
import liquibase.changelog.DatabaseChangeLog;
import liquibase.database.DatabaseFactory;
import liquibase.database.jvm.JdbcConnection;
import liquibase.parser.ChangeLogParserFactory;
import liquibase.resource.ClassLoaderResourceAccessor;

class NotificationPreferenceMigrationTest {

    @Test
    void backfillsLeadWithoutChangingLegacyPreferences() throws Exception {
        try (var connection = DriverManager.getConnection("jdbc:h2:mem:notification_preference_migration");
                var resources = new ClassLoaderResourceAccessor();
                var statement = connection.createStatement()) {
            statement.execute("""
                    CREATE TABLE notification_preference (daily_summary_time TIME,
                    daily_summary_enabled BOOLEAN, lesson_start_minutes_before INT)""");
            statement.execute("INSERT INTO notification_preference VALUES ('10:45:00', false, 5)");
            var database = DatabaseFactory.getInstance().findCorrectDatabaseImplementation(new JdbcConnection(connection));
            String path = "db/changelog/db.changelog-master.xml";
            var parsed = ChangeLogParserFactory.getInstance().getParser(path, resources)
                    .parse(path, new ChangeLogParameters(database), resources);
            var migration = parsed.getChangeSets().stream()
                    .filter(c -> c.getId().equals("daily-summary-relative-lead")).findFirst().orElseThrow();
            var changes = new DatabaseChangeLog(path);
            changes.addChangeSet(migration);
            try (var liquibase = new Liquibase(changes, resources, database)) {
                liquibase.update();
                try (var row = statement.executeQuery("SELECT * FROM notification_preference")) {
                    assertTrue(row.next());
                    assertEquals(30, row.getInt("daily_summary_minutes_before"));
                    assertEquals(LocalTime.of(10, 45), row.getTime("daily_summary_time").toLocalTime());
                    assertFalse(row.getBoolean("daily_summary_enabled"));
                    assertEquals(5, row.getInt("lesson_start_minutes_before"));
                }
            }
        }
    }
}
