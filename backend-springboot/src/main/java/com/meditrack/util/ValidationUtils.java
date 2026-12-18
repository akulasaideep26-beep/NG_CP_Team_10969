package com.meditrack.util;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.HexFormat;
import java.util.Set;
import java.util.regex.Pattern;

public final class ValidationUtils {

    public static final Set<String> VALID_LANGUAGES = Set.of("en", "te", "hi", "ta", "kn", "ml", "mr", "bn");
    public static final Set<String> VALID_THEMES = Set.of("soft-lavender", "modern-clinical", "mint-healthcare", "dark-premium");
    public static final Set<String> VALID_VIEW_MODES = Set.of("desktop", "phone");
    public static final Set<String> VALID_FOOD_INSTRUCTIONS = Set.of("Before Food", "After Food", "With Food", "Empty Stomach", "Anytime");
    public static final Set<String> VALID_MEAL_TYPES = Set.of("breakfast", "lunch", "snacks", "dinner");
    public static final Set<String> VALID_MEAL_STATUSES = Set.of("Pending", "Yes", "No");
    public static final Set<String> VALID_SOUND_TONES = Set.of("gentle_chime", "soft_bell", "calm_pulse");

    private static final Pattern EMAIL_PATTERN = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");
    private static final Pattern PHONE_PATTERN = Pattern.compile("^[+\\d\\s()-]{7,25}$");
    private static final SecureRandom RANDOM = new SecureRandom();

    private ValidationUtils() {}

    public static boolean isValidEmail(String email) {
        return email != null && EMAIL_PATTERN.matcher(email.trim()).matches();
    }

    public static boolean isValidPhone(String phone) {
        return phone != null && PHONE_PATTERN.matcher(phone.trim()).matches();
    }

    public static boolean isStrongEnoughPassword(String pw) {
        return pw != null && pw.length() >= 8 && pw.length() <= 128;
    }

    public static String sanitizeString(Object val, int maxLen) {
        if (val == null) return null;
        String str = String.valueOf(val).trim();
        if (str.isEmpty()) return null;
        return str.length() > maxLen ? str.substring(0, maxLen) : str;
    }

    public static Integer parsePositiveInt(Object val) {
        if (val == null) return null;
        try {
            int n = Integer.parseInt(String.valueOf(val).trim());
            return n > 0 ? n : null;
        } catch (Exception e) {
            return null;
        }
    }

    public static String generateResetToken() {
        byte[] bytes = new byte[24];
        RANDOM.nextBytes(bytes);
        return HexFormat.of().formatHex(bytes);
    }

    public static String sha256Hex(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(input.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (Exception e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }
}
