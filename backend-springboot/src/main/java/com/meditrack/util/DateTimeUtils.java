package com.meditrack.util;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class DateTimeUtils {

    public static final ZoneId IST_ZONE = ZoneId.of("Asia/Kolkata");
    private static final Pattern TIME_PATTERN = Pattern.compile("^(\\d{1,2}):(\\d{2})(?::(\\d{2}))?$");

    private DateTimeUtils() {}

    public static LocalDate todayIST() {
        return LocalDate.now(IST_ZONE);
    }

    public static String todayISTString() {
        return todayIST().toString();
    }

    public static LocalDateTime nowIST() {
        return LocalDateTime.now(IST_ZONE);
    }

    public static LocalDate parseDateOrToday(String dateStr) {
        if (dateStr == null || dateStr.isBlank()) return todayIST();
        try {
            return LocalDate.parse(dateStr.trim().substring(0, Math.min(10, dateStr.trim().length())));
        } catch (Exception e) {
            return todayIST();
        }
    }

    public static LocalDate parseDateOrNull(String dateStr) {
        if (dateStr == null || dateStr.isBlank()) return null;
        try {
            return LocalDate.parse(dateStr.trim().substring(0, Math.min(10, dateStr.trim().length())));
        } catch (Exception e) {
            return null;
        }
    }

    public static LocalTime normalizeTime(String timeStr) {
        if (timeStr == null || timeStr.isBlank()) return null;
        Matcher m = TIME_PATTERN.matcher(timeStr.trim());
        if (!m.matches()) return null;
        int hh = Integer.parseInt(m.group(1));
        int mm = Integer.parseInt(m.group(2));
        int ss = m.group(3) != null ? Integer.parseInt(m.group(3)) : 0;
        if (hh < 0 || hh > 23 || mm < 0 || mm > 59 || ss < 0 || ss > 59) return null;
        return LocalTime.of(hh, mm, ss);
    }

    public static String formatTimeHHMMSS(LocalTime t) {
        return t == null ? null : t.format(DateTimeFormatter.ofPattern("HH:mm:ss"));
    }

    public static String formatTimeHHMM(LocalTime t) {
        return t == null ? null : t.format(DateTimeFormatter.ofPattern("HH:mm"));
    }
}
