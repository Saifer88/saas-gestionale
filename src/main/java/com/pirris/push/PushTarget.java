package com.pirris.push;

/** Where to deliver a push: the subscription endpoint and the device keys (base64url). */
public record PushTarget(String endpoint, String p256dh, String auth) {
}
