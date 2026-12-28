package com.backend.messaging.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import com.backend.messaging.model.User;
import com.backend.messaging.repository.UserRepository;

import lombok.RequiredArgsConstructor;

@Component
@RequiredArgsConstructor
public class AdminAccountInitializer implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(AdminAccountInitializer.class);

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    @Value("${app.admin.username:admin}")
    private String adminUsername;

    @Value("${app.admin.password:admin123}")
    private String adminPassword;

    @Value("${app.admin.display-name:Administrator}")
    private String adminDisplayName;

    @Override
    public void run(String... args) {
        if (adminUsername == null || adminUsername.isBlank()
                || adminPassword == null || adminPassword.isBlank()) {
            return;
        }

        String trimmedUsername = adminUsername.trim();
        userRepository.findByUsername(trimmedUsername).ifPresentOrElse(
                existing -> {
                    if (!"ADMIN".equalsIgnoreCase(existing.getRole())) {
                        existing.setRole("ADMIN");
                        userRepository.save(existing);
                        log.info("Promoted existing account '{}' to ADMIN role", trimmedUsername);
                    }
                },
                () -> {
                    User admin = User.builder()
                            .username(trimmedUsername)
                            .displayName(adminDisplayName != null && !adminDisplayName.isBlank()
                                    ? adminDisplayName.trim()
                                    : trimmedUsername)
                            .password(passwordEncoder.encode(adminPassword))
                            .role("ADMIN")
                            .build();
                    userRepository.save(admin);
                    log.info("Created default ADMIN account '{}'", trimmedUsername);
                }
        );
    }
}
