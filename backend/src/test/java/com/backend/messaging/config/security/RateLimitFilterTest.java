package com.backend.messaging.config.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.util.ReflectionTestUtils;

import com.backend.messaging.model.User;
import com.backend.messaging.service.RateLimitService;
import com.backend.messaging.service.RateLimitService.RateLimitResult;

@ExtendWith(MockitoExtension.class)
class RateLimitFilterTest {

    @Mock
    private RateLimitService rateLimitService;

    private RateLimitFilter filter;

    @BeforeEach
    void setUp() {
        filter = new RateLimitFilter(rateLimitService);
        ReflectionTestUtils.setField(filter, "enabled", true);
        ReflectionTestUtils.setField(filter, "authPerMinute", 10L);
        ReflectionTestUtils.setField(filter, "messagesPerMinute", 60L);
        ReflectionTestUtils.setField(filter, "searchPerMinute", 30L);
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void loginExceedsLimit_returns429WithRetryAfterHeader() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/auth/login");
        request.addHeader("X-Forwarded-For", "203.0.113.5, 10.0.0.1");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        when(rateLimitService.tryConsume("auth", "ip:203.0.113.5", 10L, 60L))
                .thenReturn(new RateLimitResult(false, 10L, 0L, 42L));

        filter.doFilter(request, response, chain);

        assertThat(response.getStatus()).isEqualTo(429);
        assertThat(response.getHeader("X-RateLimit-Limit")).isEqualTo("10");
        assertThat(response.getHeader("X-RateLimit-Remaining")).isEqualTo("0");
        assertThat(response.getHeader("Retry-After")).isEqualTo("42");
        assertThat(response.getContentAsString()).contains("Too Many Requests");
    }

    @Test
    void sendMessage_usesAuthenticatedUserIdAndPassesWhenAllowed() throws Exception {
        User alice = User.builder().id(7L).username("alice").role("USER").build();
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(alice, null, alice.getAuthorities())
        );

        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/conversations/10/messages");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        when(rateLimitService.tryConsume("messages", "user:7", 60L, 60L))
                .thenReturn(new RateLimitResult(true, 60L, 59L, 0L));

        filter.doFilter(request, response, chain);

        assertThat(response.getStatus()).isEqualTo(200);
        assertThat(response.getHeader("X-RateLimit-Limit")).isEqualTo("60");
        assertThat(response.getHeader("X-RateLimit-Remaining")).isEqualTo("59");
        verify(rateLimitService).tryConsume("messages", "user:7", 60L, 60L);
    }

    @Test
    void searchEndpoint_rateLimitsByAuthenticatedUserId() throws Exception {
        User alice = User.builder().id(7L).username("alice").role("USER").build();
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(alice, null, alice.getAuthorities())
        );

        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/conversation/search");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        when(rateLimitService.tryConsume("search", "user:7", 30L, 60L))
                .thenReturn(new RateLimitResult(false, 30L, 0L, 18L));

        filter.doFilter(request, response, chain);

        assertThat(response.getStatus()).isEqualTo(429);
        assertThat(response.getHeader("Retry-After")).isEqualTo("18");
    }
}
