package com.pirris.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDateTime;
import java.util.Map;
import java.util.Optional;

import org.junit.jupiter.api.Test;

import com.pirris.dto.auth.ChangePasswordRequest;
import com.pirris.dto.auth.LoginRequest;
import com.pirris.model.AccountModel;
import com.pirris.model.StudioModel;
import com.pirris.model.enums.AccountRole;

import io.quarkus.test.TestTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.QuarkusTestProfile;
import io.quarkus.test.junit.TestProfile;
import jakarta.inject.Inject;

@QuarkusTest
@TestProfile(BootstrapAdminTest.Profile.class)
class BootstrapAdminTest {
    public static class Profile implements QuarkusTestProfile {
        @Override
        public Map<String, String> getConfigOverrides() {
            return Map.of(
                    "quarkus.datasource.jdbc.url", "jdbc:h2:mem:bootstrap-test;DB_CLOSE_DELAY=-1;MODE=PostgreSQL",
                    "gestionale.bootstrap-admin.email", "Admin@Example.com",
                    "gestionale.bootstrap-admin.password", "initial-password");
        }
    }

    @Inject
    BootstrapAdmin bootstrap;

    @Inject
    AuthService auth;

    @Test
    @TestTransaction
    void createsAdminAtStartupAndDoesNotResetChangedPassword() {
        assertEquals(1, AccountModel.count());
        AccountModel admin = AccountModel.find("email", "admin@example.com").firstResult();
        assertEquals(AccountRole.ADMIN, admin.role);
        assertTrue(admin.active);
        StudioModel studio = (StudioModel) StudioModel.findById(admin.studioId);
        assertTrue(studio.active);
        assertEquals("Studio Admin", studio.name);
        assertTrue(admin.mustChangePassword);
        assertTrue(admin.tempPasswordExpiresAt.isAfter(LocalDateTime.now()));
        assertTrue(auth.login(new LoginRequest("admin@example.com", "initial-password")).mustChangePassword());

        auth.changePassword(admin.id, new ChangePasswordRequest("initial-password", "changed-password"));
        assertFalse(admin.mustChangePassword);
        assertNull(admin.tempPasswordExpiresAt);
        bootstrap.initialize(Optional.of("admin@example.com"), Optional.of("initial-password"));

        assertEquals(1, AccountModel.count());
        auth.login(new LoginRequest("admin@example.com", "changed-password"));
        assertThrows(jakarta.ws.rs.NotAuthorizedException.class,
                () -> auth.login(new LoginRequest("admin@example.com", "initial-password")));
    }

    @Test
    @TestTransaction
    void doesNotRecreateAnInactiveAccount() {
        AccountModel admin = AccountModel.find("email", "admin@example.com").firstResult();
        admin.active = false;
        bootstrap.initialize(Optional.of("admin@example.com"), Optional.of("initial-password"));
        assertEquals(1, AccountModel.count());
        assertFalse(admin.active);
    }

    @Test
    @TestTransaction
    void rejectsIncompleteOrInvalidCredentialsOnEmptyDatabase() {
        AccountModel.deleteAll();
        AccountModel.getEntityManager().flush();
        bootstrap.initialize(Optional.empty(), Optional.empty());
        assertThrows(IllegalStateException.class,
                () -> bootstrap.initialize(Optional.empty(), Optional.of("initial-password")));
        assertThrows(IllegalStateException.class,
                () -> bootstrap.initialize(Optional.of("invalid-email"), Optional.of("initial-password")));
        assertThrows(IllegalStateException.class,
                () -> bootstrap.initialize(Optional.of("admin@example.com"), Optional.of("short")));
        assertEquals(0, AccountModel.count());
    }
}
