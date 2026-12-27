package com.backend.messaging.service;

import java.time.Instant;
import java.util.List;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

import com.backend.messaging.dto.conversation.ConversationDto;
import com.backend.messaging.dto.message.SendMessageRequest;
import com.backend.messaging.mapper.ConversationMapper;
import com.backend.messaging.model.Message;
import com.backend.messaging.repository.ConversationMemberRepository;
import com.backend.messaging.repository.ConversationRepository;
import com.backend.messaging.repository.MessageRepository;

import jakarta.transaction.Transactional;

@Service
public class MessageService {
    @Autowired
    MessageRepository messageRepository;

    @Autowired
    ConversationRepository conversationRepository;

    @Autowired
    ConversationMemberRepository conversationMemberRepository;

    @Autowired
    SimpMessagingTemplate messagingTemplate;

    @Transactional
    public Message create(Long conversationId, Long senderId, SendMessageRequest request) {
        if (conversationId == null || senderId == null) {
            throw new IllegalArgumentException("conversationId and senderId are required");
        }
        if (!conversationMemberRepository.existsByConversation_IdAndUser_Id(conversationId, senderId)) {
            throw new AccessDeniedException("User is not a member of this conversation");
        }
        if (request == null || request.getBlocks() == null || request.getBlocks().isEmpty()) {
            throw new IllegalArgumentException("Message blocks cannot be empty");
        }

        Message message = Message.builder()
                .id(request.getId())
                .conversationId(conversationId)
                .senderId(senderId)
                .blocks(request.getBlocks())
                .replyTo(request.getReplyTo())
                .createdAt(Instant.now())
                .build();

        Message saved = messageRepository.save(message);

        ConversationDto updatedConversation = conversationRepository.findById(conversationId)
                .map(conversation -> {
                    conversation.setLastMessageId(saved.getId());
                    conversationRepository.save(conversation);
                    return ConversationMapper.toDto(conversation, saved);
                })
                .orElse(null);

        messagingTemplate.convertAndSend(
            "/topic/conversations/" + saved.getConversationId(),
            saved
        );

        if (updatedConversation != null) {
            List<Long> memberUserIds =
                    conversationMemberRepository.findUserIdsByConversationId(conversationId);
            for (Long memberUserId : memberUserIds) {
                messagingTemplate.convertAndSend(
                    "/topic/users/" + memberUserId + "/conversations",
                    updatedConversation
                );
            }
        }

        return saved;
    }

    public List<Message> getByConversation(Long conversationId, Long userId) {
        if (conversationId == null || userId == null) {
            throw new IllegalArgumentException("conversationId and userId are required");
        }
        if (!conversationMemberRepository.existsByConversation_IdAndUser_Id(conversationId, userId)) {
            throw new AccessDeniedException("User is not a member of this conversation");
        }
        return messageRepository.findByConversationIdOrderByCreatedAtAsc(conversationId);
    }
}
