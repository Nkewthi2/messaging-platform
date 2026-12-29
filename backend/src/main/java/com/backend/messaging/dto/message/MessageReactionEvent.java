package com.backend.messaging.dto.message;

import java.util.Collections;
import java.util.List;
import java.util.Map;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class MessageReactionEvent {
    private Long conversationId;
    private String messageId;
    @Builder.Default
    private Map<String, List<Long>> reactions = Collections.emptyMap();
}
