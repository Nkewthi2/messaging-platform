package com.backend.messaging.service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import com.backend.messaging.dto.audit.AuditLogDto;
import com.backend.messaging.dto.audit.AuditLogPageDto;
import com.backend.messaging.model.AuditAction;
import com.backend.messaging.model.AuditLog;
import com.backend.messaging.model.AuditStatus;
import com.backend.messaging.repository.AuditLogRepository;

import jakarta.persistence.criteria.Predicate;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class AuditLogService {

    private static final Logger log = LoggerFactory.getLogger(AuditLogService.class);
    private static final int MAX_PAGE_SIZE = 100;

    private final AuditLogRepository auditLogRepository;

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void record(
            Long userId,
            String username,
            AuditAction action,
            AuditStatus status,
            String details,
            HttpServletRequest request
    ) {
        try {
            String ip = extractClientIp(request);
            String userAgent = extractUserAgent(request);

            AuditLog entry = AuditLog.builder()
                    .userId(userId)
                    .username(truncate(username, 50))
                    .action(action)
                    .status(status)
                    .ipAddress(truncate(ip, 64))
                    .userAgent(truncate(userAgent, 255))
                    .details(details)
                    .build();

            auditLogRepository.save(entry);
        } catch (Exception ex) {
            log.warn("Failed to persist audit log (action={}, username={}): {}", action, username, ex.getMessage());
        }
    }

    public AuditLogPageDto getAdminLogs(
            Long userId,
            String username,
            AuditAction action,
            AuditStatus status,
            int page,
            int size
    ) {
        Pageable pageable = buildPageable(page, size);
        String trimmedUsername = (username == null || username.isBlank()) ? null : username.trim().toLowerCase();

        Specification<AuditLog> spec = (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            if (userId != null) {
                predicates.add(cb.equal(root.get("userId"), userId));
            }
            if (trimmedUsername != null) {
                predicates.add(cb.like(cb.lower(root.get("username")), "%" + trimmedUsername + "%"));
            }
            if (action != null) {
                predicates.add(cb.equal(root.get("action"), action));
            }
            if (status != null) {
                predicates.add(cb.equal(root.get("status"), status));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        };

        Page<AuditLog> result = auditLogRepository.findAll(spec, pageable);
        return toPageDto(result);
    }

    public String hashTokenPrefix(String token) {
        if (token == null || token.isBlank()) {
            return "";
        }
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] bytes = digest.digest(token.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(bytes).substring(0, 12);
        } catch (NoSuchAlgorithmException e) {
            return "";
        }
    }

    private Pageable buildPageable(int page, int size) {
        int safePage = Math.max(0, page);
        int safeSize = (size <= 0) ? 20 : Math.min(size, MAX_PAGE_SIZE);
        return PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.DESC, "createdAt"));
    }

    private AuditLogPageDto toPageDto(Page<AuditLog> result) {
        return AuditLogPageDto.builder()
                .items(result.getContent().stream().map(AuditLogDto::from).toList())
                .page(result.getNumber())
                .size(result.getSize())
                .totalElements(result.getTotalElements())
                .totalPages(result.getTotalPages())
                .hasMore(result.hasNext())
                .build();
    }

    private String extractClientIp(HttpServletRequest request) {
        if (request == null) return null;
        String xff = request.getHeader("X-Forwarded-For");
        if (xff != null && !xff.isBlank()) {
            return xff.split(",")[0].trim();
        }
        String realIp = request.getHeader("X-Real-IP");
        if (realIp != null && !realIp.isBlank()) {
            return realIp.trim();
        }
        return request.getRemoteAddr();
    }

    private String extractUserAgent(HttpServletRequest request) {
        if (request == null) return null;
        return request.getHeader("User-Agent");
    }

    private String truncate(String value, int maxLen) {
        if (value == null) return null;
        return value.length() <= maxLen ? value : value.substring(0, maxLen);
    }
}
