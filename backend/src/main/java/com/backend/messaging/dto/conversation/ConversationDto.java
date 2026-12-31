package com.backend.messaging.dto.conversation;

import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ConversationDto {
    private Long id;
    private String type;
    private String name;
    private String avatar;
    private String quickEmoji;
    private String lastMessageId;
    private Long lastMessageSenderId;
    private String lastMessageText;
    private Instant lastMessageAt;
    private int unreadCount;
    private List<Long> lastMessageSeenByUserIds;
    private LocalDateTime createdAt;
    private List<ConversationMemberDto> members;
}
