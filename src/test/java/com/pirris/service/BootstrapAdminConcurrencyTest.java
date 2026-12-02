package com.pirris.service;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.Map;
import java.util.Optional;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.Test;

import com.pirris.model.AccountModel;
import com.pirris.model.StudioModel;

import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.QuarkusTestProfile;
import io.quarkus.test.junit.TestProfile;
import jakarta.inject.Inject;

@QuarkusTest
@TestProfile(BootstrapAdminConcurrencyTest.Profile.class)
class BootstrapAdminConcurrencyTest {
    public static class Profile implements QuarkusTestProfile {
        @Override
        public Map<String, String> getConfigOverrides() {
            return Map.of(
                    "quarkus.datasource.jdbc.url", "jdbc:h2:mem:bootstrap-race;DB_CLOSE_DELAY=-1;MODE=PostgreSQL",
                    "gestionale.bootstrap-admin.email", "",
                    "gestionale.bootstrap-admin.password", "");
        }
    }

    @Inject
    BootstrapAdmin bootstrap;

    @Test
    void simultaneousStartsCreateOnlyOneAdministrator() throws Exception {
        var executor = Executors.newFixedThreadPool(2);
        var start = new CountDownLatch(1);
        try {
            var first = executor.submit(() -> {
                start.await();
                bootstrap.initialize(Optional.of("first@example.com"), Optional.of("first-password"));
                return null;
            });
            var second = executor.submit(() -> {
                start.await();
                bootstrap.initialize(Optional.of("second@example.com"), Optional.of("second-password"));
                return null;
            });
            start.countDown();
            first.get(20, TimeUnit.SECONDS);
            second.get(20, TimeUnit.SECONDS);
            assertEquals(1, AccountModel.count());
            assertEquals(1, StudioModel.count());
        } finally {
            executor.shutdownNow();
        }
    }
}
