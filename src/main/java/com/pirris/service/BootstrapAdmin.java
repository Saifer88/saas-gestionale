package com.pirris.service;

import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.Locale;
import java.util.Optional;

import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.jboss.logging.Logger;

import com.pirris.model.AccountModel;
import com.pirris.model.StudioModel;
import com.pirris.model.enums.AccountRole;

import io.quarkus.elytron.security.common.BcryptUtil;
import io.quarkus.runtime.StartupEvent;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Observes;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import jakarta.validation.Validator;

@ApplicationScoped
public class BootstrapAdmin {
    private static final Logger LOG = Logger.getLogger(BootstrapAdmin.class);

    @ConfigProperty(name = "gestionale.bootstrap-admin.email")
    Optional<String> email;

    @ConfigProperty(name = "gestionale.bootstrap-admin.password")
    Optional<String> password;

    @ConfigProperty(name = "gestionale.auth.temp-password-hours", defaultValue = "72")
    long tempPasswordHours;

    @Inject
    Validator validator;

    void onStart(@Observes StartupEvent event) {
        if (email.isEmpty() && password.isEmpty()) {
            return;
        }
        if (initialize(email, password)) {
            LOG.info("Initial administrator created.");
        } else {
            LOG.info("Bootstrap admin skipped: the database already contains accounts.");
        }
    }

    @Transactional
    public boolean initialize(Optional<String> email, Optional<String> password) {
        if (email.isEmpty() && password.isEmpty()) {
            return false;
        }
        if (email.isEmpty() || password.isEmpty()) {
            throw new IllegalStateException("Set both BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD.");
        }

        // Serialize first-start initialization across application instances.
        AccountModel.getEntityManager().createNativeQuery(
                "SELECT ID FROM DATABASECHANGELOGLOCK WHERE ID = 1 FOR UPDATE").getSingleResult();
        if (AccountModel.count() != 0) {
            return false;
        }

        AccountModel account = new AccountModel();
        account.email = email.orElseThrow().trim().toLowerCase(Locale.ROOT);
        String secret = password.orElseThrow();
        if (account.email.length() > 255 || !validator.validateProperty(account, "email").isEmpty()) {
            throw new IllegalStateException("BOOTSTRAP_ADMIN_EMAIL must be a valid email address.");
        }
        if (secret.isBlank() || secret.length() < 8 || secret.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new IllegalStateException("BOOTSTRAP_ADMIN_PASSWORD must have at least 8 characters and at most 72 UTF-8 bytes.");
        }

        StudioModel studio = new StudioModel();
        studio.name = "Studio Admin";
        studio.persist();

        account.studioId = studio.id;
        account.displayName = "Admin";
        account.role = AccountRole.ADMIN;
        account.passwordHash = BcryptUtil.bcryptHash(secret);
        account.mustChangePassword = true;
        account.tempPasswordExpiresAt = LocalDateTime.now().plusHours(tempPasswordHours);
        account.persist();
        return true;
    }
}
