package com.pirris.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.time.LocalDateTime;
import java.util.UUID;

import com.pirris.model.ClientModel;
import com.pirris.repository.ClientRepository;

import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;

/** Background binding: only inside run(), only the bound studio, gone afterwards. */
@QuarkusTest
class TenantRunnerTest {

    @Inject
    TenantRunner runner;

    @Inject
    ClientRepository clients;

    @Test
    void bindsOneStudioOnlyInsideRun() {
        UUID a = UUID.randomUUID();
        UUID b = UUID.randomUUID();
        String marker = "Runner" + a;
        runner.run(a, () -> QuarkusTransaction.requiringNew().run(() -> {
            ClientModel c = new ClientModel();
            c.firstName = marker;
            c.lastName = "A";
            c.joinedOn = LocalDateTime.now();
            clients.persistForTenant(c);
        }));
        runner.run(a, () -> assertEquals(1, clients.search(marker).size()));
        runner.run(b, () -> assertEquals(0, clients.search(marker).size()));
        assertThrows(IllegalStateException.class, () -> clients.search(marker));
    }

    @Test
    void restoresPreviousBindingWhenNested() {
        UUID a = UUID.randomUUID();
        UUID b = UUID.randomUUID();
        runner.run(a, () -> {
            runner.run(b, () -> { });
            clients.search("x"); // still bound to a: no exception
        });
        assertThrows(IllegalStateException.class, () -> clients.search("x"));
    }
}
