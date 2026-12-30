package com.backend.messaging.controller;

import java.util.List;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.backend.messaging.dto.conversation.CreateConversationRequest;
import com.backend.messaging.dto.conversation.ConversationDto;
import com.backend.messaging.dto.conversation.ConversationMessageSearchDto;
import com.backend.messaging.dto.conversation.RenameConversationRequest;
import com.backend.messaging.dto.conversation.UpdateConversationAvatarRequest;
import com.backend.messaging.dto.conversation.UpdateConversationEmojiRequest;
import com.backend.messaging.dto.conversation.UpdateMemberNicknameRequest;
import com.backend.messaging.service.ConversationService;

@RestController
@RequestMapping("/api/conversation")
public class ConversationController {
    @Autowired
    ConversationService conversationService;    

    @PostMapping("/create")
    public ConversationDto create(@RequestBody CreateConversationRequest request){
        return conversationService.create(request);
    }
    @GetMapping
    public List<ConversationDto> getAll() {
        return conversationService.getAll();
    }

    @GetMapping("/search")
    public List<ConversationMessageSearchDto> searchByMessage(
            @RequestParam(name = "q", required = false, defaultValue = "") String query
    ) {
        return conversationService.searchByMessage(query);
    }

    @PutMapping("/{conversationId}/name")
    public ConversationDto rename(
            @PathVariable Long conversationId,
            @RequestBody RenameConversationRequest request
    ) {
        return conversationService.rename(conversationId, request != null ? request.getName() : null);
    }

    @PutMapping("/{conversationId}/avatar")
    public ConversationDto updateAvatar(
            @PathVariable Long conversationId,
            @RequestBody UpdateConversationAvatarRequest request
    ) {
        return conversationService.updateAvatar(conversationId, request != null ? request.getAvatar() : null);
    }

    @PutMapping("/{conversationId}/emoji")
    public ConversationDto updateQuickEmoji(
            @PathVariable Long conversationId,
            @RequestBody UpdateConversationEmojiRequest request
    ) {
        return conversationService.updateQuickEmoji(conversationId, request != null ? request.getEmoji() : null);
    }

    @PutMapping("/{conversationId}/members/{targetUserId}/nickname")
    public ConversationDto updateMemberNickname(
            @PathVariable Long conversationId,
            @PathVariable Long targetUserId,
            @RequestBody(required = false) UpdateMemberNicknameRequest request
    ) {
        return conversationService.updateMemberNickname(
                conversationId,
                targetUserId,
                request != null ? request.getNickname() : null
        );
    }
}
