package com.suwontrip.app.auth.security;

import java.util.Locale;
import java.util.regex.Pattern;

public final class LoginIds {
    private static final Pattern OUTER_WHITESPACE = Pattern.compile("^[\\p{Z}\\x09-\\x0d\\x{feff}]+|[\\p{Z}\\x09-\\x0d\\x{feff}]+$");
    private LoginIds() {}

    public static String trim(String value) {
        return value == null ? "" : OUTER_WHITESPACE.matcher(value).replaceAll("");
    }

    public static String normalize(String loginId) {
        return trim(loginId).toLowerCase(Locale.ROOT);
    }

    public static boolean validInput(String loginId) {
        return trim(loginId).matches("[A-Za-z0-9_]{4,20}");
    }
}
