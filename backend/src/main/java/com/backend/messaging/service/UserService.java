package com.backend.messaging.service;

import java.util.List;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import com.backend.messaging.dto.users.UpdateProfileRequest;
import com.backend.messaging.dto.users.UserInfo;
import com.backend.messaging.model.User;
import com.backend.messaging.repository.UserRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class UserService {
    @Autowired
    private UserRepository userRepository;

    @Autowired
    private JwtUserCacheService jwtUserCacheService;

    public UserInfo getMe() {
        User currentUser = (User) SecurityContextHolder
                .getContext()
                .getAuthentication()
                .getPrincipal();

        User freshUser = userRepository.findById(currentUser.getId()).orElse(currentUser);
        return toUserInfo(freshUser);
    }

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