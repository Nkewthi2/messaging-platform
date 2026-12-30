package com.backend.messaging.model;

import java.util.List;

public enum MessageType {
    TEXT,
    IMAGE,
    TEXT_IMAGE,
    GIF;

    public static MessageType resolveFromBlocks(List<MessageBlock> blocks) {
        if (blocks == null || blocks.isEmpty()) {
            return TEXT;
        }

        boolean hasText = false;
        boolean hasImage = false;
        boolean hasGif = false;

        for (MessageBlock block : blocks) {
            if (block == null || block.getType() == null) {
                continue;
            }
            if (block.getType() == MessageBlockType.TEXT
                    && block.getText() != null
                    && !block.getText().isBlank()) {
                hasText = true;
            } else if (block.getType() == MessageBlockType.GIF
                    && block.getUrl() != null
                    && !block.getUrl().isBlank()) {
                hasGif = true;
            } else if (block.getType() == MessageBlockType.IMAGE
                    && block.getUrl() != null
                    && !block.getUrl().isBlank()) {
                if (isLikelyGifUrl(block.getUrl())) {
                    hasGif = true;
                } else {
                    hasImage = true;
                }
            }
        }

        if (hasText && (hasImage || hasGif)) {
            return TEXT_IMAGE;
        }
        if (hasGif && !hasImage) {
            return GIF;
        }
        if (hasImage) {
            return IMAGE;
        }
        return TEXT;
    }

    private static boolean isLikelyGifUrl(String url) {
        String lower = url.toLowerCase();
        int queryIdx = lower.indexOf('?');
        String path = queryIdx >= 0 ? lower.substring(0, queryIdx) : lower;
        return path.endsWith(".gif") || lower.contains("giphy.com");
    }
}
