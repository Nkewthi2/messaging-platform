package com.backend.messaging.dto.media;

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
public class GifSearchResponse {
    @Builder.Default
    private List<GifItemDto> gifs = Collections.emptyList();
    private boolean hasMore;
    private int nextOffset;
}
