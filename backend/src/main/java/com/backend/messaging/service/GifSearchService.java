package com.backend.messaging.service;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import com.backend.messaging.dto.media.GifItemDto;
import com.backend.messaging.dto.media.GifSearchResponse;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

@Service
public class GifSearchService {
    private static final Logger log = LoggerFactory.getLogger(GifSearchService.class);
    private static final String GIPHY_BASE_URL = "https://api.giphy.com/v1/gifs";
    private static final int DEFAULT_LIMIT = 20;
    private static final int MAX_LIMIT = 30;

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(5))
            .build();
    private final ObjectMapper objectMapper = new ObjectMapper();

    @Value("${app.media.giphy-api-key:}")
    private String giphyApiKey;

    public GifSearchResponse search(String query, Integer limit, Integer offset) {
        if (giphyApiKey == null || giphyApiKey.isBlank()) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "Dịch vụ tìm kiếm GIF chưa được cấu hình (thiếu GIPHY_API_KEY)."
            );
        }

        int safeLimit = (limit == null || limit <= 0) ? DEFAULT_LIMIT : Math.min(limit, MAX_LIMIT);
        int safeOffset = (offset == null || offset < 0) ? 0 : offset;
        String trimmedQuery = query == null ? "" : query.trim();

        StringBuilder url = new StringBuilder(GIPHY_BASE_URL);
        if (trimmedQuery.isEmpty()) {
            url.append("/trending?api_key=")
                    .append(URLEncoder.encode(giphyApiKey.trim(), StandardCharsets.UTF_8));
        } else {
            url.append("/search?api_key=")
                    .append(URLEncoder.encode(giphyApiKey.trim(), StandardCharsets.UTF_8))
                    .append("&q=")
                    .append(URLEncoder.encode(trimmedQuery, StandardCharsets.UTF_8));
        }
        url.append("&limit=").append(safeLimit)
                .append("&offset=").append(safeOffset)
                .append("&rating=pg-13");

        try {
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(url.toString()))
                    .timeout(Duration.ofSeconds(8))
                    .GET()
                    .build();

            HttpResponse<String> response =
                    httpClient.send(request, HttpResponse.BodyHandlers.ofString());

            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                log.warn("GIPHY API returned status {}: {}", response.statusCode(), response.body());
                throw new ResponseStatusException(
                        HttpStatus.BAD_GATEWAY,
                        "Không thể tải danh sách GIF từ GIPHY."
                );
            }

            JsonNode root = objectMapper.readTree(response.body());
            JsonNode data = root.path("data");
            List<GifItemDto> gifs = new ArrayList<>();

            if (data.isArray()) {
                for (JsonNode item : data) {
                    JsonNode images = item.path("images");
                    JsonNode previewNode = pickNode(images, "fixed_width", "fixed_width_small", "downsized");
                    JsonNode fullNode = pickNode(images, "downsized_medium", "fixed_height", "original");

                    String previewUrl = previewNode.path("url").asText("");
                    String fullUrl = fullNode.path("url").asText("");
                    if (fullUrl.isBlank()) {
                        fullUrl = previewUrl;
                    }
                    if (previewUrl.isBlank()) {
                        previewUrl = fullUrl;
                    }
                    if (fullUrl.isBlank()) {
                        continue;
                    }

                    gifs.add(GifItemDto.builder()
                            .id(item.path("id").asText(""))
                            .title(item.path("title").asText(""))
                            .previewUrl(previewUrl)
                            .url(fullUrl)
                            .width(previewNode.path("width").asInt(200))
                            .height(previewNode.path("height").asInt(150))
                            .build());
                }
            }

            JsonNode pagination = root.path("pagination");
            int totalCount = pagination.path("total_count").asInt(0);
            int count = pagination.path("count").asInt(gifs.size());
            int nextOffset = safeOffset + count;
            boolean hasMore = count > 0 && nextOffset < totalCount;

            return GifSearchResponse.builder()
                    .gifs(gifs)
                    .hasMore(hasMore)
                    .nextOffset(nextOffset)
                    .build();
        } catch (ResponseStatusException ex) {
            throw ex;
        } catch (Exception ex) {
            log.error("Failed to fetch GIFs from GIPHY: {}", ex.getMessage(), ex);
            throw new ResponseStatusException(
                    HttpStatus.BAD_GATEWAY,
                    "Không thể kết nối kho GIF. Vui lòng thử lại."
            );
        }
    }

    private JsonNode pickNode(JsonNode images, String... keys) {
        for (String key : keys) {
            JsonNode candidate = images.path(key);
            if (!candidate.isMissingNode() && !candidate.path("url").asText("").isBlank()) {
                return candidate;
            }
        }
        return images.path("original");
    }
}
