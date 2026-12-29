package com.backend.messaging.controller;

import java.time.Instant;
import java.util.Collections;
import java.util.List;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import com.backend.messaging.dto.message.MessageDto;
import com.backend.messaging.dto.message.MessagePageDto;
import com.backend.messaging.dto.message.MessageReactionEvent;
import com.backend.messaging.dto.message.MessageReactionRequest;
import com.backend.messaging.dto.message.MessageReadEvent;
import com.backend.messaging.dto.message.SendMessageRequest;
import com.backend.messaging.model.Message;
import com.backend.messaging.model.User;
import com.backend.messaging.service.MessageService;

@RestController
@RequestMapping("/api/conversations/{conversationId}/messages")
public class MessageController {
    @Autowired
    MessageService messageService;

    @PostMapping
    public MessageDto create(
            @PathVariable Long conversationId,
            @RequestBody SendMessageRequest request,
            Authentication authentication
    ) {
        User user = extractUser(authentication);
        Message saved = messageService.create(conversationId, user.getId(), request);
        return MessageDto.from(saved, Collections.emptyList());
    }

    @GetMapping
    public MessagePageDto list(
            @PathVariable Long conversationId,
            @RequestParam(required = false) Instant before,
            @RequestParam(defaultValue = "30") Integer limit,
            Authentication authentication
    ) {
        User user = extractUser(authentication);
        return messageService.getByConversation(conversationId, user.getId(), before, limit);
    }

    @GetMapping("/search")
    public List<MessageDto> search(
            @PathVariable Long conversationId,
            @RequestParam(name = "q", defaultValue = "") String query,
            @RequestParam(defaultValue = "50") Integer limit,
            Authentication authentication
    ) {
        User user = extractUser(authentication);
        return messageService.searchInConversation(conversationId, user.getId(), query, limit);
    }

    @PostMapping("/read")
    public ResponseEntity<MessageReadEvent> markAsRead(
            @PathVariable Long conversationId,
            Authentication authentication
    ) {
        User user = extractUser(authentication);
        MessageReadEvent event = messageService.markConversationAsRead(conversationId, user.getId());
        if (event == null) {
            return ResponseEntity.noContent().build();
        }
        return ResponseEntity.ok(event);
    }

    @PostMapping("/{messageId}/reactions")
    public MessageReactionEvent toggleReaction(
            @PathVariable Long conversationId,
            @PathVariable String messageId,
            @RequestBody MessageReactionRequest request,
            Authentication authentication
    ) {
        User user = extractUser(authentication);
        return messageService.toggleReaction(
                conversationId,
                messageId,
                user.getId(),
                request != null ? request.getEmoji() : null
        );
    }

    private User extractUser(Authentication authentication) {
        if (authentication == null || !(authentication.getPrincipal() instanceof User user)) {
            throw new AccessDeniedException("Unauthenticated");
        }
        return user;
    }
}
