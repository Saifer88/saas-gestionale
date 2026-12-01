package com.pirris.push;

/** Outcome of one delivery attempt. */
public enum PushResult {
    /** Accepted by the push service. */
    OK,
    /** The subscription no longer exists (HTTP 404/410): it must be removed. */
    GONE,
    /** Transient or other failure: the subscription is kept. */
    FAILED
}
