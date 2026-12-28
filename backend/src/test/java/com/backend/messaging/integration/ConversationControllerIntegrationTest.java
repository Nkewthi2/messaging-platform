package com.backend.messaging.integration;

import static org.hamcrest.Matchers.hasSize;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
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
class ConversationControllerIntegrationTest {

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
    void conversationLifecycle_privateGroupDuplicateAndRenamePermissions() throws Exception {
        String suffix = String.valueOf(System.nanoTime());
        TestUser u1 = registerAndLogin("conv_u1_" + suffix);
        TestUser u2 = registerAndLogin("conv_u2_" + suffix);
        TestUser u3 = registerAndLogin("conv_u3_" + suffix);
        TestUser outsider = registerAndLogin("conv_out_" + suffix);

        // 1. Create PRIVATE 1-1 conversation -> 200
        MvcResult privateRes = mockMvc.perform(post("/api/conversation/create")
                        .header("Authorization", "Bearer " + u1.token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "type", "PRIVATE",
                                "memberIds", List.of(u2.id)
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.type").value("PRIVATE"))
                .andExpect(jsonPath("$.members", hasSize(2)))
                .andReturn();

        long privateConvId = objectMapper.readTree(privateRes.getResponse().getContentAsString())
                .get("id").asLong();

        // 2. Duplicate PRIVATE 1-1 conversation -> 409 Conflict
        mockMvc.perform(post("/api/conversation/create")
                        .header("Authorization", "Bearer " + u2.token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "type", "PRIVATE",
                                "memberIds", List.of(u1.id)
                        ))))
                .andExpect(status().isConflict());

        // 3. GROUP with < 3 total members -> 400 Bad Request
        mockMvc.perform(post("/api/conversation/create")
                        .header("Authorization", "Bearer " + u1.token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "type", "GROUP",
                                "memberIds", List.of(u2.id)
                        ))))
                .andExpect(status().isBadRequest());

        // 4. GROUP with 3 members -> 200 + default joined name
        mockMvc.perform(post("/api/conversation/create")
                        .header("Authorization", "Bearer " + u1.token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "type", "GROUP",
                                "memberIds", List.of(u2.id, u3.id)
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.type").value("GROUP"))
                .andExpect(jsonPath("$.members", hasSize(3)))
                .andExpect(jsonPath("$.name").value(u1.username + ", " + u2.username + ", " + u3.username));

        // 5. Rename conversation by member -> 200
        mockMvc.perform(put("/api/conversation/" + privateConvId + "/name")
                        .header("Authorization", "Bearer " + u1.token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("name", "Best Friends"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Best Friends"));

        // 6. Rename conversation by non-member -> 403 Forbidden
        mockMvc.perform(put("/api/conversation/" + privateConvId + "/name")
                        .header("Authorization", "Bearer " + outsider.token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("name", "Hacked"))))
                .andExpect(status().isForbidden());

        // 7. List conversations for u1 -> 2 conversations
        mockMvc.perform(get("/api/conversation")
                        .header("Authorization", "Bearer " + u1.token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)));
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
        return new TestUser(meNode.get("id").asLong(), username, token);
    }

    private record TestUser(Long id, String username, String token) {}
}
