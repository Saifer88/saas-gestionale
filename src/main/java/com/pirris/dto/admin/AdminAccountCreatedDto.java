package com.pirris.dto.admin;

import java.time.LocalDateTime;

/** Result of creating an account: the account plus its one-time temporary password. */
public record AdminAccountCreatedDto(
        AdminAccountDto account,
        String temporaryPassword,
        LocalDateTime temporaryPasswordExpiresAt) {
}
