package com.pirris.push;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.security.PrivateKey;
import java.time.Duration;
import java.time.Instant;

import org.jboss.logging.Logger;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;

/**
 * Web Push delivery with {@code java.net.http.HttpClient}: RFC 8291 encryption and
 * RFC 8292 VAPID authorization from {@link WebPushCrypto}. 404/410 mean the
 * subscription is gone.
 */
@ApplicationScoped
public class JdkPushGateway implements PushGateway {

    private static final Logger LOG = Logger.getLogger(JdkPushGateway.class);

    @Inject
    VapidConfig config;

    private final HttpClient client = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10))
            .build();

    private volatile PrivateKey privateKey;

    @Override
    public PushResult send(PushTarget target, byte[] payload, int ttlSeconds) {
        if (!config.enabled()) {
            return PushResult.FAILED;
        }
        String host = hostOf(target.endpoint());
        if (!config.isAllowedEndpoint(target.endpoint())) {
            LOG.warnf("Push endpoint host %s not allowed: skipped", host);
            return PushResult.FAILED;
        }
        try {
            byte[] body = WebPushCrypto.encrypt(payload,
                    WebPushCrypto.fromBase64Url(target.p256dh()),
                    WebPushCrypto.fromBase64Url(target.auth()));
            String authorization = WebPushCrypto.vapidHeader(target.endpoint(), config.vapid().subject(),
                    Instant.now().getEpochSecond(), config.vapid().publicKey().orElseThrow(), privateKey());
            HttpRequest request = HttpRequest.newBuilder(URI.create(target.endpoint()))
                    .timeout(Duration.ofSeconds(10))
                    .header("Content-Encoding", "aes128gcm")
                    .header("Content-Type", "application/octet-stream")
                    .header("TTL", String.valueOf(Math.max(ttlSeconds, 0)))
                    .header("Urgency", "normal")
                    .header("Authorization", authorization)
                    .POST(HttpRequest.BodyPublishers.ofByteArray(body))
                    .build();
            int status = client.send(request, HttpResponse.BodyHandlers.discarding()).statusCode();
            if (status >= 200 && status < 300) {
                return PushResult.OK;
            }
            if (status == 404 || status == 410) {
                return PushResult.GONE;
            }
            LOG.warnf("Push service %s answered HTTP %d", host, status);
            return PushResult.FAILED;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return PushResult.FAILED;
        } catch (Exception e) {
            LOG.warnf("Push to %s failed: %s", host, e.toString());
            return PushResult.FAILED;
        }
    }

    private PrivateKey privateKey() throws java.security.GeneralSecurityException {
        PrivateKey key = privateKey;
        if (key == null) {
            key = WebPushCrypto.decodePrivateKey(
                    WebPushCrypto.fromBase64Url(config.vapid().privateKey().orElseThrow()));
            privateKey = key;
        }
        return key;
    }

    private static String hostOf(String endpoint) {
        try {
            return URI.create(endpoint).getHost();
        } catch (IllegalArgumentException e) {
            return "?";
        }
    }
}
