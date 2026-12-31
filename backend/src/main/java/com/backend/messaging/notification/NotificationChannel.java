package com.backend.messaging.notification;

import java.util.Collection;

/**
 * Strategy interface for notification delivery channels
 * (e.g., WebPushChannel, future InAppChannel, FcmChannel, EmailChannel).
 */
public interface NotificationChannel {
    String channelName();

    boolean isEnabled();

    void send(Collection<Long> recipientUserIds, NotificationPayload payload);
}
