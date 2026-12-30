package com.backend.messaging.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.server.ResponseStatusException;

class MediaStorageServiceTest {

    @Test
    void uploadImage_emptyFile_throwsBadRequest() {
        MediaStorageService service = new MediaStorageService();
        MockMultipartFile empty = new MockMultipartFile("file", "a.png", "image/png", new byte[0]);

        assertThatThrownBy(() -> service.uploadImage(empty))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode())
                        .isEqualTo(HttpStatus.BAD_REQUEST));
    }

    @Test
    void uploadImage_unsupportedType_throwsBadRequest() {
        MediaStorageService service = new MediaStorageService();
        MockMultipartFile pdf = new MockMultipartFile("file", "doc.pdf", "application/pdf", new byte[] {1, 2, 3});

        assertThatThrownBy(() -> service.uploadImage(pdf))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode())
                        .isEqualTo(HttpStatus.BAD_REQUEST));
    }

    @Test
    void uploadImage_missingS3Config_throwsServiceUnavailable() {
        MediaStorageService service = new MediaStorageService();
        MockMultipartFile img = new MockMultipartFile("file", "pic.png", "image/png", new byte[] {1, 2, 3});

        assertThatThrownBy(() -> service.uploadImage(img))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode())
                        .isEqualTo(HttpStatus.SERVICE_UNAVAILABLE));
    }

    @Test
    void buildPublicUrl_prefersPublicUrlElsePresignedRedirectPath() {
        MediaStorageService service = new MediaStorageService();
        ReflectionTestUtils.setField(service, "bucket", "chat-bucket");
        ReflectionTestUtils.setField(service, "region", "us-west-004");

        ReflectionTestUtils.setField(service, "publicUrl", "https://f004.backblazeb2.com/file/chat-bucket/");
        assertThat(service.buildPublicUrl("chat/2026/12/a.png"))
                .isEqualTo("https://f004.backblazeb2.com/file/chat-bucket/chat/2026/12/a.png");

        ReflectionTestUtils.setField(service, "publicUrl", "");
        assertThat(service.buildPublicUrl("chat/2026/12/a.png"))
                .isEqualTo("/api/media/view?key=chat/2026/12/a.png");
    }
}
