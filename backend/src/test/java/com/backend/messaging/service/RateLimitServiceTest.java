package com.backend.messaging.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Duration;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;

import com.backend.messaging.service.RateLimitService.RateLimitResult;

@ExtendWith(MockitoExtension.class)
class RateLimitServiceTest {

    @Mock
    private StringRedisTemplate redisTemplate;

    @Mock
    private ValueOperations<String, String> valueOperations;

    @InjectMocks
    private RateLimitService rateLimitService;

    @Test
    void tryConsume_redisWithinLimit_allowsAndSetsExpireOnFirstHit() {
        when(redisTemplate.opsForValue()).thenReturn(valueOperations);
        when(valueOperations.increment("ratelimit:auth:ip:1.2.3.4")).thenReturn(1L);
        when(redisTemplate.getExpire("ratelimit:auth:ip:1.2.3.4")).thenReturn(60L);

        RateLimitResult result = rateLimitService.tryConsume("auth", "ip:1.2.3.4", 5, 60);

        assertThat(result.allowed()).isTrue();
        assertThat(result.limit()).isEqualTo(5);
        assertThat(result.remaining()).isEqualTo(4);
        assertThat(result.retryAfterSeconds()).isZero();
        verify(redisTemplate).expire(eq("ratelimit:auth:ip:1.2.3.4"), eq(Duration.ofSeconds(60)));
    }

    @Test
    void tryConsume_redisExceedsLimit_blocksWithRetryAfter() {
        when(redisTemplate.opsForValue()).thenReturn(valueOperations);
        when(valueOperations.increment("ratelimit:messages:user:7")).thenReturn(61L);
        when(redisTemplate.getExpire("ratelimit:messages:user:7")).thenReturn(25L);

        RateLimitResult result = rateLimitService.tryConsume("messages", "user:7", 60, 60);

        assertThat(result.allowed()).isFalse();
        assertThat(result.remaining()).isZero();
        assertThat(result.retryAfterSeconds()).isEqualTo(25L);
    }

    @Test
    void tryConsume_redisUnavailable_usesInMemoryFallbackAndBlocksAfterLimit() {
        when(redisTemplate.opsForValue()).thenThrow(new RuntimeException("Redis down"));

        RateLimitResult r1 = rateLimitService.tryConsume("search", "user:99", 2, 60);
        RateLimitResult r2 = rateLimitService.tryConsume("search", "user:99", 2, 60);
        RateLimitResult r3 = rateLimitService.tryConsume("search", "user:99", 2, 60);
        RateLimitResult otherUser = rateLimitService.tryConsume("search", "user:100", 2, 60);

        assertThat(r1.allowed()).isTrue();
        assertThat(r1.remaining()).isEqualTo(1);
        assertThat(r2.allowed()).isTrue();
        assertThat(r2.remaining()).isZero();
        assertThat(r3.allowed()).isFalse();
        assertThat(r3.retryAfterSeconds()).isGreaterThanOrEqualTo(1);
        assertThat(otherUser.allowed()).isTrue();
    }
}
