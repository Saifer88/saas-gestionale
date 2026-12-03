package com.pirris.service;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.ZoneId;
import java.util.Arrays;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;

import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.jboss.logging.Logger;

import com.pirris.backup.PaolaBackupCipher;
import com.pirris.backup.PaolaSnapshot;
import com.pirris.dto.admin.AdminStudioDraftDto;
import com.pirris.dto.admin.AdminStudioDto;
import com.pirris.model.AccountModel;
import com.pirris.model.BaseModel;
import com.pirris.model.StudioModel;
import com.pirris.repository.ClientRepository;
import com.pirris.repository.CourseParticipantRepository;
import com.pirris.repository.CourseRepository;
import com.pirris.repository.ExpenseRepository;
import com.pirris.repository.LessonPackageRepository;
import com.pirris.repository.ServiceRateRepository;
import com.pirris.repository.SessionParticipantRepository;
import com.pirris.repository.TenantRepository;
import com.pirris.repository.TrainingServiceRepository;
import com.pirris.repository.TrainingSessionRepository;
import com.pirris.repository.UnavailabilityRepository;
import com.pirris.resource.error.BusinessRuleException;
import com.pirris.security.TenantRunner;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.persistence.LockModeType;
import jakarta.transaction.Transactional;
import jakarta.ws.rs.InternalServerErrorException;
import jakarta.ws.rs.core.Response;

@ApplicationScoped
public class AdminStudioImportService {
    private static final Logger LOG = Logger.getLogger(AdminStudioImportService.class);

    @ConfigProperty(name = "gestionale.backup-import.enabled")
    boolean enabled;

    @ConfigProperty(name = "gestionale.backup-import.allow-http")
    boolean allowHttp;

    public boolean isHttpAllowed() {
        return enabled && allowHttp;
    }

    @Inject PaolaSnapshot snapshot;
    @Inject Writer writer;

    public AdminStudioDto importBackup(UUID actor, UUID requestId, String name, String timeZone,
            String password, Path archivePath, long size) {
        if (!enabled) {
            throw BusinessRuleException.forbidden("BACKUP_IMPORT_DISABLED", "Importazione backup non abilitata sul server.");
        }
        if (actor == null || requestId == null || name == null || name.isBlank()
                || name.trim().length() > 255 || name.indexOf('\0') >= 0) {
            throw new BusinessRuleException("Dati dello studio o identificativo di importazione non validi.");
        }
        String zone = AdminStudioService.validZone(timeZone, AdminStudioService.DEFAULT_ZONE);
        if (archivePath == null || size <= 0) {
            throw new BusinessRuleException("Seleziona un backup non vuoto.");
        }
        if (size > PaolaBackupCipher.MAX_ARCHIVE_BYTES) {
            throw new BusinessRuleException(Response.Status.REQUEST_ENTITY_TOO_LARGE, "Il backup supera il limite di 100 MB.");
        }
        byte[] archive;
        try (InputStream input = Files.newInputStream(archivePath)) {
            archive = input.readNBytes(PaolaBackupCipher.MAX_ARCHIVE_BYTES + 1);
        } catch (IOException e) {
            LOG.error("Impossibile leggere il file temporaneo del backup.", e);
            throw new InternalServerErrorException("Impossibile leggere il backup.");
        }
        char[] secret = password == null ? null : password.toCharArray();
        byte[] payload;
        try {
            payload = PaolaBackupCipher.decrypt(archive, secret);
        } catch (PaolaBackupCipher.BackupException e) {
            throw new BusinessRuleException(e.getMessage());
        } finally {
            if (secret != null) {
                Arrays.fill(secret, '\0');
            }
        }
        try {
            String hash = fingerprint(actor, name.trim(), zone, archive);
            PaolaSnapshot.Data data = snapshot.read(payload, ZoneId.of(zone));
            return writer.store(actor, requestId, new AdminStudioDraftDto(name, zone), hash, data);
        } finally {
            Arrays.fill(payload, (byte) 0);
        }
    }

    private static String fingerprint(UUID actor, String name, String zone, byte[] archive) {
        try {
            MessageDigest hash = MessageDigest.getInstance("SHA-256");
            hash.update((actor + "\0" + name + "\0" + zone + "\0").getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash.digest(archive));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 non disponibile.", e);
        }
    }

    @ApplicationScoped
    public static class Writer {
        @Inject AdminStudioService studios;
        @Inject TenantRunner tenants;
        @Inject TrainingServiceRepository services;
        @Inject ServiceRateRepository rates;
        @Inject ClientRepository clients;
        @Inject LessonPackageRepository packages;
        @Inject TrainingSessionRepository sessions;
        @Inject SessionParticipantRepository participants;
        @Inject CourseRepository courses;
        @Inject CourseParticipantRepository enrollments;
        @Inject UnavailabilityRepository blocks;
        @Inject ExpenseRepository expenses;

        @Transactional
        public AdminStudioDto store(UUID actor, UUID requestId, AdminStudioDraftDto draft, String hash,
                PaolaSnapshot.Data data) {
            // Concurrent imports by the same admin must observe the committed retry marker.
            if (AccountModel.findById(actor, LockModeType.PESSIMISTIC_WRITE) == null) {
                throw BusinessRuleException.forbidden("BACKUP_IMPORT_FORBIDDEN", "Account amministratore non disponibile.");
            }
            StudioModel previous = StudioModel.findById(requestId);
            if (previous != null) {
                if (!hash.equals(previous.backupImportHash)) {
                    throw BusinessRuleException.conflict("Identificativo di importazione gia utilizzato.");
                }
                return studios.get(requestId);
            }
            AdminStudioDto studio = studios.createImported(actor, requestId, draft, hash);
            tenants.run(studio.id(), () -> {
                persist(services, data.services());
                persist(rates, data.rates());
                persist(clients, data.clients());
                persist(packages, data.packages());
                persist(sessions, data.sessions());
                persist(participants, data.participants());
                persist(courses, data.courses());
                persist(enrollments, data.enrollments());
                persist(blocks, data.blocks());
                persist(expenses, data.expenses());
            });
            return studio;
        }

        private static <T extends BaseModel> void persist(TenantRepository<T> repo, List<T> entities) {
            entities.forEach(repo::persistForTenant);
        }
    }
}
