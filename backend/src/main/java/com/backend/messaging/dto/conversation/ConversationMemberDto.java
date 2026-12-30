package com.backend.messaging.dto.conversation;

import java.time.LocalDateTime;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ConversationMemberDto {
    private Long userId;
    private String username;
    private String displayName;
    private String nickname;
    private String avatar;
    private String role;
    private LocalDateTime joinedAt;
}
