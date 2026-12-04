package com.pirris.model;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.sql.DriverManager;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import liquibase.Liquibase;
import liquibase.database.DatabaseFactory;
import liquibase.database.jvm.JdbcConnection;
import liquibase.resource.ClassLoaderResourceAccessor;

class ProgressiveMigrationTest {

    @Test
    void upgradesAnExistingDatabaseWithoutReplayingHistory() throws Exception {
        String url = "jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=PostgreSQL";
        try (var connection = DriverManager.getConnection(url); var statement = connection.createStatement()) {
            migrate(url, "db.changelog-master.xml");
            statement.executeUpdate("INSERT INTO studio (id, name, created_at, updated_at) "
                    + "VALUES (RANDOM_UUID(), 'Existing studio', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)");
            statement.execute("CREATE TEMPORARY TABLE original_history AS SELECT id, author, filename, "
                    + "md5sum, orderexecuted FROM databasechangelog");

            migrate(url, "db.changelog.xml");
            try (var rows = statement.executeQuery("SELECT * FROM original_history EXCEPT SELECT id, "
                    + "author, filename, md5sum, orderexecuted FROM databasechangelog")) {
                assertFalse(rows.next(), "All historical migrations must retain their identities and checksums");
            }
            try (var rows = statement.executeQuery("SELECT name FROM studio WHERE name = 'Existing studio'")) {
                assertTrue(rows.next());
            }
        }
    }

    private static void migrate(String url, String changelog) throws Exception {
        try (var connection = DriverManager.getConnection(url); var resources = new ClassLoaderResourceAccessor();
                var liquibase = new Liquibase("db/changelog/" + changelog, resources,
                        DatabaseFactory.getInstance().findCorrectDatabaseImplementation(new JdbcConnection(connection)))) {
            liquibase.update();
        }
    }
}
