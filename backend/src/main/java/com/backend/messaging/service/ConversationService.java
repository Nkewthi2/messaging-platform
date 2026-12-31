package com.backend.messaging.service;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import com.backend.messaging.dto.conversation.ConversationDto;
import com.backend.messaging.dto.conversation.ConversationMessageSearchDto;
import com.backend.messaging.dto.conversation.CreateConversationRequest;
import com.backend.messaging.mapper.ConversationMapper;
import com.backend.messaging.model.Conversation;
import com.backend.messaging.model.ConversationMember;
import com.backend.messaging.model.ConversationMemberId;
import com.backend.messaging.model.Message;
import com.backend.messaging.model.MessageBlock;
import com.backend.messaging.model.MessageReceipt;
import com.backend.messaging.model.User;
import com.backend.messaging.repository.ConversationMemberRepository;
import com.backend.messaging.repository.ConversationRepository;
import com.backend.messaging.repository.MessageReceiptRepository;
import com.backend.messaging.repository.MessageRepository;
import com.backend.messaging.repository.UserRepository;
import com.backend.messaging.util.NameSanitizer;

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

    @Autowired(required = false)
    MessageReceiptRepository messageReceiptRepository;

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

        // Validate member count & reject duplicate PRIVATE (1-1) conversations
        // GROUP conversations require at least 3 total members (creator + >= 2 others) and may share members
        String privateKey = null;
        if ("PRIVATE".equalsIgnoreCase(type)) {
            if (uniqueOtherIds.size() != 1) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "Đoạn chat 1-1 phải có đúng 2 thành viên."
                );
            }
            Long otherId = uniqueOtherIds.iterator().next();
            Long ownerId = user.getId();
            Long a = Math.min(ownerId, otherId);
            Long b = Math.max(ownerId, otherId);
            privateKey = a + ":" + b;
            if (conversationRepository.findByPrivateKey(privateKey).isPresent()) {
                throw new ResponseStatusException(
                        HttpStatus.CONFLICT,
                        "Đoạn chat này đã tồn tại."
                );
            }
        } else if ("GROUP".equalsIgnoreCase(type)) {
            if (uniqueOtherIds.size() < 2) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "Nhóm cần có ít nhất 3 thành viên."
                );
            }
        }

        User ownerUser = userRepository.findById(user.getId())
                .orElseThrow(() -> new IllegalArgumentException("User not found: " + user.getId()));

        List<User> otherUsers = uniqueOtherIds.stream()
                .map(memberId -> userRepository.findById(memberId)
                        .orElseThrow(() -> new IllegalArgumentException("User not found: " + memberId)))
                .toList();

        String conversationName = NameSanitizer.sanitize(request.getName());
        if ("GROUP".equalsIgnoreCase(type) && conversationName.isEmpty()) {
            List<String> allMemberNames = new java.util.ArrayList<>();
            allMemberNames.add(effectiveName(ownerUser));
            for (User memberUser : otherUsers) {
                allMemberNames.add(effectiveName(memberUser));
            }
            conversationName = String.join(", ", allMemberNames);
            if (conversationName.length() > 100) {
                conversationName = conversationName.substring(0, 97) + "...";
            }
        }

        Conversation conversation = Conversation.builder()
                .name(conversationName.isEmpty() ? null : conversationName)
                .type(type)
                .privateKey(privateKey)
                .createdAt(LocalDateTime.now())
                .build();

        conversation = conversationRepository.save(conversation);

        ConversationMember owner = ConversationMember.builder()
                .id(new ConversationMemberId(conversation.getId(), ownerUser.getId()))
                .conversation(conversation)
                .user(ownerUser)
                .role("OWNER")
                .build();
        ConversationMember savedOwner = memberRepository.save(owner);
        conversation.getMembers().add(savedOwner);

        for (User memberUser : otherUsers) {
            ConversationMember member = ConversationMember.builder()
                    .id(new ConversationMemberId(conversation.getId(), memberUser.getId()))
                    .conversation(conversation)
                    .user(memberUser)
                    .build();
            ConversationMember savedMember = memberRepository.save(member);
            conversation.getMembers().add(savedMember);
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

        Map<String, List<Long>> seenByMessageId = (lastMessageIds.isEmpty() || messageReceiptRepository == null)
                ? Collections.emptyMap()
                : messageReceiptRepository.findById_MessageIdIn(lastMessageIds).stream()
                        .filter(r -> r.getReadAt() != null && r.getId() != null)
                        .collect(Collectors.groupingBy(
                                r -> r.getId().getMessageId(),
                                Collectors.mapping(r -> r.getId().getUserId(), Collectors.toList())
                        ));

        return conversations.stream()
                .map(c -> {
                    Message lastMsg = lastMessageById.get(c.getLastMessageId());
                    int unreadCount = computeUnreadCount(c, user.getId(), lastMsg);
                    List<Long> seenReaders = (lastMsg == null || lastMsg.getId() == null)
                            ? Collections.emptyList()
                            : seenByMessageId.getOrDefault(lastMsg.getId(), Collections.emptyList()).stream()
                                    .filter(readerId -> !Objects.equals(readerId, lastMsg.getSenderId()))
                                    .distinct()
                                    .toList();
                    return ConversationMapper.toDto(c, lastMsg, unreadCount, seenReaders);
                })
                .sorted(Comparator.comparing(this::sortInstant).reversed())
                .toList();
    }

    private int computeUnreadCount(Conversation conversation, Long currentUserId, Message lastMessage) {
        if (lastMessage == null || currentUserId == null) {
            return 0;
        }
        if (Objects.equals(lastMessage.getSenderId(), currentUserId)) {
            return 0;
        }

        Instant lastReadAt = conversation.getMembers() == null
                ? null
                : conversation.getMembers().stream()
                        .filter(m -> m.getUser() != null && Objects.equals(m.getUser().getId(), currentUserId))
                        .map(ConversationMember::getLastReadAt)
                        .findFirst()
                        .orElse(null);

        if (lastReadAt != null
                && lastMessage.getCreatedAt() != null
                && !lastMessage.getCreatedAt().isAfter(lastReadAt)) {
            return 0;
        }

        long count = (lastReadAt == null)
                ? messageRepository.countByConversationIdAndSenderIdNot(conversation.getId(), currentUserId)
                : messageRepository.countByConversationIdAndSenderIdNotAndCreatedAtAfter(
                        conversation.getId(),
                        currentUserId,
                        lastReadAt
                );
        return (int) Math.min(Integer.MAX_VALUE, Math.max(0L, count));
    }

    @Transactional
    public ConversationDto rename(Long conversationId, String newName) {
        User user = (User) SecurityContextHolder
                .getContext()
                .getAuthentication()
                .getPrincipal();
        if (user == null) {
            throw new AccessDeniedException("Unauthenticated");
        }
        if (conversationId == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Conversation ID is required");
        }
        if (!memberRepository.existsByConversation_IdAndUser_Id(conversationId, user.getId())) {
            throw new AccessDeniedException("User is not a member of this conversation");
        }

        String trimmed = NameSanitizer.sanitize(newName);
        if (trimmed.isEmpty()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Tên hội thoại không hợp lệ."
            );
        }
        if (trimmed.length() > 100) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Conversation name must be at most 100 characters");
        }

        Conversation conversation = conversationRepository.findById(conversationId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Conversation not found"));

        conversation.setName(trimmed);
        conversation = conversationRepository.save(conversation);

        Message lastMsg = conversation.getLastMessageId() != null
                ? messageRepository.findById(conversation.getLastMessageId()).orElse(null)
                : null;
        ConversationDto dto = ConversationMapper.toDto(conversation, lastMsg);

        List<Long> memberUserIds = memberRepository.findUserIdsByConversationId(conversationId);
        for (Long memberUserId : memberUserIds) {
            messagingTemplate.convertAndSend(
                    "/topic/users/" + memberUserId + "/conversations",
                    dto
            );
        }

        return dto;
    }

    @Transactional
    public ConversationDto updateAvatar(Long conversationId, String avatar) {
        User user = (User) SecurityContextHolder
                .getContext()
                .getAuthentication()
                .getPrincipal();
        if (user == null) {
            throw new AccessDeniedException("Unauthenticated");
        }
        if (conversationId == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Conversation ID is required");
        }
        if (!memberRepository.existsByConversation_IdAndUser_Id(conversationId, user.getId())) {
            throw new AccessDeniedException("User is not a member of this conversation");
        }

        Conversation conversation = conversationRepository.findById(conversationId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Conversation not found"));

        if (!"GROUP".equalsIgnoreCase(conversation.getType())) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Only group conversations can change avatar"
            );
        }

        String trimmed = avatar == null ? "" : avatar.trim();
        conversation.setAvatar(trimmed.isEmpty() ? null : trimmed);
        conversation = conversationRepository.save(conversation);

        Message lastMsg = conversation.getLastMessageId() != null
                ? messageRepository.findById(conversation.getLastMessageId()).orElse(null)
                : null;
        ConversationDto dto = ConversationMapper.toDto(conversation, lastMsg);

        List<Long> memberUserIds = memberRepository.findUserIdsByConversationId(conversationId);
        for (Long memberUserId : memberUserIds) {
            messagingTemplate.convertAndSend(
                    "/topic/users/" + memberUserId + "/conversations",
                    dto
            );
        }

        return dto;
    }

    @Transactional
    public ConversationDto updateQuickEmoji(Long conversationId, String emoji) {
        User user = (User) SecurityContextHolder
                .getContext()
                .getAuthentication()
                .getPrincipal();
        if (user == null) {
            throw new AccessDeniedException("Unauthenticated");
        }
        if (conversationId == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Conversation ID is required");
        }
        if (!memberRepository.existsByConversation_IdAndUser_Id(conversationId, user.getId())) {
            throw new AccessDeniedException("User is not a member of this conversation");
        }

        String trimmed = emoji == null ? "" : emoji.trim();
        if (trimmed.length() > 32) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Emoji must be at most 32 characters");
        }

        Conversation conversation = conversationRepository.findById(conversationId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Conversation not found"));

        conversation.setQuickEmoji(trimmed.isEmpty() ? null : trimmed);
        conversation = conversationRepository.save(conversation);

        Message lastMsg = conversation.getLastMessageId() != null
                ? messageRepository.findById(conversation.getLastMessageId()).orElse(null)
                : null;
        ConversationDto dto = ConversationMapper.toDto(conversation, lastMsg);

        List<Long> memberUserIds = memberRepository.findUserIdsByConversationId(conversationId);
        for (Long memberUserId : memberUserIds) {
            messagingTemplate.convertAndSend(
                    "/topic/users/" + memberUserId + "/conversations",
                    dto
            );
        }

        return dto;
    }

    @Transactional
    public ConversationDto updateMemberNickname(Long conversationId, Long targetUserId, String nickname) {
        User user = (User) SecurityContextHolder
                .getContext()
                .getAuthentication()
                .getPrincipal();
        if (user == null) {
            throw new AccessDeniedException("Unauthenticated");
        }
        if (conversationId == null || targetUserId == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Conversation ID and target user ID are required");
        }
        if (!memberRepository.existsByConversation_IdAndUser_Id(conversationId, user.getId())) {
            throw new AccessDeniedException("User is not a member of this conversation");
        }

        ConversationMember targetMember = memberRepository
                .findByConversation_IdAndUser_Id(conversationId, targetUserId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Conversation member not found"));

        String nextNickname;
        if (nickname == null || nickname.isEmpty()) {
            nextNickname = null;
        } else {
            String sanitized = NameSanitizer.sanitize(nickname);
            if (sanitized.isEmpty()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Biệt danh không hợp lệ.");
            }
            if (sanitized.length() > 100) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Nickname must be at most 100 characters");
            }
            nextNickname = sanitized;
        }

        targetMember.setNickname(nextNickname);
        memberRepository.save(targetMember);

        Conversation conversation = conversationRepository.findById(conversationId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Conversation not found"));

        Message lastMsg = conversation.getLastMessageId() != null
                ? messageRepository.findById(conversation.getLastMessageId()).orElse(null)
                : null;
        ConversationDto dto = ConversationMapper.toDto(conversation, lastMsg);

        List<Long> memberUserIds = memberRepository.findUserIdsByConversationId(conversationId);
        for (Long memberUserId : memberUserIds) {
            messagingTemplate.convertAndSend(
                    "/topic/users/" + memberUserId + "/conversations",
                    dto
            );
        }

        return dto;
    }

    public List<ConversationMessageSearchDto> searchByMessage(String query) {
        User user = (User) SecurityContextHolder
                .getContext()
                .getAuthentication()
                .getPrincipal();
        if (user == null) {
            return Collections.emptyList();
        }

        String trimmed = query == null ? "" : query.trim();
        if (trimmed.isEmpty()) {
            return Collections.emptyList();
        }

        List<Long> userConversationIds = conversationRepository
                .findDistinctByMembers_User_Id(user.getId())
                .stream()
                .map(Conversation::getId)
                .filter(Objects::nonNull)
                .toList();

        if (userConversationIds.isEmpty()) {
            return Collections.emptyList();
        }

        String escapedRegex = Pattern.quote(trimmed);
        List<Message> matches = messageRepository.searchByConversationIdsAndTextRegex(
                userConversationIds,
                escapedRegex,
                PageRequest.of(0, 100)
        );

        if (matches.isEmpty()) {
            return Collections.emptyList();
        }

        Map<Long, ConversationMessageSearchDto> grouped = new LinkedHashMap<>();
        String lowerQuery = trimmed.toLowerCase();

        for (Message msg : matches) {
            Long convId = msg.getConversationId();
            if (convId == null) continue;

            ConversationMessageSearchDto existing = grouped.get(convId);
            if (existing == null) {
                String snippet = extractMatchedText(msg, lowerQuery);
                grouped.put(convId, ConversationMessageSearchDto.builder()
                        .conversationId(convId)
                        .matchedMessageId(msg.getId())
                        .matchedText(snippet)
                        .matchedAt(msg.getCreatedAt())
                        .matchCount(1)
                        .build());
            } else {
                existing.setMatchCount(existing.getMatchCount() + 1);
            }
        }

        return new ArrayList<>(grouped.values());
    }

    private String extractMatchedText(Message message, String lowerQuery) {
        if (message.getBlocks() == null || message.getBlocks().isEmpty()) {
            return "";
        }
        for (MessageBlock block : message.getBlocks()) {
            if (block != null && block.getText() != null
                    && block.getText().toLowerCase().contains(lowerQuery)) {
                return block.getText();
            }
        }
        MessageBlock first = message.getBlocks().get(0);
        return first != null && first.getText() != null ? first.getText() : "";
    }

    private String effectiveName(User user) {
        String sanitized = NameSanitizer.sanitize(user.getDisplayName());
        return !sanitized.isEmpty() ? sanitized : user.getUsername();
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
