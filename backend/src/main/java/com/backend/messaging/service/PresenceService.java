package com.backend.messaging.service;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;

import com.backend.messaging.dto.users.PresenceEvent;
import com.backend.messaging.model.User;
import com.backend.messaging.repository.ConversationMemberRepository;
import com.backend.messaging.repository.UserRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class PresenceService {

    private static final Logger log = LoggerFactory.getLogger(PresenceService.class);
    private static final String ONLINE_USERS_KEY = "presence:online";
    private static final String USER_SESSIONS_PREFIX = "presence:sessions:";
    private static final String LAST_SEEN_PREFIX = "presence:last_seen:";
    private static final Duration SESSION_TTL = Duration.ofHours(2);
    private static final Duration LAST_SEEN_TTL = Duration.ofDays(30);
    public static final int MAX_PRESENCE_IDS = 100;

    private final StringRedisTemplate redisTemplate;
    private final SimpMessagingTemplate messagingTemplate;
    private final UserRepository userRepository;
    private final ConversationMemberRepository conversationMemberRepository;

    private final Map<String, Long> sessionToUser = new ConcurrentHashMap<>();
    private final Map<Long, Set<String>> fallbackSessions = new ConcurrentHashMap<>();
    private final Map<Long, Instant> fallbackLastSeen = new ConcurrentHashMap<>();

    public void userConnected(Long userId, String sessionId) {
        if (userId == null || sessionId == null || sessionId.isBlank()) {
            return;
        }

        sessionToUser.put(sessionId, userId);
        boolean becameOnline = false;

        try {
            String sessionsKey = USER_SESSIONS_PREFIX + userId;
            redisTemplate.opsForSet().add(sessionsKey, sessionId);
            redisTemplate.expire(sessionsKey, SESSION_TTL);
            Long added = redisTemplate.opsForSet().add(ONLINE_USERS_KEY, String.valueOf(userId));
            becameOnline = added != null && added > 0;
        } catch (Exception ex) {
            log.warn("Redis unavailable on userConnected for user {}: {}", userId, ex.getMessage());
            Set<String> sessions = fallbackSessions.computeIfAbsent(userId, k -> ConcurrentHashMap.newKeySet());
            becameOnline = sessions.isEmpty();
            sessions.add(sessionId);
        }

        if (becameOnline) {
            broadcastPresence(PresenceEvent.builder()
                    .userId(userId)
                    .online(true)
                    .lastSeen(null)
                    .build());
        }
    }

    public void userDisconnected(String sessionId) {
        if (sessionId == null || sessionId.isBlank()) {
            return;
        }

        Long userId = sessionToUser.remove(sessionId);
        if (userId == null) {
            return;
        }

        boolean becameOffline = false;
        Instant now = Instant.now();

        try {
            String sessionsKey = USER_SESSIONS_PREFIX + userId;
            redisTemplate.opsForSet().remove(sessionsKey, sessionId);
            Long remaining = redisTemplate.opsForSet().size(sessionsKey);
            if (remaining == null || remaining <= 0) {
                redisTemplate.delete(sessionsKey);
                redisTemplate.opsForSet().remove(ONLINE_USERS_KEY, String.valueOf(userId));
                redisTemplate.opsForValue().set(LAST_SEEN_PREFIX + userId, now.toString(), LAST_SEEN_TTL);
                becameOffline = true;
            }
        } catch (Exception ex) {
            log.warn("Redis unavailable on userDisconnected for user {}: {}", userId, ex.getMessage());
            Set<String> sessions = fallbackSessions.get(userId);
            if (sessions != null) {
                sessions.remove(sessionId);
                if (sessions.isEmpty()) {
                    fallbackSessions.remove(userId);
                    fallbackLastSeen.put(userId, now);
                    becameOffline = true;
                }
            }
        }

        if (becameOffline) {
            persistLastSeen(userId, now);
            broadcastPresence(PresenceEvent.builder()
                    .userId(userId)
                    .online(false)
                    .lastSeen(now)
                    .build());
        }
    }

    public List<PresenceEvent> getPresence(Long requesterUserId, List<Long> userIds) {
        if (requesterUserId == null || userIds == null || userIds.isEmpty()) {
            return Collections.emptyList();
        }

        List<Long> requestedIds = userIds.stream()
                .filter(id -> id != null && id > 0)
                .distinct()
                .limit(MAX_PRESENCE_IDS)
                .toList();

        if (requestedIds.isEmpty()) {
            return Collections.emptyList();
        }

        Set<Long> allowedIds = new HashSet<>(
                conversationMemberRepository.findSharedPeerUserIds(requesterUserId, requestedIds)
        );
        if (requestedIds.contains(requesterUserId)) {
            allowedIds.add(requesterUserId);
        }

        List<Long> uniqueIds = requestedIds.stream()
                .filter(allowedIds::contains)
                .toList();

        if (uniqueIds.isEmpty()) {
            return Collections.emptyList();
        }
        Set<Long> onlineSet = new HashSet<>();
        Map<Long, Instant> lastSeenMap = new HashMap<>();

        try {
            Set<String> rawOnline = redisTemplate.opsForSet().members(ONLINE_USERS_KEY);
            if (rawOnline != null) {
                for (String idStr : rawOnline) {
                    try {
                        onlineSet.add(Long.parseLong(idStr));
                    } catch (NumberFormatException ignored) {
                    }
                }
            }

            List<String> keys = uniqueIds.stream()
                    .filter(id -> !onlineSet.contains(id))
                    .map(id -> LAST_SEEN_PREFIX + id)
                    .toList();

            if (!keys.isEmpty()) {
                List<String> values = redisTemplate.opsForValue().multiGet(keys);
                if (values != null) {
                    int idx = 0;
                    for (Long id : uniqueIds) {
                        if (onlineSet.contains(id)) continue;
                        if (idx < values.size() && values.get(idx) != null) {
                            try {
                                lastSeenMap.put(id, Instant.parse(values.get(idx)));
                            } catch (Exception ignored) {
                            }
                        }
                        idx++;
                    }
                }
            }
        } catch (Exception ex) {
            log.warn("Redis unavailable while fetching presence, using fallback: {}", ex.getMessage());
            for (Long id : uniqueIds) {
                Set<String> sessions = fallbackSessions.get(id);
                if (sessions != null && !sessions.isEmpty()) {
                    onlineSet.add(id);
                } else if (fallbackLastSeen.containsKey(id)) {
                    lastSeenMap.put(id, fallbackLastSeen.get(id));
                }
            }
        }

        // Fill missing lastSeen from PostgreSQL for offline users
        List<Long> missingLastSeenIds = uniqueIds.stream()
                .filter(id -> !onlineSet.contains(id) && !lastSeenMap.containsKey(id))
                .toList();

        if (!missingLastSeenIds.isEmpty()) {
            for (User u : userRepository.findAllById(missingLastSeenIds)) {
                if (u.getLastSeen() != null) {
                    lastSeenMap.put(u.getId(), u.getLastSeen().toInstant(ZoneOffset.UTC));
                }
            }
        }

        List<PresenceEvent> result = new ArrayList<>(uniqueIds.size());
        for (Long id : uniqueIds) {
            boolean online = onlineSet.contains(id);
            result.add(PresenceEvent.builder()
                    .userId(id)
                    .online(online)
                    .lastSeen(online ? null : lastSeenMap.get(id))
                    .build());
        }
        return result;
    }

    private void persistLastSeen(Long userId, Instant now) {
        try {
            userRepository.findById(userId).ifPresent(user -> {
                user.setLastSeen(LocalDateTime.ofInstant(now, ZoneOffset.UTC));
                userRepository.save(user);
            });
        } catch (Exception ex) {
            log.warn("Failed to persist lastSeen for user {}: {}", userId, ex.getMessage());
        }
    }

    private void broadcastPresence(PresenceEvent event) {
        if (event == null || event.getUserId() == null) {
            return;
        }
        List<Long> peerIds = conversationMemberRepository.findAllPeerUserIds(event.getUserId());
        if (peerIds == null || peerIds.isEmpty()) {
            return;
        }
        for (Long peerId : peerIds) {
            if (peerId != null && !peerId.equals(event.getUserId())) {
                messagingTemplate.convertAndSend("/topic/users/" + peerId + "/presence", event);
            }
        }
    }
}
