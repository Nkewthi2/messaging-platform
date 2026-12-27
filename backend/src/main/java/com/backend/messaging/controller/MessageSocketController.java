package com.backend.messaging.controller;

import java.security.Principal;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.stereotype.Controller;

import com.backend.messaging.dto.message.WsSendMessageRequest;
import com.backend.messaging.model.User;
import com.backend.messaging.service.MessageService;

@Controller
public class MessageSocketController {
    @Autowired
    MessageService messageService;

    @MessageMapping("/messages.send")
    public void send(WsSendMessageRequest request, Principal principal) {
        if (!(principal instanceof UsernamePasswordAuthenticationToken auth)
                || !(auth.getPrincipal() instanceof User user)) {
            throw new AccessDeniedException("Unauthenticated WebSocket message");
        }
        messageService.create(
                request.getConversationId(),
                user.getId(),
                request.toSendMessageRequest()
        );
    }
}
