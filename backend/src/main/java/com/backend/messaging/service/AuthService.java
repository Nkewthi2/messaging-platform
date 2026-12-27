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

		if (username.isEmpty()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "AUTH_USERNAME_REQUIRED");
		}
		if (password.isEmpty()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "AUTH_PASSWORD_REQUIRED");
		}

		User user = userRepository.findByUsername(username)
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "AUTH_USER_NOT_FOUND"));

		if (!encoder.matches(password, user.getPassword())) {
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "AUTH_WRONG_PASSWORD");
		}

		String accessToken = jwtService.generateToken(user);
		return AuthResponse.builder()
				.accessToken(accessToken)
				.build();
	}

	public Boolean register(RegisterRequest request) {
		if (request == null) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "AUTH_USERNAME_REQUIRED");
		}

		String username = request.getUsername() == null ? "" : request.getUsername().trim();
		String password = request.getPassword() == null ? "" : request.getPassword();

		if (username.isEmpty()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "AUTH_USERNAME_REQUIRED");
		}
		if (username.length() < 3 || username.length() > 50 || username.matches(".*\\s+.*")) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "AUTH_USERNAME_INVALID");
		}
		if (password.isEmpty()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "AUTH_PASSWORD_REQUIRED");
		}
		if (password.length() < 6) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "AUTH_PASSWORD_TOO_SHORT");
		}
		if (userRepository.findByUsername(username).isPresent()) {
			throw new ResponseStatusException(HttpStatus.CONFLICT, "AUTH_USERNAME_EXISTS");
		}

		User user = User.builder()
				.username(username)
				.password(encoder.encode(password))
				.build();

		userRepository.save(user);
		return true;
	}
}
