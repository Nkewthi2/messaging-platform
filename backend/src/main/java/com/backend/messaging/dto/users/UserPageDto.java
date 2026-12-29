package com.backend.messaging.dto.users;

import java.util.Collections;
import java.util.List;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UserPageDto {
    @Builder.Default
    private List<UserInfo> users = Collections.emptyList();
    private boolean hasMore;
    private int page;
    private int size;
}
