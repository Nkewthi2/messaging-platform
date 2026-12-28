package com.backend.messaging;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import com.backend.messaging.repository.MessageRepository;

@SpringBootTest
@ActiveProfiles("test")
class MessagingApplicationTests {

    @MockitoBean
    private MessageRepository messageRepository;

    @MockitoBean
    private StringRedisTemplate stringRedisTemplate;

    @Test
    void contextLoads() {
    }
}
