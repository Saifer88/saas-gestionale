package com.pirris.backup;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.nio.charset.StandardCharsets;

import org.junit.jupiter.api.Test;

class PaolaBackupCipherTest {

    // Generated with the original Swift CryptoKit/CommonCrypto implementation.
    private static final String BACKUP = """
            {"combinedData":"AAECAwQFBgcICQoL/eJh91ErMCBrQbD5/N6iEr/fHLBaYYv94iynIT4=","createdAt":1700000000,"saltData":"//////////////////////////////////////////8=","version":1}
            """;

    @Test
    void decryptsSwiftBackupWithEscapedMetadata() throws Exception {
        assertArrayEquals("{\"version\":6}".getBytes(StandardCharsets.UTF_8),
                PaolaBackupCipher.decrypt(BACKUP.getBytes(StandardCharsets.UTF_8),
                        "Test-Backup-Password-1".toCharArray()));
    }

    @Test
    void decryptsSwiftBackupWithUnicodePasswordAndNoCreationDate() throws Exception {
        String backup = """
                {"combinedData":"AAECAwQFBgcICQoLipN0q19n/rJPXo5SUWw7/oGZQiOUOjff8+390Ss=","saltData":"AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=","version":1}
                """;
        assertArrayEquals("{\"version\":6}".getBytes(StandardCharsets.UTF_8),
                PaolaBackupCipher.decrypt(backup.getBytes(StandardCharsets.UTF_8),
                        "Pàssword-🔐-test".toCharArray()));
    }

    @Test
    void rejectsWrongPasswordAndTamperedMetadata() {
        byte[] archive = BACKUP.getBytes(StandardCharsets.UTF_8);
        assertThrows(PaolaBackupCipher.BackupException.class,
                () -> PaolaBackupCipher.decrypt(archive, "wrong-password".toCharArray()));
        byte[] tampered = BACKUP.replace("1700000000", "1700000001").getBytes(StandardCharsets.UTF_8);
        assertThrows(PaolaBackupCipher.BackupException.class,
                () -> PaolaBackupCipher.decrypt(tampered, "Test-Backup-Password-1".toCharArray()));
    }

    @Test
    void rejectsUnsupportedOrMalformedEnvelopes() {
        char[] password = "Test-Backup-Password-1".toCharArray();
        assertThrows(PaolaBackupCipher.BackupException.class,
                () -> PaolaBackupCipher.decrypt(BACKUP.replace("\"version\":1", "\"version\":2")
                        .getBytes(StandardCharsets.UTF_8), password));
        assertThrows(PaolaBackupCipher.BackupException.class,
                () -> PaolaBackupCipher.decrypt("{\"version\":1}".getBytes(StandardCharsets.UTF_8), password));
    }
}
