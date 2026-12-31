package com.backend.messaging.mapper;

import java.util.Collections;
import java.util.List;

import com.backend.messaging.dto.conversation.ConversationDto;
import com.backend.messaging.dto.conversation.ConversationMemberDto;
import com.backend.messaging.model.Conversation;
import com.backend.messaging.model.ConversationMember;
import com.backend.messaging.model.Message;
import com.backend.messaging.model.MessageBlock;
import com.backend.messaging.model.MessageBlockType;
import com.backend.messaging.model.MessageType;
import com.backend.messaging.model.User;
import com.backend.messaging.util.NameSanitizer;

public final class ConversationMapper {
    private ConversationMapper() {
    }

    public static ConversationDto toDto(Conversation conversation) {
        return toDto(conversation, null, 0, Collections.emptyList());
    }

    public static ConversationDto toDto(Conversation conversation, Message lastMessage) {
        return toDto(conversation, lastMessage, 0, Collections.emptyList());
    }

    public static ConversationDto toDto(Conversation conversation, Message lastMessage, int unreadCount) {
        return toDto(conversation, lastMessage, unreadCount, Collections.emptyList());
    }

    public static ConversationDto toDto(
            Conversation conversation,
            Message lastMessage,
            int unreadCount,
            List<Long> lastMessageSeenByUserIds
    ) {
        List<ConversationMemberDto> members = conversation.getMembers()
                .stream()
                .map(ConversationMapper::toMemberDto)
                .toList();

        return ConversationDto.builder()
                .id(conversation.getId())
                .type(conversation.getType())
                .name(conversation.getName())
                .avatar(conversation.getAvatar())
                .quickEmoji(conversation.getQuickEmoji())
                .lastMessageId(conversation.getLastMessageId())
                .lastMessageSenderId(lastMessage != null ? lastMessage.getSenderId() : null)
                .lastMessageText(extractPreviewText(lastMessage))
                .lastMessageAt(lastMessage != null ? lastMessage.getCreatedAt() : null)
                .unreadCount(Math.max(0, unreadCount))
                .lastMessageSeenByUserIds(lastMessageSeenByUserIds != null ? lastMessageSeenByUserIds : Collections.emptyList())
                .createdAt(conversation.getCreatedAt())
                .members(members)
                .build();
    }

    private static String extractPreviewText(Message message) {
        if (message == null || message.getBlocks() == null) {
            return null;
        }
        String text = message.getBlocks().stream()
                .filter(b -> b.getType() == MessageBlockType.TEXT && b.getText() != null && !b.getText().isBlank())
                .map(MessageBlock::getText)
                .findFirst()
                .orElse(null);

        MessageType type = message.getType() != null
                ? message.getType()
                : MessageType.resolveFromBlocks(message.getBlocks());

        return switch (type) {
            case GIF -> "[GIF]";
            case TEXT_IMAGE -> text != null ? "[Hình ảnh] " + text : "[Hình ảnh]";
            case IMAGE -> {
                long imageCount = message.getBlocks().stream()
                        .filter(b -> (b.getType() == MessageBlockType.IMAGE || b.getType() == MessageBlockType.GIF)
                                && b.getUrl() != null && !b.getUrl().isBlank())
                        .count();
                yield imageCount > 1 ? "[" + imageCount + " hình ảnh]" : "[Hình ảnh]";
            }
            case TEXT -> text;
        };
    }

    private static ConversationMemberDto toMemberDto(ConversationMember member) {
        User memberUser = member.getUser();
        String displayName = null;
        if (memberUser != null) {
            String sanitized = NameSanitizer.sanitize(memberUser.getDisplayName());
            displayName = !sanitized.isEmpty()
                    ? sanitized
                    : memberUser.getUsername();
        }
        String sanitizedNickname = NameSanitizer.sanitize(member.getNickname());
        return ConversationMemberDto.builder()
                .userId(memberUser != null ? memberUser.getId() : null)
                .username(memberUser != null ? memberUser.getUsername() : null)
                .displayName(displayName)
                .nickname(sanitizedNickname.isEmpty() ? null : sanitizedNickname)
                .avatar(memberUser != null ? memberUser.getAvatar() : null)
                .role(member.getRole())
                .joinedAt(member.getJoinedAt())
                .build();
    }
}
