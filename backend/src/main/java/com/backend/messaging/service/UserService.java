package com.backend.messaging.service;

import java.util.List;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Slice;
import org.springframework.http.HttpStatus;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.backend.messaging.dto.conversation.ConversationDto;
import com.backend.messaging.dto.users.UpdateProfileRequest;
import com.backend.messaging.dto.users.UserInfo;
import com.backend.messaging.dto.users.UserPageDto;
import com.backend.messaging.mapper.ConversationMapper;
import com.backend.messaging.model.Conversation;
import com.backend.messaging.model.Message;
import com.backend.messaging.model.User;
import com.backend.messaging.repository.ConversationMemberRepository;
import com.backend.messaging.repository.ConversationRepository;
import com.backend.messaging.repository.MessageRepository;
import com.backend.messaging.repository.UserRepository;
import com.backend.messaging.util.NameSanitizer;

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
                String sanitizedName = NameSanitizer.sanitize(request.getDisplayName());
                if (sanitizedName.isEmpty()) {
                    throw new ResponseStatusException(
                            HttpStatus.BAD_REQUEST,
                            "Tên người dùng không hợp lệ."
                    );
                }
                if (sanitizedName.length() > 100) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Display name must be at most 100 characters");
                }
                user.setDisplayName(sanitizedName);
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

    private static final int DEFAULT_SEARCH_PAGE_SIZE = 15;
    private static final int MAX_SEARCH_PAGE_SIZE = 50;

    public UserPageDto searchUsers(String query, Integer page, Integer size) {
        User currentUser = (User) SecurityContextHolder
                .getContext()
                .getAuthentication()
                .getPrincipal();

        int safePage = (page == null || page < 0) ? 0 : page;
        int safeSize = (size == null || size <= 0)
                ? DEFAULT_SEARCH_PAGE_SIZE
                : Math.min(size, MAX_SEARCH_PAGE_SIZE);

        String trimmed = query == null ? "" : query.trim();
        PageRequest pageable = PageRequest.of(safePage, safeSize);
        Slice<User> slice = trimmed.isEmpty()
                ? userRepository.findByIdNotOrderByIdAsc(currentUser.getId(), pageable)
                : userRepository.searchByUsernameOrDisplayName(trimmed, currentUser.getId(), pageable);

        List<UserInfo> users = slice.getContent().stream()
                .map(this::toUserInfo)
                .toList();

        return UserPageDto.builder()
                .users(users)
                .hasMore(slice.hasNext())
                .page(safePage)
                .size(safeSize)
                .build();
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
        String sanitizedDisplayName = NameSanitizer.sanitize(user.getDisplayName());
        String effectiveDisplayName = !sanitizedDisplayName.isEmpty()
                ? sanitizedDisplayName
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
