package com.backend.messaging.service;

import java.util.List;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;

import com.backend.messaging.dto.users.UserInfo;
import com.backend.messaging.model.User;
import com.backend.messaging.repository.UserRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class UserService {
    @Autowired
    private UserRepository userRepository;

    public UserInfo getMe() {
        User user = (User) SecurityContextHolder
                .getContext()
                .getAuthentication()
                .getPrincipal();

        return toUserInfo(user);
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