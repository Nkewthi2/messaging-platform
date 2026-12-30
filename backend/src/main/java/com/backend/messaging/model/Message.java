package com.backend.messaging.model;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.mapping.Document;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Document("messages")
@CompoundIndex(name = "idx_conversation_createdAt", def = "{'conversationId': 1, 'createdAt': -1}")
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Message {
    @Id
    private String id;

    private Long conversationId;
    private Long senderId;
    private MessageType type;
    private List<MessageBlock> blocks;
    private String replyTo;
    private Instant createdAt;
    private Instant editedAt;
    private Instant deletedAt;

    @Builder.Default
    private Map<String, List<Long>> reactions = new LinkedHashMap<>();
}
