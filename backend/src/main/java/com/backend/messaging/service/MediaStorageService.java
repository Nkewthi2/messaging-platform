package com.backend.messaging.service;

import java.io.IOException;
import java.net.URI;
import java.time.Duration;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Map;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import com.backend.messaging.dto.media.MediaUploadResponse;

import jakarta.annotation.PreDestroy;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3ClientBuilder;
import software.amazon.awssdk.services.s3.S3Configuration;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;

@Service
public class MediaStorageService {
    private static final Logger log = LoggerFactory.getLogger(MediaStorageService.class);
    public static final long MAX_IMAGE_SIZE_BYTES = 10L * 1024 * 1024; // 10 MB

    private static final Map<String, String> ALLOWED_CONTENT_TYPES = Map.of(
            "image/jpeg", "jpg",
            "image/jpg", "jpg",
            "image/png", "png",
            "image/webp", "webp",
            "image/gif", "gif"
    );

    private static final DateTimeFormatter FOLDER_FORMATTER = DateTimeFormatter.ofPattern("yyyy/MM");

    @Value("${app.storage.s3.endpoint:}")
    private String endpoint;

    @Value("${app.storage.s3.region:us-east-1}")
    private String region;

    @Value("${app.storage.s3.bucket:}")
    private String bucket;

    @Value("${app.storage.s3.access-key:}")
    private String accessKey;

    @Value("${app.storage.s3.secret-key:}")
    private String secretKey;

    @Value("${app.storage.s3.public-url:}")
    private String publicUrl;

    @Value("${app.storage.s3.path-style-access:true}")
    private boolean pathStyleAccess;

    private volatile S3Client s3Client;
    private volatile S3Presigner s3Presigner;

    public MediaUploadResponse uploadImage(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Vui lòng chọn tệp hình ảnh.");
        }
        if (file.getSize() > MAX_IMAGE_SIZE_BYTES) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Ảnh không được vượt quá 10MB.");
        }

        String rawContentType = file.getContentType();
        String normalizedContentType = rawContentType == null ? "" : rawContentType.trim().toLowerCase();
        String ext = ALLOWED_CONTENT_TYPES.get(normalizedContentType);
        if (ext == null) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Chỉ hỗ trợ định dạng ảnh JPG, PNG, WEBP hoặc GIF."
            );
        }

        S3Client client = getOrCreateClient();
        String datePrefix = LocalDate.now().format(FOLDER_FORMATTER);
        String key = "chat/" + datePrefix + "/" + UUID.randomUUID() + "." + ext;

        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Không thể đọc dữ liệu ảnh.");
        }

        try {
            PutObjectRequest putRequest = PutObjectRequest.builder()
                    .bucket(bucket.trim())
                    .key(key)
                    .contentType(normalizedContentType)
                    .contentLength((long) bytes.length)
                    .build();

            client.putObject(putRequest, RequestBody.fromBytes(bytes));
        } catch (Exception ex) {
            log.error("Failed to upload image to S3 storage: {}", ex.getMessage(), ex);
            throw new ResponseStatusException(
                    HttpStatus.BAD_GATEWAY,
                    "Không thể tải ảnh lên kho lưu trữ. Vui lòng thử lại."
            );
        }

        String url = buildPublicUrl(key);
        return MediaUploadResponse.builder()
                .url(url)
                .key(key)
                .contentType(normalizedContentType)
                .size(bytes.length)
                .build();
    }

    public String generatePresignedGetUrl(String key) {
        if (key == null || key.isBlank() || key.contains("..") || !key.startsWith("chat/")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid media key");
        }
        S3Presigner presigner = getOrCreatePresigner();
        GetObjectRequest getRequest = GetObjectRequest.builder()
                .bucket(bucket.trim())
                .key(key.trim())
                .build();
        GetObjectPresignRequest presignRequest = GetObjectPresignRequest.builder()
                .signatureDuration(Duration.ofMinutes(15))
                .getObjectRequest(getRequest)
                .build();
        return presigner.presignGetObject(presignRequest).url().toString();
    }

    String buildPublicUrl(String key) {
        String cleanKey = key.startsWith("/") ? key.substring(1) : key;
        if (publicUrl != null && !publicUrl.isBlank()) {
            String base = stripTrailingSlash(publicUrl.trim());
            return base + "/" + cleanKey;
        }
        // Default for private S3 buckets (e.g. Backblaze B2 free private bucket):
        // return backend presigned-redirect path so <img> tags work without needing a public bucket.
        return "/api/media/view?key=" + cleanKey;
    }

    private S3Presigner getOrCreatePresigner() {
        validateS3Credentials();
        if (s3Presigner == null) {
            synchronized (this) {
                if (s3Presigner == null) {
                    String safeRegion = (region == null || region.isBlank()) ? "us-east-1" : region.trim();
                    S3Presigner.Builder builder = S3Presigner.builder()
                            .region(Region.of(safeRegion))
                            .credentialsProvider(StaticCredentialsProvider.create(
                                    AwsBasicCredentials.create(accessKey.trim(), secretKey.trim())
                            ))
                            .serviceConfiguration(S3Configuration.builder()
                                    .pathStyleAccessEnabled(pathStyleAccess)
                                    .build());

                    if (endpoint != null && !endpoint.isBlank()) {
                        builder.endpointOverride(URI.create(endpoint.trim()));
                    }

                    s3Presigner = builder.build();
                }
            }
        }
        return s3Presigner;
    }

    private void validateS3Credentials() {
        if (bucket == null || bucket.isBlank()
                || accessKey == null || accessKey.isBlank()
                || secretKey == null || secretKey.isBlank()) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "Dịch vụ lưu trữ ảnh (S3) chưa được cấu hình."
            );
        }
    }

    private S3Client getOrCreateClient() {
        validateS3Credentials();

        if (s3Client == null) {
            synchronized (this) {
                if (s3Client == null) {
                    String safeRegion = (region == null || region.isBlank()) ? "us-east-1" : region.trim();
                    S3ClientBuilder builder = S3Client.builder()
                            .region(Region.of(safeRegion))
                            .credentialsProvider(StaticCredentialsProvider.create(
                                    AwsBasicCredentials.create(accessKey.trim(), secretKey.trim())
                            ))
                            .serviceConfiguration(S3Configuration.builder()
                                    .pathStyleAccessEnabled(pathStyleAccess)
                                    .build());

                    if (endpoint != null && !endpoint.isBlank()) {
                        builder.endpointOverride(URI.create(endpoint.trim()));
                    }

                    s3Client = builder.build();
                }
            }
        }
        return s3Client;
    }

    private String stripTrailingSlash(String value) {
        int end = value.length();
        while (end > 0 && value.charAt(end - 1) == '/') {
            end--;
        }
        return value.substring(0, end);
    }

    @PreDestroy
    public void close() {
        if (s3Client != null) {
            try {
                s3Client.close();
            } catch (Exception ignored) {
            }
        }
        if (s3Presigner != null) {
            try {
                s3Presigner.close();
            } catch (Exception ignored) {
            }
        }
    }
}
