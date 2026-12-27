package com.backend.messaging.service;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;

import com.backend.messaging.dto.conversation.ConversationDto;
import com.backend.messaging.dto.conversation.CreateConversationRequest;
import com.backend.messaging.mapper.ConversationMapper;
import com.backend.messaging.model.Conversation;
import com.backend.messaging.model.ConversationMember;
import com.backend.messaging.model.Message;
import com.backend.messaging.model.User;
import com.backend.messaging.repository.ConversationMemberRepository;
import com.backend.messaging.repository.ConversationRepository;
import com.backend.messaging.repository.MessageRepository;
import com.backend.messaging.repository.UserRepository;

import jakarta.transaction.Transactional;

@Service
public class ConversationService {
    @Autowired
    ConversationRepository conversationRepository;

    @Autowired
    ConversationMemberRepository memberRepository;

    @Autowired
    UserRepository userRepository;

    @Autowired
    MessageRepository messageRepository;

    @Autowired
    SimpMessagingTemplate messagingTemplate;

    @Transactional
    public ConversationDto create(CreateConversationRequest request) {
        User user = (User) SecurityContextHolder
                .getContext()
                .getAuthentication()
                .getPrincipal();

        if (user == null) {
            throw new AccessDeniedException("Unauthenticated");
        }

        Set<Long> uniqueOtherIds = new LinkedHashSet<>();
        if (request.getMemberIds() != null) {
            for (Long id : request.getMemberIds()) {
                if (id != null && !id.equals(user.getId())) {
                    uniqueOtherIds.add(id);
                }
            }
        }
        if (uniqueOtherIds.isEmpty()) {
            throw new IllegalArgumentException("At least one other member is required");
        }

        String type = request.getType() != null && !request.getType().isBlank()
                ? request.getType().toUpperCase()
                : (uniqueOtherIds.size() == 1 ? "PRIVATE" : "GROUP");

        // If PRIVATE conversation between two users, compute private_key and avoid duplicates
        String privateKey = null;
        if ("PRIVATE".equalsIgnoreCase(type) && uniqueOtherIds.size() == 1) {
            Long otherId = uniqueOtherIds.iterator().next();
            Long ownerId = user.getId();
            Long a = Math.min(ownerId, otherId);
            Long b = Math.max(ownerId, otherId);
            privateKey = a + ":" + b;
            var existing = conversationRepository.findByPrivateKey(privateKey);
            if (existing.isPresent()) {
                Conversation existingConv = existing.get();
                Message lastMsg = existingConv.getLastMessageId() != null
                        ? messageRepository.findById(existingConv.getLastMessageId()).orElse(null)
                        : null;
                return ConversationMapper.toDto(existingConv, lastMsg);
            }
        }

        Conversation conversation = Conversation.builder()
                .name(request.getName())
                .type(type)
                .privateKey(privateKey)
                .createdAt(LocalDateTime.now())
                .build();

        conversationRepository.save(conversation);

        ConversationMember owner = ConversationMember.builder()
                .conversation(conversation)
                .user(user)
                .role("OWNER")
                .build();
        memberRepository.save(owner);
        conversation.getMembers().add(owner);

        for (Long memberId : uniqueOtherIds) {
            User memberUser = userRepository.findById(memberId)
                    .orElseThrow(() -> new IllegalArgumentException("User not found: " + memberId));
            ConversationMember member = ConversationMember.builder()
                    .conversation(conversation)
                    .user(memberUser)
                    .build();
            memberRepository.save(member);
            conversation.getMembers().add(member);
        }

        ConversationDto dto = ConversationMapper.toDto(conversation);

        // Notify all members in realtime so their ChatList updates immediately
        messagingTemplate.convertAndSend(
                "/topic/users/" + user.getId() + "/conversations",
                dto
        );
        for (Long memberId : uniqueOtherIds) {
            messagingTemplate.convertAndSend(
                    "/topic/users/" + memberId + "/conversations",
                    dto
            );
        }

        return dto;
    }

    @Transactional
    public List<ConversationDto> getAll() {
        User user = (User) SecurityContextHolder
                .getContext()
                .getAuthentication()
                .getPrincipal();
        if (user == null) {
            return Collections.emptyList();
        }

        List<Conversation> conversations =
                conversationRepository.findDistinctByMembers_User_Id(user.getId());

        List<String> lastMessageIds = conversations.stream()
                .map(Conversation::getLastMessageId)
                .filter(Objects::nonNull)
                .distinct()
                .toList();

        Map<String, Message> lastMessageById = lastMessageIds.isEmpty()
                ? Collections.emptyMap()
                : messageRepository.findAllById(lastMessageIds).stream()
                        .collect(Collectors.toMap(Message::getId, Function.identity()));

        return conversations.stream()
                .map(c -> ConversationMapper.toDto(c, lastMessageById.get(c.getLastMessageId())))
                .sorted(Comparator.comparing(this::sortInstant).reversed())
                .toList();
    }

    private Instant sortInstant(ConversationDto dto) {
        if (dto.getLastMessageAt() != null) {
            return dto.getLastMessageAt();
        }
        if (dto.getCreatedAt() != null) {
            return dto.getCreatedAt().toInstant(ZoneOffset.UTC);
        }
        return Instant.EPOCH;
    }
}
