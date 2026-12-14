package com.pirris.model;

import java.time.LocalDateTime;
import java.util.UUID;

import com.pirris.model.enums.AccountRole;
import com.pirris.model.enums.AccountRoleConverter;

import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

/**
 * A login identity belonging to a {@link StudioModel} (table {@code account}).
 *
 * <p>Not tenant-scoped itself: this is the identity layer. The {@code studioId}
 * here is a plain foreign key (the account's home studio), used to stamp the
 * tenant into the JWT at login. Login is global, so {@code email} is unique
 * across all studios.</p>
 */
@Entity
@Table(name = "account")
public class AccountModel extends AuditedModel {

    @NotNull
    @Column(name = "studio_id", nullable = false)
    public UUID studioId;

    @Email
    @NotBlank
    @Column(name = "email", nullable = false, unique = true)
    public String email;

    /** BCrypt hash; the plaintext password is never stored. */
    @NotBlank
    @Column(name = "password_hash", nullable = false)
    public String passwordHash;

    @NotBlank
    @Column(name = "display_name", nullable = false)
    public String displayName = "";

    @Convert(converter = AccountRoleConverter.class)
    @Column(name = "role_raw", nullable = false)
    public AccountRole role = AccountRole.USER;

    @Column(name = "is_active", nullable = false)
    public boolean active = true;
    /** True while the password is a temporary one handed out by an admin. */
    @Column(name = "must_change_password", nullable = false)
    public boolean mustChangePassword = false;
    /** Deadline of the temporary password; null when the password is the owner's own. */
    @Column(name = "temp_password_expires_at")
    public LocalDateTime tempPasswordExpiresAt;
    /** Claim {@code tv} of the JWT: a token with a different value is revoked. */
    @Column(name = "token_version", nullable = false)
    public int tokenVersion = 0;
    @Column(name = "agenda_show_weekends", nullable = false)
    public boolean agendaShowWeekends = false;
    /** Offer a WhatsApp reminder after booking or moving an appointment (the user sends it). */
    @Column(name = "whatsapp_reminders", nullable = false)
    public boolean whatsappReminders = true;
    /** In-app alert (Agenda, "Oggi") when a client is booked more than once on the same day. */
    @Column(name = "double_booking_alert", nullable = false)
    public boolean doubleBookingAlert = true;
    /** In-app alert on bookings that the client's package no longer covers (used up or expired). */
    @Column(name = "package_alert", nullable = false)
    public boolean packageAlert = true;
}
