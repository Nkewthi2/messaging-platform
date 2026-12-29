package com.backend.messaging.util;

import java.util.regex.Pattern;

public final class NameSanitizer {
    /**
     * Matches invisible/control/format characters and known blank-looking Unicode fillers
     * such as Hangul Filler (U+3164), Halfwidth Hangul Filler (U+FFA0),
     * Hangul Choseong/Jungseong Fillers (U+115F, U+1160), Braille Pattern Blank (U+2800),
     * Combining Grapheme Joiner (U+034F), Khmer Vowel Inherent (U+17B4, U+17B5),
     * Mongolian Vowel Separator (U+180E), and zero-width/format/control characters.
     */
    private static final Pattern INVISIBLE_CHARS = Pattern.compile(
            "[\\p{Cc}\\p{Cf}\\u034F\\u115F\\u1160\\u17B4\\u17B5\\u180E\\u2800\\u3164\\uFFA0]+"
    );

    private NameSanitizer() {
    }

    public static String sanitize(String raw) {
        if (raw == null) {
            return "";
        }
        return INVISIBLE_CHARS.matcher(raw).replaceAll("").strip();
    }

    public static boolean isBlankOrInvisible(String raw) {
        return sanitize(raw).isEmpty();
    }
}
