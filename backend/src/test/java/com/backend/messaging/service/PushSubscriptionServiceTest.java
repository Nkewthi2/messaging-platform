package com.backend.messaging.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Optional;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import com.backend.messaging.dto.push.PushSubscriptionRequest;
import com.backend.messaging.model.PushSubscription;
import com.backend.messaging.model.User;
import com.backend.messaging.repository.PushSubscriptionRepository;
import com.backend.messaging.repository.UserRepository;

@ExtendWith(MockitoExtension.class)
class PushSubscriptionServiceTest {

    @Mock
    private PushSubscriptionRepository pushSubscriptionRepository;
    @Mock
    private UserRepository userRepository;

    @InjectMocks
    private PushSubscriptionService pushSubscriptionService;

    @Test
    void subscribe_newEndpoint_savesSubscription() {
        User alice = User.builder().id(1L).username("alice").build();
        PushSubscriptionRequest req = PushSubscriptionRequest.builder()
                .endpoint("https://fcm.googleapis.com/fcm/send/abc")
                .p256dh("p256dh-key")
                .auth("auth-key")
                .userAgent("Chrome")
                .build();

        when(userRepository.findById(1L)).thenReturn(Optional.of(alice));
        when(pushSubscriptionRepository.findByEndpoint(req.getEndpoint())).thenReturn(Optional.empty());
        when(pushSubscriptionRepository.save(any(PushSubscription.class))).thenAnswer(inv -> inv.getArgument(0));

        PushSubscription saved = pushSubscriptionService.subscribe(1L, req);

        assertThat(saved.getUser()).isEqualTo(alice);
        assertThat(saved.getEndpoint()).isEqualTo(req.getEndpoint());
        assertThat(saved.getP256dh()).isEqualTo("p256dh-key");
        assertThat(saved.getAuth()).isEqualTo("auth-key");
    }

    @Test
    void subscribe_existingEndpoint_reassignsUserAndUpdatesKeys() {
        User oldUser = User.builder().id(1L).username("alice").build();
        User newUser = User.builder().id(2L).username("bob").build();
        PushSubscription existing = PushSubscription.builder()
                .id(5L)
                .user(oldUser)
                .endpoint("https://push.example/1")
                .p256dh("old-p256")
                .auth("old-auth")
                .build();

        PushSubscriptionRequest req = PushSubscriptionRequest.builder()
                .endpoint("https://push.example/1")
                .p256dh("new-p256")
                .auth("new-auth")
                .build();

        when(userRepository.findById(2L)).thenReturn(Optional.of(newUser));
        when(pushSubscriptionRepository.findByEndpoint("https://push.example/1")).thenReturn(Optional.of(existing));
        when(pushSubscriptionRepository.save(any(PushSubscription.class))).thenAnswer(inv -> inv.getArgument(0));

        PushSubscription saved = pushSubscriptionService.subscribe(2L, req);

        assertThat(saved.getId()).isEqualTo(5L);
        assertThat(saved.getUser()).isEqualTo(newUser);
        assertThat(saved.getP256dh()).isEqualTo("new-p256");
        assertThat(saved.getAuth()).isEqualTo("new-auth");
    }

    @Test
    void subscribe_missingFields_throwsBadRequest() {
        PushSubscriptionRequest req = PushSubscriptionRequest.builder()
                .endpoint(" ")
                .p256dh("key")
                .auth("auth")
                .build();

        assertThatThrownBy(() -> pushSubscriptionService.subscribe(1L, req))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode())
                        .isEqualTo(HttpStatus.BAD_REQUEST));
    }

    @Test
    void unsubscribe_deletesByEndpointAndUserId() {
        pushSubscriptionService.unsubscribe(1L, " https://push.example/1 ");

        verify(pushSubscriptionRepository).deleteByEndpointAndUser_Id("https://push.example/1", 1L);
    }
}
