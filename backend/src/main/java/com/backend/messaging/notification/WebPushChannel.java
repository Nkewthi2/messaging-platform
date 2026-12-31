package com.backend.messaging.notification;

import java.security.Security;
import java.time.Instant;
import java.util.Collection;
import java.util.List;

import org.apache.http.HttpResponse;
import org.bouncycastle.jce.provider.BouncyCastleProvider;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import com.backend.messaging.model.PushSubscription;
import com.backend.messaging.repository.PushSubscriptionRepository;
import com.fasterxml.jackson.databind.ObjectMapper;

import jakarta.annotation.PostConstruct;
import nl.martijndwars.webpush.Notification;
import nl.martijndwars.webpush.PushService;

@Component
public class WebPushChannel implements NotificationChannel {
    private static final Logger log = LoggerFactory.getLogger(WebPushChannel.class);

    private final PushSubscriptionRepository pushSubscriptionRepository;
    private final ObjectMapper objectMapper;

    @Value("${app.push.vapid.public-key:}")
    private String vapidPublicKey;

    @Value("${app.push.vapid.private-key:}")
    private String vapidPrivateKey;

    @Value("${app.push.vapid.subject:mailto:admin@convo.local}")
    private String vapidSubject;

    private PushService pushService;
    private boolean enabled;

    public WebPushChannel(
            PushSubscriptionRepository pushSubscriptionRepository,
            ObjectMapper objectMapper
    ) {
        this.pushSubscriptionRepository = pushSubscriptionRepository;
        this.objectMapper = objectMapper;
    }

    @PostConstruct
    void init() {
        String pub = vapidPublicKey == null ? "" : vapidPublicKey.trim();
        String priv = vapidPrivateKey == null ? "" : vapidPrivateKey.trim();
        String subj = vapidSubject == null ? "" : vapidSubject.trim();

        if (pub.isEmpty() || priv.isEmpty()) {
            this.enabled = false;
            log.info("Web Push (VAPID) is disabled because VAPID keys are not configured.");
            return;
        }

        try {
            if (Security.getProvider(BouncyCastleProvider.PROVIDER_NAME) == null) {
                Security.addProvider(new BouncyCastleProvider());
            }
            this.pushService = new PushService(pub, priv, subj.isEmpty() ? "mailto:admin@convo.local" : subj);
            this.enabled = true;
            log.info("Web Push (VAPID) channel initialized successfully.");
        } catch (Exception ex) {
            this.enabled = false;
            log.error("Failed to initialize Web Push (VAPID) channel: {}", ex.getMessage());
        }
    }

    @Override
    public String channelName() {
        return "web-push";
    }

    @Override
    public boolean isEnabled() {
        return enabled && pushService != null;
    }

    public String getVapidPublicKey() {
        return vapidPublicKey == null ? "" : vapidPublicKey.trim();
    }

    // Package-private setter for unit testing
    void configureForTest(PushService pushService, boolean enabled) {
        if (Security.getProvider(BouncyCastleProvider.PROVIDER_NAME) == null) {
            Security.addProvider(new BouncyCastleProvider());
        }
        this.pushService = pushService;
        this.enabled = enabled;
    }

    @Override
    public void send(Collection<Long> recipientUserIds, NotificationPayload payload) {
        if (!isEnabled() || recipientUserIds == null || recipientUserIds.isEmpty() || payload == null) {
            return;
        }

        List<PushSubscription> subscriptions = pushSubscriptionRepository.findByUser_IdIn(recipientUserIds);
        if (subscriptions.isEmpty()) {
            return;
        }

        byte[] payloadBytes;
        try {
            payloadBytes = objectMapper.writeValueAsBytes(payload);
        } catch (Exception ex) {
            log.error("Failed to serialize NotificationPayload: {}", ex.getMessage());
            return;
        }

        for (PushSubscription sub : subscriptions) {
            try {
                Notification notification = new Notification(
                        sub.getEndpoint(),
                        sub.getP256dh(),
                        sub.getAuth(),
                        payloadBytes
                );
                HttpResponse response = pushService.send(notification);
                int status = response != null && response.getStatusLine() != null
                        ? response.getStatusLine().getStatusCode()
                        : 0;

                if (status == 404 || status == 410) {
                    log.info("Removing expired push subscription id={} (HTTP {})", sub.getId(), status);
                    pushSubscriptionRepository.deleteById(sub.getId());
                } else if (status >= 200 && status < 300) {
                    sub.setLastUsedAt(Instant.now());
                    pushSubscriptionRepository.save(sub);
                } else if (status > 0) {
                    log.warn("Web Push delivery returned HTTP {} for subscription id={}", status, sub.getId());
                }
            } catch (Exception ex) {
                log.warn("Failed to deliver Web Push to subscription id={}: {}", sub.getId(), ex.getMessage());
            }
        }
    }
}
