package com.backend.messaging.notification;

import java.util.Collection;
import java.util.List;
import java.util.Objects;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class NotificationDispatcher {
    private static final Logger log = LoggerFactory.getLogger(NotificationDispatcher.class);

    private final List<NotificationChannel> channels;

    @Async("notificationExecutor")
    public void dispatch(Collection<Long> recipientUserIds, NotificationPayload payload) {
        if (recipientUserIds == null || recipientUserIds.isEmpty() || payload == null) {
            return;
        }
        List<Long> validRecipients = recipientUserIds.stream()
                .filter(Objects::nonNull)
                .distinct()
                .toList();
        if (validRecipients.isEmpty()) {
            return;
        }

        for (NotificationChannel channel : channels) {
            if (channel == null || !channel.isEnabled()) {
                continue;
            }
            try {
                channel.send(validRecipients, payload);
            } catch (Exception ex) {
                log.warn(
                        "Notification channel [{}] failed for type {}: {}",
                        channel.channelName(),
                        payload.getType(),
                        ex.getMessage()
                );
            }
        }
    }
}
