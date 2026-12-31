package com.backend.messaging.service;

import java.time.Instant;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import com.backend.messaging.dto.conversation.ConversationDto;
import com.backend.messaging.dto.conversation.ConversationMemberDto;
import com.backend.messaging.dto.message.MessageDto;
import com.backend.messaging.dto.message.MessagePageDto;
import com.backend.messaging.dto.message.MessageReactionEvent;
import com.backend.messaging.dto.message.MessageReadEvent;
import com.backend.messaging.dto.message.SendMessageRequest;
import com.backend.messaging.dto.message.TypingEvent;
import com.backend.messaging.mapper.ConversationMapper;
import com.backend.messaging.model.Message;
import com.backend.messaging.model.MessageReceipt;
import com.backend.messaging.model.MessageReceiptId;
import com.backend.messaging.model.MessageType;
import com.backend.messaging.model.User;
import com.backend.messaging.notification.NotificationDispatcher;
import com.backend.messaging.notification.NotificationPayload;
import com.backend.messaging.notification.NotificationType;
import com.backend.messaging.repository.ConversationMemberRepository;
import com.backend.messaging.repository.ConversationRepository;
import com.backend.messaging.repository.MessageReceiptRepository;
import com.backend.messaging.repository.MessageRepository;
import com.backend.messaging.repository.UserRepository;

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
    MessageReceiptRepository messageReceiptRepository;

    @Autowired
    UserRepository userRepository;

    @Autowired
    SimpMessagingTemplate messagingTemplate;

    @Autowired(required = false)
    TransactionTemplate transactionTemplate;

    @Autowired(required = false)
    NotificationDispatcher notificationDispatcher;

    public static final int MAX_MESSAGE_TEXT_LENGTH = 2000;

    private record ConversationUpdateResult(
            ConversationDto conversationDto,
            List<Long> memberUserIds
    ) {}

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
        int totalTextLength = request.getBlocks().stream()
                .filter(Objects::nonNull)
                .map(b -> b.getText() == null ? 0 : b.getText().length())
                .reduce(0, Integer::sum);
        if (totalTextLength > MAX_MESSAGE_TEXT_LENGTH) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Tin nhắn không được vượt quá " + MAX_MESSAGE_TEXT_LENGTH + " ký tự."
            );
        }

        Message message = Message.builder()
                .id(request.getId())
                .conversationId(conversationId)
                .senderId(senderId)
                .type(MessageType.resolveFromBlocks(request.getBlocks()))
                .blocks(request.getBlocks())
                .replyTo(request.getReplyTo())
                .createdAt(Instant.now())
                .build();

        // Save to MongoDB outside any PostgreSQL transaction so we don't hold a DB connection during Mongo I/O
        Message saved = messageRepository.save(message);

        // Only wrap the PostgreSQL update + DTO mapping in a short transaction
        ConversationUpdateResult updateResult = (transactionTemplate != null)
                ? transactionTemplate.execute(status -> updateConversationLastMessage(conversationId, saved))
                : updateConversationLastMessage(conversationId, saved);

        // Broadcast over WebSocket after PostgreSQL has committed
        messagingTemplate.convertAndSend(
            "/topic/conversations/" + saved.getConversationId(),
            MessageDto.from(saved, Collections.emptyList())
        );

        if (updateResult != null) {
            for (Long memberUserId : updateResult.memberUserIds()) {
                messagingTemplate.convertAndSend(
                    "/topic/users/" + memberUserId + "/conversations",
                    updateResult.conversationDto()
                );
            }
            dispatchNewMessageNotification(updateResult.conversationDto(), updateResult.memberUserIds(), saved);
        }

        return saved;
    }

    private void dispatchNewMessageNotification(
            ConversationDto conversationDto,
            List<Long> memberUserIds,
            Message saved
    ) {
        if (notificationDispatcher == null || conversationDto == null || memberUserIds == null || saved == null) {
            return;
        }
        List<Long> recipientIds = memberUserIds.stream()
                .filter(id -> id != null && !Objects.equals(id, saved.getSenderId()))
                .toList();
        if (recipientIds.isEmpty()) {
            return;
        }

        String senderName = conversationDto.getMembers() == null
                ? "Ai đó"
                : conversationDto.getMembers().stream()
                        .filter(m -> m != null && Objects.equals(m.getUserId(), saved.getSenderId()))
                        .map(this::resolveMemberDisplayName)
                        .findFirst()
                        .orElse("Ai đó");

        String preview = conversationDto.getLastMessageText();
        if (preview == null || preview.isBlank()) {
            preview = "Đã gửi một tin nhắn mới";
        }

        boolean isGroup = "GROUP".equalsIgnoreCase(conversationDto.getType());
        String convName = conversationDto.getName() != null ? conversationDto.getName().trim() : "";
        String title = (isGroup && !convName.isEmpty()) ? convName : senderName;
        String body = (isGroup && !convName.isEmpty()) ? (senderName + ": " + preview) : preview;

        Map<String, Object> data = new LinkedHashMap<>();
        data.put("conversationId", conversationDto.getId());
        if (saved.getId() != null) {
            data.put("messageId", saved.getId());
        }
        data.put("senderId", saved.getSenderId());

        NotificationPayload payload = NotificationPayload.builder()
                .type(NotificationType.NEW_MESSAGE)
                .title(title)
                .body(body)
                .tag("conversation-" + conversationDto.getId())
                .url("/?conversationId=" + conversationDto.getId())
                .data(data)
                .build();

        notificationDispatcher.dispatch(recipientIds, payload);
    }

    private String resolveMemberDisplayName(ConversationMemberDto member) {
        if (member.getNickname() != null && !member.getNickname().isBlank()) {
            return member.getNickname().trim();
        }
        if (member.getDisplayName() != null && !member.getDisplayName().isBlank()) {
            return member.getDisplayName().trim();
        }
        if (member.getUsername() != null && !member.getUsername().isBlank()) {
            return member.getUsername().trim();
        }
        return "Ai đó";
    }

    private ConversationUpdateResult updateConversationLastMessage(Long conversationId, Message saved) {
        ConversationDto updatedConversation = conversationRepository.findById(conversationId)
                .map(conversation -> {
                    conversation.setLastMessageId(saved.getId());
                    conversationRepository.save(conversation);
                    return ConversationMapper.toDto(conversation, saved);
                })
                .orElse(null);

        if (updatedConversation == null) {
            return null;
        }

        Instant senderReadAt = saved.getCreatedAt() != null ? saved.getCreatedAt() : Instant.now();
        conversationMemberRepository.updateLastReadAt(conversationId, saved.getSenderId(), senderReadAt);

        List<Long> memberUserIds =
                conversationMemberRepository.findUserIdsByConversationId(conversationId);
        return new ConversationUpdateResult(updatedConversation, memberUserIds);
    }

    private static final int DEFAULT_PAGE_SIZE = 30;
    private static final int MAX_PAGE_SIZE = 100;

    public MessagePageDto getByConversation(Long conversationId, Long userId, Instant before, Integer limit) {
        if (conversationId == null || userId == null) {
            throw new IllegalArgumentException("conversationId and userId are required");
        }
        if (!conversationMemberRepository.existsByConversation_IdAndUser_Id(conversationId, userId)) {
            throw new AccessDeniedException("User is not a member of this conversation");
        }

        int pageSize = (limit == null || limit <= 0)
                ? DEFAULT_PAGE_SIZE
                : Math.min(limit, MAX_PAGE_SIZE);
        Pageable pageable = PageRequest.of(0, pageSize + 1);

        List<Message> fetched = (before == null)
                ? messageRepository.findByConversationIdOrderByCreatedAtDesc(conversationId, pageable)
                : messageRepository.findByConversationIdAndCreatedAtBeforeOrderByCreatedAtDesc(
                        conversationId, before, pageable);

        if (fetched.isEmpty()) {
            return MessagePageDto.builder()
                    .messages(Collections.emptyList())
                    .hasMore(false)
                    .nextCursor(null)
                    .build();
        }

        boolean hasMore = fetched.size() > pageSize;
        List<Message> pageMessages = new ArrayList<>(hasMore ? fetched.subList(0, pageSize) : fetched);
        Collections.reverse(pageMessages);

        List<String> messageIds = pageMessages.stream()
                .map(Message::getId)
                .filter(Objects::nonNull)
                .toList();

        List<MessageReceipt> receipts = messageIds.isEmpty()
                ? Collections.emptyList()
                : messageReceiptRepository.findById_MessageIdIn(messageIds).stream()
                        .filter(r -> r.getReadAt() != null && r.getId() != null)
                        .toList();

        Map<String, List<Long>> seenMap = receipts.stream()
                .collect(Collectors.groupingBy(
                        r -> r.getId().getMessageId(),
                        Collectors.mapping(r -> r.getId().getUserId(), Collectors.toList())
                ));

        Map<String, Map<Long, LocalDateTime>> seenAtMap = new LinkedHashMap<>();
        for (MessageReceipt r : receipts) {
            seenAtMap
                    .computeIfAbsent(r.getId().getMessageId(), k -> new LinkedHashMap<>())
                    .put(r.getId().getUserId(), r.getReadAt());
        }

        List<MessageDto> dtos = pageMessages.stream()
                .map(m -> {
                    List<Long> readers = seenMap.getOrDefault(m.getId(), Collections.emptyList()).stream()
                            .filter(readerId -> !Objects.equals(readerId, m.getSenderId()))
                            .distinct()
                            .toList();
                    Map<Long, LocalDateTime> rawSeenAt =
                            seenAtMap.getOrDefault(m.getId(), Collections.emptyMap());
                    Map<Long, LocalDateTime> filteredSeenAt = new LinkedHashMap<>();
                    for (Long readerId : readers) {
                        LocalDateTime readAt = rawSeenAt.get(readerId);
                        if (readAt != null) {
                            filteredSeenAt.put(readerId, readAt);
                        }
                    }
                    return MessageDto.from(m, readers, filteredSeenAt);
                })
                .toList();

        Instant nextCursor = hasMore ? pageMessages.get(0).getCreatedAt() : null;

        return MessagePageDto.builder()
                .messages(dtos)
                .hasMore(hasMore)
                .nextCursor(nextCursor)
                .build();
    }

    public List<MessageDto> searchInConversation(Long conversationId, Long userId, String query, Integer limit) {
        if (conversationId == null || userId == null) {
            throw new IllegalArgumentException("conversationId and userId are required");
        }
        if (!conversationMemberRepository.existsByConversation_IdAndUser_Id(conversationId, userId)) {
            throw new AccessDeniedException("User is not a member of this conversation");
        }

        String trimmed = query == null ? "" : query.trim();
        if (trimmed.isEmpty()) {
            return Collections.emptyList();
        }

        int pageSize = (limit == null || limit <= 0)
                ? 50
                : Math.min(limit, MAX_PAGE_SIZE);
        String escapedRegex = Pattern.quote(trimmed);

        List<Message> matches = messageRepository.searchByConversationIdsAndTextRegex(
                List.of(conversationId),
                escapedRegex,
                PageRequest.of(0, pageSize)
        );

        return matches.stream()
                .map(m -> MessageDto.from(m, Collections.emptyList()))
                .toList();
    }

    @Transactional
    public MessageReadEvent markConversationAsRead(Long conversationId, Long userId) {
        if (conversationId == null || userId == null) {
            throw new IllegalArgumentException("conversationId and userId are required");
        }
        if (!conversationMemberRepository.existsByConversation_IdAndUser_Id(conversationId, userId)) {
            throw new AccessDeniedException("User is not a member of this conversation");
        }

        List<Message> incomingMessages = messageRepository
                .findByConversationIdOrderByCreatedAtAsc(conversationId)
                .stream()
                .filter(m -> m.getId() != null && !Objects.equals(m.getSenderId(), userId))
                .toList();

        Instant nowInstant = Instant.now();
        Instant latestIncomingAt = incomingMessages.isEmpty()
                ? null
                : incomingMessages.get(incomingMessages.size() - 1).getCreatedAt();
        Instant effectiveReadAt = (latestIncomingAt != null && latestIncomingAt.isAfter(nowInstant))
                ? latestIncomingAt
                : nowInstant;
        conversationMemberRepository.updateLastReadAt(conversationId, userId, effectiveReadAt);

        if (incomingMessages.isEmpty()) {
            return null;
        }

        List<String> incomingIds = incomingMessages.stream()
                .map(Message::getId)
                .toList();

        Map<String, MessageReceipt> existingByMsgId = messageReceiptRepository
                .findById_MessageIdInAndId_UserId(incomingIds, userId)
                .stream()
                .collect(Collectors.toMap(r -> r.getId().getMessageId(), Function.identity()));

        User managedUser = userRepository.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found: " + userId));

        LocalDateTime now = LocalDateTime.now();
        List<MessageReceipt> toSave = new ArrayList<>();
        List<String> newlyReadIds = new ArrayList<>();

        for (String msgId : incomingIds) {
            MessageReceipt receipt = existingByMsgId.get(msgId);
            if (receipt == null) {
                receipt = MessageReceipt.builder()
                        .id(new MessageReceiptId(msgId, userId))
                        .user(managedUser)
                        .deliveredAt(now)
                        .readAt(now)
                        .build();
                toSave.add(receipt);
                newlyReadIds.add(msgId);
            } else if (receipt.getReadAt() == null) {
                if (receipt.getDeliveredAt() == null) {
                    receipt.setDeliveredAt(now);
                }
                receipt.setReadAt(now);
                toSave.add(receipt);
                newlyReadIds.add(msgId);
            }
        }

        if (toSave.isEmpty()) {
            return null;
        }

        messageReceiptRepository.saveAll(toSave);

        MessageReadEvent event = MessageReadEvent.builder()
                .conversationId(conversationId)
                .userId(userId)
                .messageIds(newlyReadIds)
                .readAt(now)
                .build();

        messagingTemplate.convertAndSend(
                "/topic/conversations/" + conversationId + "/receipts",
                event
        );

        List<Long> memberUserIds =
                conversationMemberRepository.findUserIdsByConversationId(conversationId);
        if (memberUserIds != null && !memberUserIds.isEmpty()) {
            for (Long memberUserId : memberUserIds) {
                if (memberUserId != null) {
                    messagingTemplate.convertAndSend(
                            "/topic/users/" + memberUserId + "/read",
                            event
                    );
                }
            }
        } else {
            messagingTemplate.convertAndSend(
                    "/topic/users/" + userId + "/read",
                    event
            );
        }
        return event;
    }

    public void broadcastTyping(Long conversationId, Long userId, boolean typing) {
        if (conversationId == null || userId == null) {
            return;
        }
        if (!conversationMemberRepository.existsByConversation_IdAndUser_Id(conversationId, userId)) {
            throw new AccessDeniedException("User is not a member of this conversation");
        }

        String displayName = userRepository.findById(userId)
                .map(u -> (u.getDisplayName() != null && !u.getDisplayName().isBlank())
                        ? u.getDisplayName().trim()
                        : u.getUsername())
                .orElse("");

        TypingEvent event = TypingEvent.builder()
                .conversationId(conversationId)
                .userId(userId)
                .displayName(displayName)
                .typing(typing)
                .build();

        messagingTemplate.convertAndSend(
                "/topic/conversations/" + conversationId + "/typing",
                event
        );

        List<Long> memberUserIds =
                conversationMemberRepository.findUserIdsByConversationId(conversationId);
        for (Long memberUserId : memberUserIds) {
            if (!Objects.equals(memberUserId, userId)) {
                messagingTemplate.convertAndSend(
                        "/topic/users/" + memberUserId + "/typing",
                        event
                );
            }
        }
    }

    public MessageReactionEvent toggleReaction(
            Long conversationId,
            String messageId,
            Long userId,
            String emoji
    ) {
        if (conversationId == null || userId == null || messageId == null || messageId.isBlank()) {
            throw new IllegalArgumentException("conversationId, messageId and userId are required");
        }
        String trimmedEmoji = emoji == null ? "" : emoji.trim();
        if (trimmedEmoji.isEmpty() || trimmedEmoji.length() > 32) {
            throw new IllegalArgumentException("Valid emoji is required");
        }
        if (!conversationMemberRepository.existsByConversation_IdAndUser_Id(conversationId, userId)) {
            throw new AccessDeniedException("User is not a member of this conversation");
        }

        Message message = messageRepository.findById(messageId)
                .filter(m -> Objects.equals(m.getConversationId(), conversationId))
                .orElseThrow(() -> new IllegalArgumentException("Message not found: " + messageId));

        Map<String, List<Long>> nextReactions = new LinkedHashMap<>();
        if (message.getReactions() != null) {
            message.getReactions().forEach((k, v) -> {
                if (k != null && v != null && !v.isEmpty()) {
                    nextReactions.put(k, new ArrayList<>(v));
                }
            });
        }

        boolean alreadySameEmoji = nextReactions.containsKey(trimmedEmoji)
                && nextReactions.get(trimmedEmoji).stream().anyMatch(id -> Objects.equals(id, userId));

        // Remove any previous reaction by this user on this message (1 reaction per user)
        List<String> emptyKeys = new ArrayList<>();
        nextReactions.forEach((key, list) -> {
            list.removeIf(id -> Objects.equals(id, userId));
            if (list.isEmpty()) {
                emptyKeys.add(key);
            }
        });
        emptyKeys.forEach(nextReactions::remove);

        if (!alreadySameEmoji) {
            nextReactions.computeIfAbsent(trimmedEmoji, k -> new ArrayList<>()).add(userId);
        }

        message.setReactions(nextReactions);
        messageRepository.save(message);

        MessageReactionEvent event = MessageReactionEvent.builder()
                .conversationId(conversationId)
                .messageId(messageId)
                .reactions(nextReactions)
                .build();

        messagingTemplate.convertAndSend(
                "/topic/conversations/" + conversationId + "/reactions",
                event
        );
        return event;
    }
}
