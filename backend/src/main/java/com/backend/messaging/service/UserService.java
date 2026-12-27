package com.backend.messaging.service;

import java.util.List;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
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
    private PasswordEncoder passwordEncoder;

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
            if (request.getAvatar() != null) {
                String trimmedAvatar = request.getAvatar().trim();
                user.setAvatar(trimmedAvatar.isEmpty() ? null : trimmedAvatar);
            }

            if (request.getNewPassword() != null && !request.getNewPassword().isBlank()) {
                if (request.getCurrentPassword() == null
                        || !passwordEncoder.matches(request.getCurrentPassword(), user.getPassword())) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Current password is incorrect");
                }
                user.setPassword(passwordEncoder.encode(request.getNewPassword()));
            }
        }

        User saved = userRepository.save(user);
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
                : userRepository.findTop20ByUsernameContainingIgnoreCaseAndIdNot(trimmed, currentUser.getId());

        return users.stream()
                .map(this::toUserInfo)
                .toList();
    }

    private UserInfo toUserInfo(User user) {
        return UserInfo.builder()
                .id(user.getId())
                .username(user.getUsername())
                .avatar(user.getAvatar())
                .createdAt(user.getCreatedAt())
                .build();
    }
}