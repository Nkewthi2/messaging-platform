package com.backend.messaging.controller;

import java.util.List;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.backend.messaging.dto.users.PresenceEvent;
import com.backend.messaging.dto.users.UpdateProfileRequest;
import com.backend.messaging.dto.users.UserInfo;
import com.backend.messaging.service.PresenceService;
import com.backend.messaging.service.UserService;

@RestController
@RequestMapping("/api/users")
public class UserController {
    @Autowired
    private UserService userService;

    @Autowired
    private PresenceService presenceService;

    @GetMapping("/me")
    public UserInfo getMe() {
        return userService.getMe();
    }

    @PutMapping("/me")
    public UserInfo updateMe(@RequestBody UpdateProfileRequest request) {
        return userService.updateMe(request);
    }

    @GetMapping("/search")
    public List<UserInfo> search(
            @RequestParam(name = "q", required = false, defaultValue = "") String query
    ) {
        return userService.searchUsers(query);
    }

    @GetMapping("/presence")
    public List<PresenceEvent> getPresence(
            @RequestParam(name = "ids", required = false) List<Long> ids
    ) {
        return presenceService.getPresence(ids);
    }
}
