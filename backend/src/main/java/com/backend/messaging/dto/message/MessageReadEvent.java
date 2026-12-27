package com.backend.messaging.dto.message;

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
public class MessageReadEvent {
    private Long conversationId;
    private Long userId;
    private List<String> messageIds;
    private LocalDateTime readAt;
}
