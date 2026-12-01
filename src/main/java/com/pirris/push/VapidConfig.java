package com.pirris.push;

import java.util.List;
import java.util.Optional;

import io.smallrye.config.ConfigMapping;
import io.smallrye.config.WithDefault;

/**
 * Web Push configuration ({@code gestionale.push.*}). The VAPID keys are raw
 * P-256 keys in base64url; empty means Web Push is disabled.
 */
@ConfigMapping(prefix = "gestionale.push")
public interface VapidConfig {

    Vapid vapid();

    @WithDefault("false")
    boolean testEndpointEnabled();

    /**
     * Hosts of the browser push services a subscription endpoint may point to
     * (exact host or any subdomain). The server POSTs to the endpoint, so
     * anything else is refused to avoid server-side request forgery.
     */
    @WithDefault("fcm.googleapis.com,push.services.mozilla.com,push.apple.com,notify.windows.com")
    List<String> allowedHostSuffixes();

    /** True when the https endpoint's host is one of {@link #allowedHostSuffixes()} or a subdomain. */
    default boolean isAllowedEndpoint(String endpoint) {
        try {
            java.net.URI uri = java.net.URI.create(endpoint);
            String host = uri.getHost();
            if (!"https".equalsIgnoreCase(uri.getScheme()) || host == null) {
                return false;
            }
            String h = host.toLowerCase(java.util.Locale.ROOT);
            return allowedHostSuffixes().stream()
                    .map(s -> s.trim().toLowerCase(java.util.Locale.ROOT))
                    .filter(s -> !s.isEmpty())
                    .anyMatch(s -> h.equals(s) || h.endsWith("." + s));
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    Scheduler scheduler();

    interface Scheduler {
        /** Tick of {@link NotificationScheduler} ({@code off} disables it, as in tests). */
        @WithDefault("60s")
        String every();
    }

    interface Vapid {
        Optional<String> publicKey();

        Optional<String> privateKey();

        @WithDefault("mailto:admin@example.com")
        String subject();
    }

    /** True when both keys are present. */
    default boolean enabled() {
        return vapid().publicKey().map(v -> !v.isBlank()).orElse(false)
                && vapid().privateKey().map(v -> !v.isBlank()).orElse(false);
    }
}
