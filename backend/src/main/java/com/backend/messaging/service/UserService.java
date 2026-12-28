package com.backend.messaging.service;

import java.util.List;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.backend.messaging.dto.conversation.ConversationDto;
import com.backend.messaging.dto.users.UpdateProfileRequest;
import com.backend.messaging.dto.users.UserInfo;
import com.backend.messaging.mapper.ConversationMapper;
import com.backend.messaging.model.Conversation;
import com.backend.messaging.model.Message;
import com.backend.messaging.model.User;
import com.backend.messaging.repository.ConversationMemberRepository;
import com.backend.messaging.repository.ConversationRepository;
import com.backend.messaging.repository.MessageRepository;
import com.backend.messaging.repository.UserRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class UserService {
    @Autowired
    private UserRepository userRepository;

    @Autowired
    private JwtUserCacheService jwtUserCacheService;

    @Autowired
    private ConversationRepository conversationRepository;

    @Autowired
    private ConversationMemberRepository conversationMemberRepository;

    @Autowired
    private MessageRepository messageRepository;

    @Autowired
    private SimpMessagingTemplate messagingTemplate;

    public UserInfo getMe() {
        User currentUser = (User) SecurityContextHolder
                .getContext()
                .getAuthentication()
                .getPrincipal();

        User freshUser = userRepository.findById(currentUser.getId()).orElse(currentUser);
        return toUserInfo(freshUser);
    }

    @Transactional
    public UserInfo updateMe(UpdateProfileRequest request) {
        User currentUser = (User) SecurityContextHolder
                .getContext()
                .getAuthentication()
                .getPrincipal();

        User user = userRepository.findById(currentUser.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));

        if (request != null) {
            if (request.getDisplayName() != null) {
                String trimmedName = request.getDisplayName().trim();
                if (trimmedName.length() > 100) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Display name must be at most 100 characters");
                }
                user.setDisplayName(trimmedName.isEmpty() ? user.getUsername() : trimmedName);
            }

            if (request.getAvatar() != null) {
                String trimmedAvatar = request.getAvatar().trim();
                user.setAvatar(trimmedAvatar.isEmpty() ? null : trimmedAvatar);
            }
        }

        User saved = userRepository.save(user);
        jwtUserCacheService.evict(saved.getUsername());
        broadcastProfileUpdateToConversations(saved.getId());
        return toUserInfo(saved);
    }

    public List<UserInfo> searchUsers(String query) {
        User currentUser = (User) SecurityContextHolder
                .getContext()
                .getAuthentication()
                .getPrincipal();

        String trimmed = query == null ? "" : query.trim();
        List<User> users = trimmed.isEmpty()
                ? userRepository.findTop20ByIdNot(currentUser.getId())
                : userRepository.searchByUsernameOrDisplayName(trimmed, currentUser.getId(), PageRequest.of(0, 20));

        return users.stream()
                .map(this::toUserInfo)
                .toList();
    }

    private void broadcastProfileUpdateToConversations(Long userId) {
        try {
            List<Conversation> conversations = conversationRepository.findDistinctByMembers_User_Id(userId);
            for (Conversation conversation : conversations) {
                Message lastMessage = null;
                if (conversation.getLastMessageId() != null && !conversation.getLastMessageId().isBlank()) {
                    lastMessage = messageRepository.findById(conversation.getLastMessageId()).orElse(null);
                }
                ConversationDto dto = ConversationMapper.toDto(conversation, lastMessage);
                List<Long> memberUserIds =
                        conversationMemberRepository.findUserIdsByConversationId(conversation.getId());
                for (Long memberUserId : memberUserIds) {
                    messagingTemplate.convertAndSend(
                            "/topic/users/" + memberUserId + "/conversations",
                            dto
                    );
                }
            }
        } catch (Exception ignored) {
        }
    }

    private UserInfo toUserInfo(User user) {
        String effectiveDisplayName = (user.getDisplayName() != null && !user.getDisplayName().isBlank())
                ? user.getDisplayName()
                : user.getUsername();

        return UserInfo.builder()
                .id(user.getId())
                .username(user.getUsername())
                .displayName(effectiveDisplayName)
                .avatar(user.getAvatar())
                .role(user.getRole())
                .createdAt(user.getCreatedAt())
                .build();
    }
}
