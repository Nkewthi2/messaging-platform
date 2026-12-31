package com.backend.messaging.controller;

import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.backend.messaging.dto.push.PushSubscriptionRequest;
import com.backend.messaging.dto.push.VapidPublicKeyResponse;
import com.backend.messaging.model.User;
import com.backend.messaging.notification.WebPushChannel;
import com.backend.messaging.service.PushSubscriptionService;

import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/push")
@RequiredArgsConstructor
public class PushSubscriptionController {

    private final PushSubscriptionService pushSubscriptionService;
    private final WebPushChannel webPushChannel;

    @GetMapping("/vapid-public-key")
    public ResponseEntity<VapidPublicKeyResponse> getVapidPublicKey() {
        boolean enabled = webPushChannel.isEnabled();
        return ResponseEntity.ok(
                VapidPublicKeyResponse.builder()
                        .enabled(enabled)
                        .publicKey(enabled ? webPushChannel.getVapidPublicKey() : "")
                        .build()
        );
    }

    @PostMapping("/subscribe")
    public ResponseEntity<Map<String, String>> subscribe(
            @AuthenticationPrincipal User user,
            @RequestBody PushSubscriptionRequest request,
            @RequestHeader(value = "User-Agent", required = false) String userAgent
    ) {
        if (request != null && (request.getUserAgent() == null || request.getUserAgent().isBlank())) {
            request.setUserAgent(userAgent);
        }
        pushSubscriptionService.subscribe(user.getId(), request);
        return ResponseEntity.ok(Map.of("status", "subscribed"));
    }

    @DeleteMapping("/unsubscribe")
    public ResponseEntity<Map<String, String>> unsubscribe(
            @AuthenticationPrincipal User user,
            @RequestParam(value = "endpoint", required = false) String endpointParam,
            @RequestBody(required = false) Map<String, String> body
    ) {
        String endpoint = endpointParam != null && !endpointParam.isBlank()
                ? endpointParam
                : (body != null ? body.get("endpoint") : null);
        pushSubscriptionService.unsubscribe(user.getId(), endpoint);
        return ResponseEntity.ok(Map.of("status", "unsubscribed"));
    }
}
