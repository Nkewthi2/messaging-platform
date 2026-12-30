package com.backend.messaging.controller;

import java.net.URI;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.backend.messaging.dto.media.GifSearchResponse;
import com.backend.messaging.dto.media.MediaUploadResponse;
import com.backend.messaging.service.GifSearchService;
import com.backend.messaging.service.MediaStorageService;

@RestController
@RequestMapping("/api/media")
public class MediaController {

    @Autowired
    private MediaStorageService mediaStorageService;

    @Autowired
    private GifSearchService gifSearchService;

    @PostMapping(value = "/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public MediaUploadResponse uploadImage(@RequestParam("file") MultipartFile file) {
        return mediaStorageService.uploadImage(file);
    }

    @GetMapping("/gifs")
    public GifSearchResponse searchGifs(
            @RequestParam(name = "q", required = false, defaultValue = "") String query,
            @RequestParam(name = "limit", required = false, defaultValue = "20") Integer limit,
            @RequestParam(name = "offset", required = false, defaultValue = "0") Integer offset
    ) {
        return gifSearchService.search(query, limit, offset);
    }

    @GetMapping("/view")
    public ResponseEntity<Void> viewImage(@RequestParam("key") String key) {
        String presignedUrl = mediaStorageService.generatePresignedGetUrl(key);
        return ResponseEntity.status(HttpStatus.FOUND)
                .location(URI.create(presignedUrl))
                .build();
    }
}
