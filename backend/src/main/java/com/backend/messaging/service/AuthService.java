package com.backend.messaging.service;

import com.backend.messaging.dto.auth.AuthResponse;
import com.backend.messaging.dto.auth.LoginRequest;
import com.backend.messaging.dto.auth.RegisterRequest;
import com.backend.messaging.model.User;
import com.backend.messaging.repository.UserRepository;

import lombok.RequiredArgsConstructor;

import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
@RequiredArgsConstructor
public class AuthService {
	private final UserRepository userRepository;
	private final JwtService jwtService;
	private final PasswordEncoder encoder;

	public AuthResponse login(LoginRequest request) {
		String username = request != null && request.getUsername() != null
				? request.getUsername().trim()
				: "";
		String password = request != null && request.getPassword() != null
				? request.getPassword()
				: "";

		User user = userRepository.findByUsername(username)
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid credentials"));

		if (!encoder.matches(password, user.getPassword())) {
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid credentials");
		}

		String accessToken = jwtService.generateToken(user);
		return AuthResponse.builder()
				.accessToken(accessToken)
				.build();
	}

	public Boolean register(RegisterRequest request) {
		if (request == null) {
			return false;
		}

		String username = request.getUsername() == null ? "" : request.getUsername().trim();
		String password = request.getPassword();

		if (username.isEmpty()) {
			return false;
		}

		if (password == null || password.trim().isEmpty()) {
			return false;
		}

		if (userRepository.findByUsername(username).isPresent()) {
			return false;
		}

		User user = User.builder()
				.username(username)
				.password(encoder.encode(password))
				.build();

		userRepository.save(user);
		return true;
	}
}
