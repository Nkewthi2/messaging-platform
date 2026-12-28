package com.backend.messaging.service;

import java.util.Date;

import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import com.backend.messaging.dto.auth.AuthResponse;
import com.backend.messaging.dto.auth.ChangePasswordRequest;
import com.backend.messaging.dto.auth.LoginRequest;
import com.backend.messaging.dto.auth.RegisterRequest;
import com.backend.messaging.model.AuditAction;
import com.backend.messaging.model.AuditStatus;
import com.backend.messaging.model.User;
import com.backend.messaging.repository.UserRepository;

import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class AuthService {
	private final UserRepository userRepository;
	private final JwtService jwtService;
	private final PasswordEncoder encoder;
	private final AuditLogService auditLogService;
	private final JwtUserCacheService jwtUserCacheService;
	private final TokenBlacklistService tokenBlacklistService;

	public AuthResponse login(LoginRequest request, HttpServletRequest httpRequest) {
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

		User user = userRepository.findByUsername(username).orElse(null);
		if (user == null) {
			auditLogService.record(
					null,
					username,
					AuditAction.LOGIN_FAILED,
					AuditStatus.FAILED,
					"USER_NOT_FOUND",
					httpRequest
			);
			throw new ResponseStatusException(HttpStatus.NOT_FOUND, "AUTH_USER_NOT_FOUND");
		}

		if (!encoder.matches(password, user.getPassword())) {
			auditLogService.record(
					user.getId(),
					user.getUsername(),
					AuditAction.LOGIN_FAILED,
					AuditStatus.FAILED,
					"WRONG_PASSWORD",
					httpRequest
			);
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "AUTH_WRONG_PASSWORD");
		}

		String accessToken = jwtService.generateToken(user);
		auditLogService.record(
				user.getId(),
				user.getUsername(),
				AuditAction.LOGIN_SUCCESS,
				AuditStatus.SUCCESS,
				null,
				httpRequest
		);

		return AuthResponse.builder()
				.accessToken(accessToken)
				.build();
	}

	public Boolean register(RegisterRequest request, HttpServletRequest httpRequest) {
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
			auditLogService.record(
					null,
					username,
					AuditAction.REGISTER_FAILED,
					AuditStatus.FAILED,
					"USERNAME_EXISTS",
					httpRequest
			);
			throw new ResponseStatusException(HttpStatus.CONFLICT, "AUTH_USERNAME_EXISTS");
		}

		User user = User.builder()
				.username(username)
				.password(encoder.encode(password))
				.build();

		User saved = userRepository.save(user);
		auditLogService.record(
				saved.getId(),
				saved.getUsername(),
				AuditAction.REGISTER_SUCCESS,
				AuditStatus.SUCCESS,
				null,
				httpRequest
		);
		return true;
	}

	public AuthResponse changePassword(
			User currentUser,
			ChangePasswordRequest request,
			String currentToken,
			HttpServletRequest httpRequest
	) {
		if (currentUser == null || currentUser.getId() == null) {
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "UNAUTHENTICATED");
		}

		String currentPassword = request != null && request.getCurrentPassword() != null
				? request.getCurrentPassword()
				: "";
		String newPassword = request != null && request.getNewPassword() != null
				? request.getNewPassword()
				: "";

		if (currentPassword.isEmpty()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "AUTH_CURRENT_PASSWORD_REQUIRED");
		}
		if (newPassword.isEmpty()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "AUTH_PASSWORD_REQUIRED");
		}
		if (newPassword.length() < 6) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "AUTH_PASSWORD_TOO_SHORT");
		}

		User managedUser = userRepository.findById(currentUser.getId())
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "AUTH_USER_NOT_FOUND"));

		if (!encoder.matches(currentPassword, managedUser.getPassword())) {
			auditLogService.record(
					managedUser.getId(),
					managedUser.getUsername(),
					AuditAction.PASSWORD_CHANGE_FAILED,
					AuditStatus.FAILED,
					"WRONG_CURRENT_PASSWORD",
					httpRequest
			);
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "AUTH_WRONG_CURRENT_PASSWORD");
		}

		if (encoder.matches(newPassword, managedUser.getPassword())) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "AUTH_SAME_PASSWORD");
		}

		managedUser.setPassword(encoder.encode(newPassword));
		userRepository.save(managedUser);
		jwtUserCacheService.evict(managedUser.getUsername());

		if (currentToken != null && !currentToken.isBlank()) {
			try {
				Date expiration = jwtService.extractExpiration(currentToken);
				tokenBlacklistService.revoke(currentToken, expiration);
				auditLogService.record(
						managedUser.getId(),
						managedUser.getUsername(),
						AuditAction.TOKEN_REVOKED,
						AuditStatus.SUCCESS,
						"reason=PASSWORD_CHANGED,tokenHash=" + auditLogService.hashTokenPrefix(currentToken),
						httpRequest
				);
			} catch (RuntimeException ignored) {
			}
		}

		auditLogService.record(
				managedUser.getId(),
				managedUser.getUsername(),
				AuditAction.PASSWORD_CHANGED,
				AuditStatus.SUCCESS,
				null,
				httpRequest
		);

		String freshToken = jwtService.generateToken(managedUser);
		return AuthResponse.builder()
				.accessToken(freshToken)
				.build();
	}

	public void revokeToken(String token, HttpServletRequest httpRequest) {
		if (token == null || token.isBlank()) {
			return;
		}
		try {
			Date expiration = jwtService.extractExpiration(token);
			tokenBlacklistService.revoke(token, expiration);

			String username = null;
			Long userId = null;
			try {
				username = jwtService.extractUsername(token);
				if (username != null) {
					userId = userRepository.findByUsername(username).map(User::getId).orElse(null);
				}
			} catch (RuntimeException ignored) {
			}

			auditLogService.record(
					userId,
					username,
					AuditAction.TOKEN_REVOKED,
					AuditStatus.SUCCESS,
					"reason=LOGOUT,tokenHash=" + auditLogService.hashTokenPrefix(token),
					httpRequest
			);
		} catch (RuntimeException ignored) {
		}
	}
}
