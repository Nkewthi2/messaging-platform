package com.backend.messaging.service;

import java.time.Duration;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.stereotype.Service;

import com.backend.messaging.model.User;
import com.fasterxml.jackson.databind.ObjectMapper;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class JwtUserCacheService {

    private static final Logger log = LoggerFactory.getLogger(JwtUserCacheService.class);
    private static final String KEY_PREFIX = "jwt:user:";
    private static final Duration CACHE_TTL = Duration.ofMinutes(15);

    private final StringRedisTemplate redisTemplate;
    private final UserDetailsService userDetailsService;
    private final ObjectMapper objectMapper;

    public User loadUserByUsername(String username) {
        if (username == null || username.isBlank()) {
            return null;
        }

        String key = KEY_PREFIX + username;
        try {
            String cachedJson = redisTemplate.opsForValue().get(key);
            if (cachedJson != null && !cachedJson.isBlank()) {
                CachedAuthUser cached = objectMapper.readValue(cachedJson, CachedAuthUser.class);
                if (cached.getId() != null && cached.getUsername() != null) {
                    return User.builder()
                            .id(cached.getId())
                            .username(cached.getUsername())
                            .displayName(cached.getDisplayName())
                            .role(cached.getRole() != null ? cached.getRole() : "USER")
                            .password("")
                            .build();
                }
            }
        } catch (Exception ex) {
            log.warn("Redis unavailable while reading cached JWT user '{}': {}", username, ex.getMessage());
        }

        UserDetails loaded = userDetailsService.loadUserByUsername(username);
        User user = (User) loaded;

        try {
            CachedAuthUser payload = new CachedAuthUser(
                    user.getId(),
                    user.getUsername(),
                    user.getDisplayName(),
                    user.getRole()
            );
            redisTemplate.opsForValue().set(key, objectMapper.writeValueAsString(payload), CACHE_TTL);
        } catch (Exception ex) {
            log.warn("Redis unavailable while caching JWT user '{}': {}", username, ex.getMessage());
        }

        return user;
    }

    public void evict(String username) {
        if (username == null || username.isBlank()) {
            return;
        }
        try {
            redisTemplate.delete(KEY_PREFIX + username);
        } catch (Exception ex) {
            log.warn("Redis unavailable while evicting cached JWT user '{}': {}", username, ex.getMessage());
        }
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    private static class CachedAuthUser {
        private Long id;
        private String username;
        private String displayName;
        private String role;
    }
}
