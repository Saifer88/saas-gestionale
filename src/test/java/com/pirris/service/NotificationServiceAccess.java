package com.pirris.service;

/** Test access to package-private helpers of {@link NotificationService}. */
public final class NotificationServiceAccess {

    private NotificationServiceAccess() {
    }

    public static String formatEuro(long cents) {
        return NotificationService.formatEuro(cents);
    }
}
