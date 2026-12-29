package com.backend.messaging.service;

import java.time.Duration;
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
public class RateLimitService {

    private static final Logger log = LoggerFactory.getLogger(RateLimitService.class);
    private static final String KEY_PREFIX = "ratelimit:";

    private final StringRedisTemplate redisTemplate;
    private final Map<String, FallbackWindow> fallbackCounters = new ConcurrentHashMap<>();

    public record RateLimitResult(
            boolean allowed,
            long limit,
            long remaining,
            long retryAfterSeconds
    ) {}

    private static final class FallbackWindow {
        long count;
        long expiresAtMs;

        FallbackWindow(long count, long expiresAtMs) {
            this.count = count;
            this.expiresAtMs = expiresAtMs;
        }
    }

    public RateLimitResult tryConsume(String bucket, String subjectKey, long limit, long windowSeconds) {
        if (limit <= 0 || windowSeconds <= 0) {
            return new RateLimitResult(true, limit, limit, 0);
        }

        String redisKey = KEY_PREFIX + bucket + ":" + subjectKey;

        try {
            Long count = redisTemplate.opsForValue().increment(redisKey);
            if (count == null) {
                return consumeFallback(redisKey, limit, windowSeconds);
            }

            if (count == 1L) {
                redisTemplate.expire(redisKey, Duration.ofSeconds(windowSeconds));
            }

            Long ttl = redisTemplate.getExpire(redisKey);
            if (ttl == null || ttl < 0) {
                redisTemplate.expire(redisKey, Duration.ofSeconds(windowSeconds));
                ttl = windowSeconds;
            }

            if (count <= limit) {
                return new RateLimitResult(true, limit, Math.max(0, limit - count), 0);
            }
            return new RateLimitResult(false, limit, 0, Math.max(1, ttl));
        } catch (Exception ex) {
            log.warn("Redis unavailable for rate limiting [{}], using in-memory fallback: {}", bucket, ex.getMessage());
            return consumeFallback(redisKey, limit, windowSeconds);
        }
    }

    private RateLimitResult consumeFallback(String key, long limit, long windowSeconds) {
        long now = System.currentTimeMillis();
        long windowMs = windowSeconds * 1000L;

        FallbackWindow window = fallbackCounters.compute(key, (k, existing) -> {
            if (existing == null || existing.expiresAtMs <= now) {
                return new FallbackWindow(1L, now + windowMs);
            }
            existing.count += 1L;
            return existing;
        });

        if (window.count <= limit) {
            return new RateLimitResult(true, limit, Math.max(0, limit - window.count), 0);
        }

        long retryAfter = Math.max(1L, (long) Math.ceil((window.expiresAtMs - now) / 1000.0));
        return new RateLimitResult(false, limit, 0, retryAfter);
    }

    @Scheduled(fixedDelay = 60_000)
    public void cleanupExpiredFallbackWindows() {
        long now = System.currentTimeMillis();
        fallbackCounters.entrySet().removeIf(entry -> entry.getValue() == null || entry.getValue().expiresAtMs <= now);
    }
}
