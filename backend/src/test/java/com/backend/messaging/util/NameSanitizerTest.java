package com.backend.messaging.util;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class NameSanitizerTest {

    @Test
    void sanitize_rejectsInvisibleAndBlankFillers() {
        assertThat(NameSanitizer.sanitize("\u3164")).isEmpty(); // Hangul Filler ㅤ
        assertThat(NameSanitizer.sanitize("\u2800")).isEmpty(); // Braille Pattern Blank ⠀
        assertThat(NameSanitizer.sanitize("\u200B\u200C\uFEFF")).isEmpty(); // Zero-width chars
        assertThat(NameSanitizer.sanitize("   \u3164 \uFFA0  ")).isEmpty();
        assertThat(NameSanitizer.isBlankOrInvisible("\u3164")).isTrue();
    }

    @Test
    void sanitize_preservesValidVietnameseAndEmojiNames() {
        assertThat(NameSanitizer.sanitize("  Nguyễn Anh Đức  ")).isEqualTo("Nguyễn Anh Đức");
        assertThat(NameSanitizer.sanitize("\u3164Anh Đức\u200B")).isEqualTo("Anh Đức");
        assertThat(NameSanitizer.sanitize("Team 🚀")).isEqualTo("Team 🚀");
    }
}
