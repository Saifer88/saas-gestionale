package com.pirris.push;

import java.time.Instant;

import org.jboss.logging.Logger;

import io.quarkus.runtime.StartupEvent;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Observes;
import jakarta.inject.Inject;

/**
 * Signs one VAPID JWT and runs one ECDH + AES-GCM encryption at boot and logs
 * the outcome. In a native image this surfaces a missing JDK crypto provider on
 * the first start instead of at the first notification. Never fails the boot.
 */
@ApplicationScoped
public class PushStartupCheck {

    private static final Logger LOG = Logger.getLogger(PushStartupCheck.class);

    @Inject
    VapidConfig config;

    void onStart(@Observes StartupEvent event) {
        if (!config.enabled()) {
            LOG.warn("Web Push disabled: VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY not configured.");
            return;
        }
        try {
            var key = WebPushCrypto.decodePrivateKey(
                    WebPushCrypto.fromBase64Url(config.vapid().privateKey().orElseThrow()));
            WebPushCrypto.vapidHeader("https://push.example.net/x", config.vapid().subject(),
                    Instant.now().getEpochSecond(), config.vapid().publicKey().orElseThrow(), key);
            var device = WebPushCrypto.generateKeyPair();
            WebPushCrypto.encrypt(new byte[] { 1 }, WebPushCrypto.encodePublicKey(device.getPublic()),
                    new byte[16]);
            LOG.info("Web Push self-check OK (VAPID signature and aes128gcm encryption).");
        } catch (Exception e) {
            LOG.errorf(e, "Web Push self-check FAILED: %s", e.toString());
        }
    }
}
