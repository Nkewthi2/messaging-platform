package com.backend.messaging.dto.message;

import java.time.Instant;
import java.time.LocalDateTime;
import java.util.Collections;
import java.util.List;
import java.util.Map;

import com.backend.messaging.model.Message;
import com.backend.messaging.model.MessageBlock;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class MessageDto {
    private String id;
    private Long conversationId;
    private Long senderId;
    private List<MessageBlock> blocks;
    private String replyTo;
    private Instant createdAt;
    private Instant editedAt;
    private Instant deletedAt;
    @Builder.Default
    private List<Long> seenByUserIds = Collections.emptyList();
    @Builder.Default
    private Map<Long, LocalDateTime> seenAtByUserId = Collections.emptyMap();
    @Builder.Default
    private Map<String, List<Long>> reactions = Collections.emptyMap();

    public static MessageDto from(Message message, List<Long> seenByUserIds) {
        return from(message, seenByUserIds, Collections.emptyMap());
    }

    public static MessageDto from(
            Message message,
            List<Long> seenByUserIds,
            Map<Long, LocalDateTime> seenAtByUserId
    ) {
        return MessageDto.builder()
                .id(message.getId())
                .conversationId(message.getConversationId())
                .senderId(message.getSenderId())
                .blocks(message.getBlocks())
                .replyTo(message.getReplyTo())
                .createdAt(message.getCreatedAt())
                .editedAt(message.getEditedAt())
                .deletedAt(message.getDeletedAt())
                .seenByUserIds(seenByUserIds != null ? seenByUserIds : Collections.emptyList())
                .seenAtByUserId(seenAtByUserId != null ? seenAtByUserId : Collections.emptyMap())
                .reactions(message.getReactions() != null ? message.getReactions() : Collections.emptyMap())
                .build();
    }
}
