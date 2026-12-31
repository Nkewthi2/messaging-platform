package com.backend.messaging.config.security;

import java.io.IOException;
import java.nio.charset.StandardCharsets;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import com.backend.messaging.model.User;
import com.backend.messaging.service.RateLimitService;
import com.backend.messaging.service.RateLimitService.RateLimitResult;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;

@Component
@RequiredArgsConstructor
public class RateLimitFilter extends OncePerRequestFilter {

    private final RateLimitService rateLimitService;

    @Value("${app.ratelimit.enabled:true}")
    private boolean enabled;

    @Value("${app.ratelimit.auth-per-minute:10}")
    private long authPerMinute;

    @Value("${app.ratelimit.messages-per-minute:60}")
    private long messagesPerMinute;

    @Value("${app.ratelimit.search-per-minute:30}")
    private long searchPerMinute;

    @Value("${app.ratelimit.presence-per-minute:60}")
    private long presencePerMinute;

    private record Rule(String bucket, long limit, long windowSeconds, boolean useUserId) {}

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        if (!enabled || HttpMethod.OPTIONS.matches(request.getMethod())) {
            filterChain.doFilter(request, response);
            return;
        }

        Rule rule = matchRule(request.getMethod(), request.getRequestURI());
        if (rule == null) {
            filterChain.doFilter(request, response);
            return;
        }

        String subjectKey = resolveSubjectKey(request, rule.useUserId());
        RateLimitResult result = rateLimitService.tryConsume(
                rule.bucket(),
                subjectKey,
                rule.limit(),
                rule.windowSeconds()
        );

        response.setHeader("X-RateLimit-Limit", String.valueOf(result.limit()));
        response.setHeader("X-RateLimit-Remaining", String.valueOf(result.remaining()));

        if (!result.allowed()) {
            response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
            response.setHeader("Retry-After", String.valueOf(result.retryAfterSeconds()));
            response.setCharacterEncoding(StandardCharsets.UTF_8.name());
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            String body = String.format(
                    "{\"status\":429,\"error\":\"Too Many Requests\",\"message\":\"Too many requests. Please try again later.\",\"retryAfterSeconds\":%d}",
                    result.retryAfterSeconds()
            );
            response.getWriter().write(body);
            return;
        }

        filterChain.doFilter(request, response);
    }

    private Rule matchRule(String method, String uri) {
        if (uri == null || method == null) {
            if (HttpMethod.GET.matches(method) && "/api/users/presence".equals(uri)) {
            return new Rule("presence", presencePerMinute, 60, true);
        }

        return null;
        }

        if (HttpMethod.POST.matches(method)
                && ("/api/auth/login".equals(uri) || "/api/auth/register".equals(uri))) {
            return new Rule("auth", authPerMinute, 60, false);
        }

        if (HttpMethod.POST.matches(method)
                && uri.startsWith("/api/conversations/")
                && uri.endsWith("/messages")) {
            return new Rule("messages", messagesPerMinute, 60, true);
        }

        if (HttpMethod.GET.matches(method)
                && ("/api/conversation/search".equals(uri)
                        || "/api/users/search".equals(uri)
                        || (uri.startsWith("/api/conversations/") && uri.endsWith("/messages/search")))) {
            return new Rule("search", searchPerMinute, 60, true);
        }

        if (HttpMethod.GET.matches(method) && "/api/users/presence".equals(uri)) {
            return new Rule("presence", presencePerMinute, 60, true);
        }

        return null;
    }

    private String resolveSubjectKey(HttpServletRequest request, boolean preferUserId) {
        if (preferUserId) {
            Authentication auth = SecurityContextHolder.getContext().getAuthentication();
            if (auth != null && auth.getPrincipal() instanceof User user && user.getId() != null) {
                return "user:" + user.getId();
            }
        }
        return "ip:" + extractClientIp(request);
    }

    private String extractClientIp(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            String first = forwarded.split(",")[0].trim();
            if (!first.isEmpty()) {
                return first;
            }
        }
        String realIp = request.getHeader("X-Real-IP");
        if (realIp != null && !realIp.isBlank()) {
            return realIp.trim();
        }
        String remote = request.getRemoteAddr();
        return (remote == null || remote.isBlank()) ? "unknown" : remote;
    }
}
