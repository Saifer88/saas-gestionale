package com.pirris.model.enums;

import com.fasterxml.jackson.annotation.JsonCreator;

/**
 * Payment method shared by packages and session participants, persisted in
 * {@code payment_method_raw}. Serialized in JSON as its Java name (e.g. {@code "CARD"}).
 */
public enum PaymentMethod {
    CASH("cash"),
    CARD("card"),
    TRANSFER("transfer"),
    OTHER("other"),
    STRIPE("stripe"),
    PAYPAL("paypal");

    private final String raw;

    PaymentMethod(String raw) {
        this.raw = raw;
    }

    public String raw() {
        return raw;
    }

    public static PaymentMethod fromRaw(String value) {
        return RawEnums.fromRaw(values(), PaymentMethod::raw, value, CASH);
    }

    /**
     * Strict JSON deserialization: accepts the Java name or the raw value,
     * case-insensitively; unknown tokens are rejected (400). JSON output is the
     * Java name.
     */
    @JsonCreator
    public static PaymentMethod fromJson(String value) {
        return RawEnums.parse(PaymentMethod.class, values(), PaymentMethod::raw, value);
    }
}
