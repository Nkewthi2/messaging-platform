package com.backend.messaging.dto.audit;

import java.time.LocalDateTime;

import com.backend.messaging.model.AuditAction;
import com.backend.messaging.model.AuditLog;
import com.backend.messaging.model.AuditStatus;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AuditLogDto {
    private Long id;
    private Long userId;
    private String username;
    private AuditAction action;
    private AuditStatus status;
    private String ipAddress;
    private String userAgent;
    private String details;
    private LocalDateTime createdAt;

    public static AuditLogDto from(AuditLog log) {
        return AuditLogDto.builder()
                .id(log.getId())
                .userId(log.getUserId())
                .username(log.getUsername())
                .action(log.getAction())
                .status(log.getStatus())
                .ipAddress(log.getIpAddress())
                .userAgent(log.getUserAgent())
                .details(log.getDetails())
                .createdAt(log.getCreatedAt())
                .build();
    }
}
