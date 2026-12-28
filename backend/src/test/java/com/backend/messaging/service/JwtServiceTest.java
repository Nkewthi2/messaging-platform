package com.backend.messaging.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.Date;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import com.backend.messaging.model.User;

import io.jsonwebtoken.ExpiredJwtException;

class JwtServiceTest {

    private JwtService jwtService;
    private User alice;

    @BeforeEach
    void setUp() {
        jwtService = new JwtService();
        ReflectionTestUtils.setField(
                jwtService,
                "secretKey",
                "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWYwMTIzNDU2Nzg5YWJjZGVm"
        );
        ReflectionTestUtils.setField(jwtService, "jwtExpiration", 3_600_000L);

        alice = User.builder().id(1L).username("alice").role("USER").build();
    }

    @Test
    void generateAndValidateToken_validForSameUser() {
        String token = jwtService.generateToken(alice);

        assertThat(jwtService.extractUsername(token)).isEqualTo("alice");
        assertThat(jwtService.extractExpiration(token)).isAfter(new Date());
        assertThat(jwtService.isTokenValid(token, alice)).isTrue();
    }

    @Test
    void isTokenValid_differentUser_returnsFalse() {
        String token = jwtService.generateToken(alice);
        User bob = User.builder().id(2L).username("bob").role("USER").build();

        assertThat(jwtService.isTokenValid(token, bob)).isFalse();
    }

    @Test
    void expiredToken_throwsExpiredJwtException() {
        ReflectionTestUtils.setField(jwtService, "jwtExpiration", -1000L);
        String expiredToken = jwtService.generateToken(alice);

        assertThatThrownBy(() -> jwtService.extractUsername(expiredToken))
                .isInstanceOf(ExpiredJwtException.class);
    }
}
