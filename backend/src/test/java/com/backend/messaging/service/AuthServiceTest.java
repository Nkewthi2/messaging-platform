package com.backend.messaging.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Date;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.server.ResponseStatusException;

import com.backend.messaging.dto.auth.AuthResponse;
import com.backend.messaging.dto.auth.ChangePasswordRequest;
import com.backend.messaging.dto.auth.LoginRequest;
import com.backend.messaging.dto.auth.RegisterRequest;
import com.backend.messaging.model.AuditAction;
import com.backend.messaging.model.AuditStatus;
import com.backend.messaging.model.User;
import com.backend.messaging.repository.UserRepository;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    @Mock
    private UserRepository userRepository;
    @Mock
    private JwtService jwtService;
    @Mock
    private PasswordEncoder encoder;
    @Mock
    private AuditLogService auditLogService;
    @Mock
    private JwtUserCacheService jwtUserCacheService;
    @Mock
    private TokenBlacklistService tokenBlacklistService;

    @InjectMocks
    private AuthService authService;

    private MockHttpServletRequest httpRequest;
    private User sampleUser;

    @BeforeEach
    void setUp() {
        httpRequest = new MockHttpServletRequest();
        httpRequest.setRemoteAddr("127.0.0.1");
        sampleUser = User.builder()
                .id(1L)
                .username("alice")
                .displayName("Alice")
                .password("$2a$10$encoded")
                .role("USER")
                .build();
    }

    @Test
    void login_success_returnsTokenAndRecordsAuditLog() {
        LoginRequest req = new LoginRequest();
        req.setUsername("  alice ");
        req.setPassword("secret123");

        when(userRepository.findByUsername("alice")).thenReturn(Optional.of(sampleUser));
        when(encoder.matches("secret123", "$2a$10$encoded")).thenReturn(true);
        when(jwtService.generateToken(sampleUser)).thenReturn("jwt-token-1");

        AuthResponse res = authService.login(req, httpRequest);

        assertThat(res.getAccessToken()).isEqualTo("jwt-token-1");
        verify(auditLogService).record(eq(1L), eq("alice"), eq(AuditAction.LOGIN_SUCCESS), eq(AuditStatus.SUCCESS), isNull(), eq(httpRequest));
    }

    @Test
    void login_blankUsername_throwsBadRequest() {
        LoginRequest req = new LoginRequest();
        req.setUsername("   ");
        req.setPassword("secret123");

        assertThatThrownBy(() -> authService.login(req, httpRequest))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
    }

    @Test
    void login_blankPassword_throwsBadRequest() {
        LoginRequest req = new LoginRequest();
        req.setUsername("alice");
        req.setPassword("");

        assertThatThrownBy(() -> authService.login(req, httpRequest))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
    }

    @Test
    void login_userNotFound_throwsNotFoundAndRecordsFailedAudit() {
        LoginRequest req = new LoginRequest();
        req.setUsername("ghost");
        req.setPassword("secret123");

        when(userRepository.findByUsername("ghost")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> authService.login(req, httpRequest))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND));

        verify(auditLogService).record(isNull(), eq("ghost"), eq(AuditAction.LOGIN_FAILED), eq(AuditStatus.FAILED), eq("USER_NOT_FOUND"), eq(httpRequest));
    }

    @Test
    void login_wrongPassword_throwsUnauthorizedAndRecordsFailedAudit() {
        LoginRequest req = new LoginRequest();
        req.setUsername("alice");
        req.setPassword("wrongpass");

        when(userRepository.findByUsername("alice")).thenReturn(Optional.of(sampleUser));
        when(encoder.matches("wrongpass", "$2a$10$encoded")).thenReturn(false);

        assertThatThrownBy(() -> authService.login(req, httpRequest))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED));

        verify(auditLogService).record(eq(1L), eq("alice"), eq(AuditAction.LOGIN_FAILED), eq(AuditStatus.FAILED), eq("WRONG_PASSWORD"), eq(httpRequest));
    }

    @Test
    void register_success_encodesPasswordSavesAndRecordsAudit() {
        RegisterRequest req = new RegisterRequest();
        req.setUsername("newuser");
        req.setPassword("password123");

        when(userRepository.findByUsername("newuser")).thenReturn(Optional.empty());
        when(encoder.encode("password123")).thenReturn("$2a$encoded");
        when(userRepository.save(any(User.class))).thenAnswer(inv -> {
            User u = inv.getArgument(0);
            u.setId(42L);
            return u;
        });

        Boolean result = authService.register(req, httpRequest);

        assertThat(result).isTrue();
        verify(userRepository).save(any(User.class));
        verify(auditLogService).record(eq(42L), eq("newuser"), eq(AuditAction.REGISTER_SUCCESS), eq(AuditStatus.SUCCESS), isNull(), eq(httpRequest));
    }

    @Test
    void register_invalidUsernameWithSpaces_throwsBadRequest() {
        RegisterRequest req = new RegisterRequest();
        req.setUsername("bad user");
        req.setPassword("password123");

        assertThatThrownBy(() -> authService.register(req, httpRequest))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
    }

    @Test
    void register_shortPassword_throwsBadRequest() {
        RegisterRequest req = new RegisterRequest();
        req.setUsername("validuser");
        req.setPassword("12345");

        assertThatThrownBy(() -> authService.register(req, httpRequest))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
    }

    @Test
    void register_duplicateUsername_throwsConflictAndRecordsFailedAudit() {
        RegisterRequest req = new RegisterRequest();
        req.setUsername("alice");
        req.setPassword("password123");

        when(userRepository.findByUsername("alice")).thenReturn(Optional.of(sampleUser));

        assertThatThrownBy(() -> authService.register(req, httpRequest))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode()).isEqualTo(HttpStatus.CONFLICT));

        verify(auditLogService).record(isNull(), eq("alice"), eq(AuditAction.REGISTER_FAILED), eq(AuditStatus.FAILED), eq("USERNAME_EXISTS"), eq(httpRequest));
    }

    @Test
    void changePassword_success_updatesPasswordEvictsCacheRevokesOldTokenAndReturnsFreshToken() {
        ChangePasswordRequest req = new ChangePasswordRequest();
        req.setCurrentPassword("oldpass");
        req.setNewPassword("newpass123");
        Date exp = new Date(System.currentTimeMillis() + 60_000);

        when(userRepository.findById(1L)).thenReturn(Optional.of(sampleUser));
        when(encoder.matches("oldpass", "$2a$10$encoded")).thenReturn(true);
        when(encoder.matches("newpass123", "$2a$10$encoded")).thenReturn(false);
        when(encoder.encode("newpass123")).thenReturn("$2a$new");
        when(jwtService.extractExpiration("old-jwt")).thenReturn(exp);
        when(auditLogService.hashTokenPrefix("old-jwt")).thenReturn("abcdef123456");
        when(jwtService.generateToken(sampleUser)).thenReturn("fresh-jwt");

        AuthResponse res = authService.changePassword(sampleUser, req, "old-jwt", httpRequest);

        assertThat(res.getAccessToken()).isEqualTo("fresh-jwt");
        assertThat(sampleUser.getPassword()).isEqualTo("$2a$new");
        verify(jwtUserCacheService).evict("alice");
        verify(tokenBlacklistService).revoke("old-jwt", exp);
        verify(auditLogService).record(eq(1L), eq("alice"), eq(AuditAction.TOKEN_REVOKED), eq(AuditStatus.SUCCESS), contains("PASSWORD_CHANGED"), eq(httpRequest));
        verify(auditLogService).record(eq(1L), eq("alice"), eq(AuditAction.PASSWORD_CHANGED), eq(AuditStatus.SUCCESS), isNull(), eq(httpRequest));
    }

    @Test
    void changePassword_wrongCurrentPassword_throwsBadRequestAndRecordsFailedAudit() {
        ChangePasswordRequest req = new ChangePasswordRequest();
        req.setCurrentPassword("wrong");
        req.setNewPassword("newpass123");

        when(userRepository.findById(1L)).thenReturn(Optional.of(sampleUser));
        when(encoder.matches("wrong", "$2a$10$encoded")).thenReturn(false);

        assertThatThrownBy(() -> authService.changePassword(sampleUser, req, "old-jwt", httpRequest))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));

        verify(auditLogService).record(eq(1L), eq("alice"), eq(AuditAction.PASSWORD_CHANGE_FAILED), eq(AuditStatus.FAILED), eq("WRONG_CURRENT_PASSWORD"), eq(httpRequest));
        verify(tokenBlacklistService, never()).revoke(anyString(), any());
    }

    @Test
    void changePassword_sameAsOldPassword_throwsBadRequest() {
        ChangePasswordRequest req = new ChangePasswordRequest();
        req.setCurrentPassword("samepass");
        req.setNewPassword("samepass");

        when(userRepository.findById(1L)).thenReturn(Optional.of(sampleUser));
        when(encoder.matches("samepass", "$2a$10$encoded")).thenReturn(true);

        assertThatThrownBy(() -> authService.changePassword(sampleUser, req, "old-jwt", httpRequest))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
    }

    @Test
    void changePassword_unauthenticated_throwsUnauthorized() {
        ChangePasswordRequest req = new ChangePasswordRequest();
        req.setCurrentPassword("old");
        req.setNewPassword("newpass123");

        assertThatThrownBy(() -> authService.changePassword(null, req, null, httpRequest))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED));
    }

    @Test
    void revokeToken_validToken_revokesAndRecordsAuditLog() {
        Date exp = new Date(System.currentTimeMillis() + 60_000);
        when(jwtService.extractExpiration("tok-1")).thenReturn(exp);
        when(jwtService.extractUsername("tok-1")).thenReturn("alice");
        when(userRepository.findByUsername("alice")).thenReturn(Optional.of(sampleUser));
        when(auditLogService.hashTokenPrefix("tok-1")).thenReturn("1234567890ab");

        authService.revokeToken("tok-1", httpRequest);

        verify(tokenBlacklistService).revoke("tok-1", exp);
        verify(auditLogService).record(eq(1L), eq("alice"), eq(AuditAction.TOKEN_REVOKED), eq(AuditStatus.SUCCESS), contains("LOGOUT"), eq(httpRequest));
    }

    @Test
    void revokeToken_blankToken_doesNothing() {
        authService.revokeToken("   ", httpRequest);

        verify(tokenBlacklistService, never()).revoke(anyString(), any());
        verify(auditLogService, never()).record(any(), any(), any(), any(), any(), any());
    }
}
