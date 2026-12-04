package com.pirris.model;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.sql.DriverManager;

import org.junit.jupiter.api.Test;

import liquibase.Liquibase;
import liquibase.changelog.ChangeLogParameters;
import liquibase.changelog.DatabaseChangeLog;
import liquibase.database.DatabaseFactory;
import liquibase.database.jvm.JdbcConnection;
import liquibase.parser.ChangeLogParserFactory;
import liquibase.resource.ClassLoaderResourceAccessor;

class PackagePaymentMigrationTest {

    @Test
    void preservesExistingPaymentsButDefaultsNewPackagesToUnpaid() throws Exception {
        try (var connection = DriverManager.getConnection("jdbc:h2:mem:package_payment_migration");
                var resources = new ClassLoaderResourceAccessor()) {
            try (var statement = connection.createStatement()) {
                statement.execute("CREATE TABLE lesson_package (id INT PRIMARY KEY)");
                statement.execute("INSERT INTO lesson_package (id) VALUES (1)");
            }
            var database = DatabaseFactory.getInstance()
                    .findCorrectDatabaseImplementation(new JdbcConnection(connection));
            String path = "db/changelog/db.changelog-master.xml";
            var parsed = ChangeLogParserFactory.getInstance().getParser(path, resources)
                    .parse(path, new ChangeLogParameters(database), resources);
            var migration = parsed.getChangeSets().stream()
                    .filter(changeSet -> changeSet.getId().equals("package-paid")).findFirst().orElseThrow();
            var changeLog = new DatabaseChangeLog(path);
            changeLog.addChangeSet(migration);
            try (var liquibase = new Liquibase(changeLog, resources, database)) {
                liquibase.update();
                try (var statement = connection.createStatement()) {
                    statement.execute("INSERT INTO lesson_package (id) VALUES (2)");
                    try (var result = statement.executeQuery("SELECT is_paid FROM lesson_package ORDER BY id")) {
                        assertTrue(result.next());
                        assertTrue(result.getBoolean(1), "Existing packages remain paid");
                        assertTrue(result.next());
                        assertFalse(result.getBoolean(1), "New packages default to unpaid");
                    }
                }
            }
        }
    }
}
