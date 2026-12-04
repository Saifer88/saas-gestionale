package com.pirris.model;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.UUID;

import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import com.pirris.model.enums.PaymentMethod;
import com.pirris.model.enums.PaymentMethodConverter;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import jakarta.validation.constraints.NotBlank;

/**
 * Client profile with personal details, medical anamnesis and scheduling
 * preferences (table {@code client}).
 */
@Entity
@Table(name = "client")
public class ClientModel extends TenantModel {

    @Version
    @Column(name = "revision", nullable = false)
    public long revision;

    @NotBlank
    @Column(name = "first_name", nullable = false)
    public String firstName;

    @NotBlank
    @Column(name = "last_name", nullable = false)
    public String lastName;

    @Column(name = "phone", nullable = false)
    public String phone = "";

    @Column(name = "email", nullable = false)
    public String email = "";

    @Column(name = "tax_code", nullable = false)
    public String taxCode = "";

    @Column(name = "billing_address", nullable = false)
    public String billingAddress = "";

    @Column(name = "birth_date")
    public LocalDate birthDate;

    @JdbcTypeCode(SqlTypes.LONGVARCHAR)
    @Column(name = "notes", nullable = false)
    public String notes = "";

    @JdbcTypeCode(SqlTypes.LONGVARCHAR)
    @Column(name = "anamnesis", nullable = false)
    public String anamnesis = "";

    @JdbcTypeCode(SqlTypes.LONGVARCHAR)
    @Column(name = "physical_analysis", nullable = false)
    public String physicalAnalysis = "";

    // --- Preferenze di appuntamento (1-a-1 col cliente): snapshot dell'ultimo
    //     appuntamento salvato, usato per precompilare il form di nuova lezione.
    //     Tutte nullable: un cliente nuovo non ha ancora preferenze.

    @Column(name = "preferred_service_id")
    public UUID preferredServiceId;

    @Column(name = "preferred_rate_id")
    public UUID preferredRateId;

    @Column(name = "last_appointment_service_id")
    public UUID lastAppointmentServiceId;

    @Convert(converter = PaymentMethodConverter.class)
    @Column(name = "preferred_payment_method_raw", nullable = false)
    public PaymentMethod preferredPaymentMethod = PaymentMethod.CASH;

    @Column(name = "preferred_package_id")
    public UUID preferredPackageId;

    @Column(name = "preferred_time")
    public LocalTime preferredTime;

    @Column(name = "preferred_duration_minutes")
    public Integer preferredDurationMinutes;

    @Column(name = "preferred_price_cents")
    public Long preferredPriceCents;

    @Column(name = "joined_on", nullable = false)
    public LocalDateTime joinedOn;

    @Column(name = "is_archived", nullable = false)
    public boolean archived = false;
}
