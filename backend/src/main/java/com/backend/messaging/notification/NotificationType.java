package com.backend.messaging.notification;

/**
 * Extensible notification event types.
 * Add new types here (e.g., MESSAGE_REACTION, MESSAGE_REPLY, GROUP_ADDED, SYSTEM_ANNOUNCEMENT)
 * without changing the underlying push transport or Service Worker.
 */
public enum NotificationType {
    NEW_MESSAGE
}
