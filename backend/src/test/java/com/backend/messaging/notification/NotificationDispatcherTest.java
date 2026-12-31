package com.backend.messaging.notification;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;

import org.junit.jupiter.api.Test;

class NotificationDispatcherTest {

    @Test
    void dispatch_sendsToEnabledChannelsAndIsolatesFailures() {
        NotificationChannel failingChannel = mock(NotificationChannel.class);
        when(failingChannel.channelName()).thenReturn("failing");
        when(failingChannel.isEnabled()).thenReturn(true);
        doThrow(new RuntimeException("boom")).when(failingChannel).send(any(), any());

        NotificationChannel disabledChannel = mock(NotificationChannel.class);
        when(disabledChannel.isEnabled()).thenReturn(false);

        NotificationChannel healthyChannel = mock(NotificationChannel.class);
        when(healthyChannel.isEnabled()).thenReturn(true);

        NotificationDispatcher dispatcher = new NotificationDispatcher(
                List.of(failingChannel, disabledChannel, healthyChannel)
        );
        NotificationPayload payload = NotificationPayload.builder()
                .type(NotificationType.NEW_MESSAGE)
                .title("Alice")
                .body("Hello")
                .build();

        dispatcher.dispatch(List.of(2L, 2L, 3L), payload);

        verify(failingChannel).send(eq(List.of(2L, 3L)), eq(payload));
        verify(disabledChannel, never()).send(any(), any());
        verify(healthyChannel).send(eq(List.of(2L, 3L)), eq(payload));
    }
}
