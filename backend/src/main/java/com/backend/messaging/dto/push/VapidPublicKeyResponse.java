package com.backend.messaging.dto.push;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class VapidPublicKeyResponse {
    private boolean enabled;
    private String publicKey;
}
