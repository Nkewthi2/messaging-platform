package com.backend.messaging.dto.push;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class PushSubscriptionRequest {
    private String endpoint;
    private String p256dh;
    private String auth;
    private String userAgent;
}
