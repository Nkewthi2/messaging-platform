package com.backend.messaging.service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.util.Date;
import java.util.HexFormat;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class TokenBlacklistService {

    private static final Logger log = LoggerFactory.getLogger(TokenBlacklistService.class);
    private static final String KEY_PREFIX = "jwt:blacklist:";

    private final StringRedisTemplate redisTemplate;
    private final Map<String, Date> fallbackBlacklist = new ConcurrentHashMap<>();

    public void revoke(String token, Date expiration) {
        if (token == null || token.isBlank() || expiration == null) {
            return;
        }
        long ttlMs = expiration.getTime() - System.currentTimeMillis();
        if (ttlMs <= 0) {
            return;
        }

        String hash = hashToken(token);
        try {
            redisTemplate.opsForValue().set(KEY_PREFIX + hash, "1", Duration.ofMillis(ttlMs));
        } catch (Exception ex) {
            log.warn("Redis unavailable while revoking token, using in-memory fallback: {}", ex.getMessage());
            fallbackBlacklist.put(hash, expiration);
        }
    }

    public boolean isRevoked(String token) {
        if (token == null || token.isBlank()) {
            return false;
        }

        String hash = hashToken(token);
        try {
            if (Boolean.TRUE.equals(redisTemplate.hasKey(KEY_PREFIX + hash))) {
                return true;
            }
        } catch (Exception ex) {
            log.warn("Redis unavailable while checking revoked token, checking fallback: {}", ex.getMessage());
        }

        Date expiration = fallbackBlacklist.get(hash);
        if (expiration == null) {
            return false;
        }
        if (expiration.before(new Date())) {
            fallbackBlacklist.remove(hash);
            return false;
        }
        return true;
    }

    @Scheduled(fixedDelay = 60_000)
    public void cleanupExpiredTokens() {
        Date now = new Date();
        fallbackBlacklist.entrySet().removeIf(entry -> entry.getValue() == null || entry.getValue().before(now));
    }

    private String hashToken(String token) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] bytes = digest.digest(token.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(bytes);
        } catch (NoSuchAlgorithmException e) {
            return token;
        }
    }
}
