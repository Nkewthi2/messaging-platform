package com.backend.messaging.notification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;

import org.apache.http.HttpResponse;
import org.apache.http.StatusLine;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import com.backend.messaging.model.PushSubscription;
import com.backend.messaging.repository.PushSubscriptionRepository;
import com.fasterxml.jackson.databind.ObjectMapper;

import nl.martijndwars.webpush.Notification;
import nl.martijndwars.webpush.PushService;

@ExtendWith(MockitoExtension.class)
class WebPushChannelTest {

    @Mock
    private PushSubscriptionRepository pushSubscriptionRepository;
    @Mock
    private PushService pushService;

    @Test
    void init_withoutKeys_isDisabled() {
        WebPushChannel channel = new WebPushChannel(pushSubscriptionRepository, new ObjectMapper());
        channel.init();
        assertThat(channel.isEnabled()).isFalse();
    }

    @Test
    void send_removesSubscriptionOn410GoneAndUpdatesOn201() throws Exception {
        WebPushChannel channel = new WebPushChannel(pushSubscriptionRepository, new ObjectMapper());
        channel.configureForTest(pushService, true);

        PushSubscription expiredSub = PushSubscription.builder()
                .id(10L)
                .endpoint("https://push.example/expired")
                .p256dh("BDd3_hVL9fZi9Ybo2UUzA284WG5FZR30_95YeZJsiApwXKpNcF1rRPF3foIiBHXRdJI2Qhumhf6_LFTeZaNndIo")
                .auth("8eDyX_uCN0XRhSbY5GUzHg")
                .build();
        PushSubscription validSub = PushSubscription.builder()
                .id(11L)
                .endpoint("https://push.example/valid")
                .p256dh("BDd3_hVL9fZi9Ybo2UUzA284WG5FZR30_95YeZJsiApwXKpNcF1rRPF3foIiBHXRdJI2Qhumhf6_LFTeZaNndIo")
                .auth("8eDyX_uCN0XRhSbY5GUzHg")
                .build();

        HttpResponse goneResp = mock(HttpResponse.class);
        StatusLine goneStatus = mock(StatusLine.class);
        when(goneStatus.getStatusCode()).thenReturn(410);
        when(goneResp.getStatusLine()).thenReturn(goneStatus);

        HttpResponse okResp = mock(HttpResponse.class);
        StatusLine okStatus = mock(StatusLine.class);
        when(okStatus.getStatusCode()).thenReturn(201);
        when(okResp.getStatusLine()).thenReturn(okStatus);

        when(pushSubscriptionRepository.findByUser_IdIn(List.of(2L)))
                .thenReturn(List.of(expiredSub, validSub));
        when(pushService.send(any(Notification.class))).thenReturn(goneResp, okResp);

        NotificationPayload payload = NotificationPayload.builder()
                .type(NotificationType.NEW_MESSAGE)
                .title("Alice")
                .body("Hi")
                .url("/?conversationId=1")
                .build();

        channel.send(List.of(2L), payload);

        verify(pushSubscriptionRepository).deleteById(10L);
        verify(pushSubscriptionRepository).save(validSub);
        assertThat(validSub.getLastUsedAt()).isNotNull();
    }
}
