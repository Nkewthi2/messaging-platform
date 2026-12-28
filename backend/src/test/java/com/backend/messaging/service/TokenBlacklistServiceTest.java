package com.backend.messaging.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Duration;
import java.util.Date;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;

@ExtendWith(MockitoExtension.class)
class TokenBlacklistServiceTest {

    @Mock
    private StringRedisTemplate redisTemplate;

    @Mock
    private ValueOperations<String, String> valueOperations;

    @InjectMocks
    private TokenBlacklistService tokenBlacklistService;

    @Test
    void revoke_validFutureExpiration_writesToRedisWithTtl() {
        when(redisTemplate.opsForValue()).thenReturn(valueOperations);
        Date future = new Date(System.currentTimeMillis() + 60_000);

        tokenBlacklistService.revoke("sample-jwt-token", future);

        verify(valueOperations).set(anyString(), eq("1"), any(Duration.class));
    }

    @Test
    void revoke_alreadyExpiredToken_doesNotWriteToRedis() {
        Date past = new Date(System.currentTimeMillis() - 10_000);

        tokenBlacklistService.revoke("expired-jwt", past);

        verify(redisTemplate, never()).opsForValue();
    }

    @Test
    void isRevoked_presentInRedis_returnsTrue() {
        when(redisTemplate.hasKey(anyString())).thenReturn(true);

        assertThat(tokenBlacklistService.isRevoked("sample-jwt-token")).isTrue();
    }

    @Test
    void revokeAndCheck_whenRedisUnavailable_usesInMemoryFallback() {
        when(redisTemplate.opsForValue()).thenReturn(valueOperations);
        doThrow(new RedisConnectionFailureException("Redis down"))
                .when(valueOperations).set(anyString(), eq("1"), any(Duration.class));
        when(redisTemplate.hasKey(anyString()))
                .thenThrow(new RedisConnectionFailureException("Redis down"));

        Date future = new Date(System.currentTimeMillis() + 60_000);
        tokenBlacklistService.revoke("fallback-token", future);

        assertThat(tokenBlacklistService.isRevoked("fallback-token")).isTrue();
        assertThat(tokenBlacklistService.isRevoked("other-token")).isFalse();
    }
}
