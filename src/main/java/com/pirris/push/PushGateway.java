package com.pirris.push;

/** Sends one encrypted Web Push message. Replaced by a mock in tests. */
public interface PushGateway {

    /**
     * @param payload    plaintext JSON bytes (encrypted by the implementation)
     * @param ttlSeconds how long the push service may hold the message
     */
    PushResult send(PushTarget target, byte[] payload, int ttlSeconds);
}
