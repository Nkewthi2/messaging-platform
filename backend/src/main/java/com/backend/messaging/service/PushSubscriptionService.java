package com.backend.messaging.service;

import java.time.Instant;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.backend.messaging.dto.push.PushSubscriptionRequest;
import com.backend.messaging.model.PushSubscription;
import com.backend.messaging.model.User;
import com.backend.messaging.repository.PushSubscriptionRepository;
import com.backend.messaging.repository.UserRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class PushSubscriptionService {
    private static final int MAX_USER_AGENT_LENGTH = 255;

    private final PushSubscriptionRepository pushSubscriptionRepository;
    private final UserRepository userRepository;

    @Transactional
    public PushSubscription subscribe(Long userId, PushSubscriptionRequest request) {
        if (userId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Unauthenticated");
        }
        if (request == null
                || isBlank(request.getEndpoint())
                || isBlank(request.getP256dh())
                || isBlank(request.getAuth())) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "endpoint, p256dh, and auth are required"
            );
        }

        String endpoint = request.getEndpoint().trim();
        String p256dh = request.getP256dh().trim();
        String auth = request.getAuth().trim();
        String userAgent = truncate(request.getUserAgent(), MAX_USER_AGENT_LENGTH);

        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));

        PushSubscription subscription = pushSubscriptionRepository.findByEndpoint(endpoint)
                .map(existing -> {
                    existing.setUser(user);
                    existing.setP256dh(p256dh);
                    existing.setAuth(auth);
                    existing.setUserAgent(userAgent);
                    existing.setLastUsedAt(Instant.now());
                    return existing;
                })
                .orElseGet(() -> PushSubscription.builder()
                        .user(user)
                        .endpoint(endpoint)
                        .p256dh(p256dh)
                        .auth(auth)
                        .userAgent(userAgent)
                        .createdAt(Instant.now())
                        .lastUsedAt(Instant.now())
                        .build());

        return pushSubscriptionRepository.save(subscription);
    }

    @Transactional
    public void unsubscribe(Long userId, String endpoint) {
        if (userId == null || isBlank(endpoint)) {
            return;
        }
        pushSubscriptionRepository.deleteByEndpointAndUser_Id(endpoint.trim(), userId);
    }

    private boolean isBlank(String value) {
        return value == null || value.trim().isEmpty();
    }

    private String truncate(String value, int maxLength) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        if (trimmed.isEmpty()) {
            return null;
        }
        return trimmed.length() > maxLength ? trimmed.substring(0, maxLength) : trimmed;
    }
}
