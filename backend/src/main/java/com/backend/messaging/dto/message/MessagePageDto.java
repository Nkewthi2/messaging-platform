package com.backend.messaging.dto.message;

import java.time.Instant;
import java.util.List;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class MessagePageDto {
    private List<MessageDto> messages;
    private boolean hasMore;
    private Instant nextCursor;
}
