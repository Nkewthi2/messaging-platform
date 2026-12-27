package com.backend.messaging.controller;

import java.security.Principal;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.messaging.handler.annotation.MessageExceptionHandler;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.stereotype.Controller;

import com.backend.messaging.dto.message.TypingEvent;
import com.backend.messaging.dto.message.WsSendMessageRequest;
import com.backend.messaging.model.User;
import com.backend.messaging.service.MessageService;

@Controller
public class MessageSocketController {
    private static final Logger log = LoggerFactory.getLogger(MessageSocketController.class);

    @Autowired
    MessageService messageService;

    @MessageMapping("/messages.send")
    public void send(WsSendMessageRequest request, Principal principal) {
        User user = extractUser(principal);
        messageService.create(
                request.getConversationId(),
                user.getId(),
                request.toSendMessageRequest()
        );
    }

    @MessageMapping("/messages.typing")
    public void typing(TypingEvent request, Principal principal) {
        if (request == null || request.getConversationId() == null) {
            return;
        }
        User user = extractUser(principal);
        messageService.broadcastTyping(
                request.getConversationId(),
                user.getId(),
                request.isTyping()
        );
    }

    private User extractUser(Principal principal) {
        if (!(principal instanceof UsernamePasswordAuthenticationToken auth)
                || !(auth.getPrincipal() instanceof User user)) {
            throw new AccessDeniedException("Unauthenticated WebSocket message");
        }
        return user;
    }

    @MessageExceptionHandler
    public void handleException(Throwable ex) {
        log.error("Error handling WebSocket message: {}", ex.getMessage(), ex);
    }
}
