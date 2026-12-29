package com.backend.messaging.dto.conversation;

import java.time.Instant;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ConversationMessageSearchDto {
    private Long conversationId;
    private String matchedMessageId;
    private String matchedText;
    private Instant matchedAt;
    private int matchCount;
}
