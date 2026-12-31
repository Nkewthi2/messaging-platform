package com.backend.messaging.integration;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasSize;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import java.util.stream.LongStream;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import com.backend.messaging.repository.MessageRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = {
        "app.ratelimit.enabled=true",
        "app.ratelimit.auth-per-minute=100",
        "app.ratelimit.presence-per-minute=3"
})
class PresenceSecurityIntegrationTest {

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
        when(stringRedisTemplate.opsForValue()).thenThrow(new RedisConnectionFailureException("Test fallback"));
        when(stringRedisTemplate.hasKey(anyString())).thenThrow(new RedisConnectionFailureException("Test fallback"));
        when(stringRedisTemplate.delete(anyString())).thenThrow(new RedisConnectionFailureException("Test fallback"));
        when(stringRedisTemplate.opsForSet()).thenThrow(new RedisConnectionFailureException("Test fallback"));
        when(stringRedisTemplate.expire(anyString(), any())).thenThrow(new RedisConnectionFailureException("Test fallback"));
    }

    @Test
    void presenceSecurity_blocksUnauthenticated_filtersIdor_capsDosIds_andEnforcesRateLimit() throws Exception {
        String suffix = String.valueOf(System.nanoTime());
        TestUser attacker = registerAndLogin("sec_atk_" + suffix);
        TestUser friend = registerAndLogin("sec_frd_" + suffix);
        TestUser stranger = registerAndLogin("sec_str_" + suffix);

        // attacker only shares a conversation with friend (NOT stranger)
        mockMvc.perform(post("/api/conversation/create")
                        .header("Authorization", "Bearer " + attacker.token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "type", "PRIVATE",
                                "memberIds", List.of(friend.id)
                        ))))
                .andExpect(status().isOk());

        // 1. Unauthenticated request -> 401 Unauthorized
        mockMvc.perform(get("/api/users/presence").param("ids", String.valueOf(friend.id)))
                .andExpect(status().isUnauthorized());

        // 2. IDOR attempt: requesting friend + stranger -> only friend is returned, stranger is blocked
        mockMvc.perform(get("/api/users/presence")
                        .header("Authorization", "Bearer " + attacker.token)
                        .param("ids", friend.id + "," + stranger.id))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].userId").value(friend.id));

        // 3. DoS attempt: sending 200 ids -> safely capped, still only returns authorized ids (friend + self)
        String hugeIds = LongStream.rangeClosed(1, 200)
                .mapToObj(String::valueOf)
                .collect(Collectors.joining(","));
        mockMvc.perform(get("/api/users/presence")
                        .header("Authorization", "Bearer " + attacker.token)
                        .param("ids", hugeIds))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].userId", contains((int) attacker.id, (int) friend.id)));

        // 4. Rate-limit flood: 3rd request passes (limit=3), 4th request is blocked with 429 Too Many Requests
        mockMvc.perform(get("/api/users/presence")
                        .header("Authorization", "Bearer " + attacker.token)
                        .param("ids", String.valueOf(friend.id)))
                .andExpect(status().isOk())
                .andExpect(header().string("X-RateLimit-Remaining", "0"));

        mockMvc.perform(get("/api/users/presence")
                        .header("Authorization", "Bearer " + attacker.token)
                        .param("ids", String.valueOf(friend.id)))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().exists("Retry-After"))
                .andExpect(jsonPath("$.status").value(429));
    }

    private TestUser registerAndLogin(String username) throws Exception {
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "username", username,
                                "password", "password123"
                        ))))
                .andExpect(status().isOk());

        MvcResult loginRes = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "username", username,
                                "password", "password123"
                        ))))
                .andExpect(status().isOk())
                .andReturn();

        String token = objectMapper.readTree(loginRes.getResponse().getContentAsString())
                .get("accessToken").asText();

        MvcResult meRes = mockMvc.perform(get("/api/users/me")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn();

        JsonNode meNode = objectMapper.readTree(meRes.getResponse().getContentAsString());
        return new TestUser(meNode.get("id").asLong(), token);
    }

    private record TestUser(long id, String token) {}
}
