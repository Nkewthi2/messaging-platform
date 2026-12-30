package com.backend.messaging.dto.media;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class GifItemDto {
    private String id;
    private String title;
    private String previewUrl;
    private String url;
    private int width;
    private int height;
}
