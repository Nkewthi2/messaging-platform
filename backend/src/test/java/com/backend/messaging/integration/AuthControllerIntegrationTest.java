package com.backend.messaging.integration;

import static org.hamcrest.Matchers.greaterThanOrEqualTo;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.notNullValue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.Map;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import com.backend.messaging.repository.MessageRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AuthControllerIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @MockitoBean
    private MessageRepository messageRepository;

    @MockitoBean
    private StringRedisTemplate stringRedisTemplate;

    @BeforeEach
    void configureRedisFallback() {
        // Trigger clean in-memory fallback in TokenBlacklistService and DB fallback in JwtUserCacheService
        when(stringRedisTemplate.opsForValue()).thenThrow(new RedisConnectionFailureException("Test fallback"));
        when(stringRedisTemplate.hasKey(anyString())).thenThrow(new RedisConnectionFailureException("Test fallback"));
        when(stringRedisTemplate.delete(anyString())).thenThrow(new RedisConnectionFailureException("Test fallback"));
        when(stringRedisTemplate.opsForSet()).thenThrow(new RedisConnectionFailureException("Test fallback"));
        when(stringRedisTemplate.expire(anyString(), any())).thenThrow(new RedisConnectionFailureException("Test fallback"));
    }

    @Test
    void unauthenticatedAndInvalidToken_return401Unauthorized() throws Exception {
        mockMvc.perform(get("/api/users/me"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/users/me")
                        .header("Authorization", "Bearer invalid.jwt.token"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void fullAuthLifecycle_registerLoginChangePasswordLogoutAndAdminAuditLogs() throws Exception {
        String username = "it_user_" + System.nanoTime();

        // 1. Register success
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "username", username,
                                "password", "password123"
                        ))))
                .andExpect(status().isOk());

        // 2. Duplicate register -> 409 Conflict
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "username", username,
                                "password", "password123"
                        ))))
                .andExpect(status().isConflict());

        // 3. Login wrong password -> 401
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "username", username,
                                "password", "wrongpass"
                        ))))
                .andExpect(status().isUnauthorized());

        // 4. Login success -> 200 + JWT
        MvcResult loginResult = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "username", username,
                                "password", "password123"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken", notNullValue()))
                .andReturn();

        String token1 = extractToken(loginResult);

        // 5. Authenticated /users/me -> 200
        mockMvc.perform(get("/api/users/me")
                        .header("Authorization", "Bearer " + token1))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value(username))
                .andExpect(jsonPath("$.role").value("USER"));

        // 6. Normal USER cannot access /api/admin/audit-logs -> 403
        mockMvc.perform(get("/api/admin/audit-logs")
                        .header("Authorization", "Bearer " + token1))
                .andExpect(status().isForbidden());

        // 7. Change password -> 200 + fresh token
        MvcResult changePwdResult = mockMvc.perform(post("/api/auth/change-password")
                        .header("Authorization", "Bearer " + token1)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "currentPassword", "password123",
                                "newPassword", "newpassword456"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken", notNullValue()))
                .andReturn();

        String token2 = extractToken(changePwdResult);

        // 8. Old token revoked -> 401, new token valid -> 200
        mockMvc.perform(get("/api/users/me")
                        .header("Authorization", "Bearer " + token1))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/users/me")
                        .header("Authorization", "Bearer " + token2))
                .andExpect(status().isOk());

        // 9. Logout -> 204, then token2 rejected -> 401
        mockMvc.perform(post("/api/auth/logout")
                        .header("Authorization", "Bearer " + token2))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/users/me")
                        .header("Authorization", "Bearer " + token2))
                .andExpect(status().isUnauthorized());

        // 10. Default seeded ADMIN can read audit logs for this user
        MvcResult adminLogin = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "username", "admin",
                                "password", "admin123"
                        ))))
                .andExpect(status().isOk())
                .andReturn();

        String adminToken = extractToken(adminLogin);

        mockMvc.perform(get("/api/admin/audit-logs")
                        .param("username", username)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements", greaterThanOrEqualTo(6)))
                .andExpect(jsonPath("$.items[*].action", hasItem("REGISTER_SUCCESS")))
                .andExpect(jsonPath("$.items[*].action", hasItem("LOGIN_FAILED")))
                .andExpect(jsonPath("$.items[*].action", hasItem("LOGIN_SUCCESS")))
                .andExpect(jsonPath("$.items[*].action", hasItem("PASSWORD_CHANGED")))
                .andExpect(jsonPath("$.items[*].action", hasItem("TOKEN_REVOKED")));
    }

    private String extractToken(MvcResult result) throws Exception {
        JsonNode node = objectMapper.readTree(result.getResponse().getContentAsString());
        return node.get("accessToken").asText();
    }
}
