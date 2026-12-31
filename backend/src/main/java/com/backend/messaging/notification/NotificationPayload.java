package com.backend.messaging.notification;

import java.util.Collections;
import java.util.Map;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class NotificationPayload {
    private NotificationType type;
    private String title;
    private String body;
    @Builder.Default
    private String icon = "/favicon.svg";
    @Builder.Default
    private String badge = "/favicon.svg";
    private String tag;
    private String url;
    @Builder.Default
    private Map<String, Object> data = Collections.emptyMap();
}
