package com.backend.messaging.config.websocket;

import java.util.Arrays;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.config.ChannelRegistration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.web.socket.config.annotation.EnableWebSocketMessageBroker;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;

import com.backend.messaging.model.User;
import com.backend.messaging.repository.ConversationMemberRepository;
import com.backend.messaging.service.JwtService;
import com.backend.messaging.service.JwtUserCacheService;
import com.backend.messaging.service.TokenBlacklistService;

import lombok.RequiredArgsConstructor;

@Configuration
@EnableWebSocketMessageBroker
@RequiredArgsConstructor
public class WebSocketConfig implements WebSocketMessageBrokerConfigurer {

    private static final String CONVERSATION_TOPIC_PREFIX = "/topic/conversations/";
    private static final String USER_TOPIC_PREFIX = "/topic/users/";
    private static final String USER_CONVERSATIONS_SUFFIX = "/conversations";
    private static final String USER_TYPING_SUFFIX = "/typing";
    private static final String USER_READ_SUFFIX = "/read";
    private static final String USER_PRESENCE_SUFFIX = "/presence";

    private final JwtService jwtService;
    private final TokenBlacklistService tokenBlacklistService;
    private final JwtUserCacheService jwtUserCacheService;
    private final ConversationMemberRepository conversationMemberRepository;

    @Value("${app.cors.allowed-origins:http://localhost,http://localhost:5173,http://127.0.0.1:5173}")
    private String allowedOrigins;

    @Override
    public void registerStompEndpoints(StompEndpointRegistry registry) {
        String[] origins = Arrays.stream(allowedOrigins.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .toArray(String[]::new);

        registry.addEndpoint("/ws")
                .setAllowedOriginPatterns(origins)
                .withSockJS();
    }

    @Override
    public void configureMessageBroker(MessageBrokerRegistry registry) {
        registry.setApplicationDestinationPrefixes("/app");
        registry.setUserDestinationPrefix("/user");
        registry.enableSimpleBroker("/topic", "/queue");
    }

    @Override
    public void configureClientInboundChannel(ChannelRegistration registration) {
        registration.interceptors(new ChannelInterceptor() {
            @Override
            public Message<?> preSend(Message<?> message, MessageChannel channel) {
                StompHeaderAccessor accessor =
                        MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
                if (accessor == null) {
                    return message;
                }

                if (StompCommand.CONNECT.equals(accessor.getCommand())) {
                    String authHeader = accessor.getFirstNativeHeader("Authorization");
                    if (authHeader == null || !authHeader.startsWith("Bearer ")) {
                        throw new AccessDeniedException("Missing Authorization header");
                    }

                    String jwt = authHeader.substring(7);
                    if (tokenBlacklistService.isRevoked(jwt)) {
                        throw new AccessDeniedException("Token has been revoked");
                    }

                    String username = jwtService.extractUsername(jwt);
                    if (username == null) {
                        throw new AccessDeniedException("Invalid token");
                    }

                    User userDetails = jwtUserCacheService.loadUserByUsername(username);
                    if (userDetails == null || !jwtService.isTokenValid(jwt, userDetails)) {
                        throw new AccessDeniedException("Invalid or expired token");
                    }

                    UsernamePasswordAuthenticationToken authToken =
                            new UsernamePasswordAuthenticationToken(
                                    userDetails,
                                    null,
                                    userDetails.getAuthorities()
                            );
                    accessor.setUser(authToken);
                } else if (StompCommand.SUBSCRIBE.equals(accessor.getCommand())) {
                    String destination = accessor.getDestination();
                    if (destination != null && destination.startsWith(CONVERSATION_TOPIC_PREFIX)) {
                        if (!(accessor.getUser() instanceof UsernamePasswordAuthenticationToken auth)
                                || !(auth.getPrincipal() instanceof User user)) {
                            throw new AccessDeniedException("Unauthenticated WebSocket subscription");
                        }
                        String rest = destination.substring(CONVERSATION_TOPIC_PREFIX.length());
                        String idPart = rest.contains("/") ? rest.substring(0, rest.indexOf('/')) : rest;
                        Long conversationId = Long.parseLong(idPart);
                        if (!conversationMemberRepository.existsByConversation_IdAndUser_Id(
                                conversationId, user.getId())) {
                            throw new AccessDeniedException("Not a member of this conversation");
                        }
                    } else if (destination != null
                            && destination.startsWith(USER_TOPIC_PREFIX)
                            && (destination.endsWith(USER_CONVERSATIONS_SUFFIX)
                                    || destination.endsWith(USER_TYPING_SUFFIX)
                                    || destination.endsWith(USER_READ_SUFFIX)
                                    || destination.endsWith(USER_PRESENCE_SUFFIX))) {
                        if (!(accessor.getUser() instanceof UsernamePasswordAuthenticationToken auth)
                                || !(auth.getPrincipal() instanceof User user)) {
                            throw new AccessDeniedException("Unauthenticated WebSocket subscription");
                        }
                        String suffix = destination.endsWith(USER_TYPING_SUFFIX)
                                ? USER_TYPING_SUFFIX
                                : destination.endsWith(USER_READ_SUFFIX)
                                        ? USER_READ_SUFFIX
                                        : destination.endsWith(USER_PRESENCE_SUFFIX)
                                                ? USER_PRESENCE_SUFFIX
                                                : USER_CONVERSATIONS_SUFFIX;
                        String idPart = destination.substring(
                                USER_TOPIC_PREFIX.length(),
                                destination.length() - suffix.length()
                        );
                        Long targetUserId = Long.parseLong(idPart);
                        if (!targetUserId.equals(user.getId())) {
                            throw new AccessDeniedException("Cannot subscribe to another user's topic");
                        }
                    }
                }

                return message;
            }
        });
    }
}
