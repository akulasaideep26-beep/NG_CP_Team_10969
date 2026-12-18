package com.meditrack.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.meditrack.entity.User;
import com.meditrack.security.UserPrincipal;
import com.meditrack.service.AuthService;
import com.meditrack.util.DateTimeUtils;
import com.meditrack.util.JdbcRowHelper;
import com.meditrack.util.ValidationUtils;
import java.time.LocalTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/settings")
public class SettingsController {

    private final JdbcTemplate jdbc;
    private final AuthService authService;
    private final ObjectMapper objectMapper;

    public SettingsController(JdbcTemplate jdbc, AuthService authService, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.authService = authService;
        this.objectMapper = objectMapper;
    }

    @GetMapping
    public ResponseEntity<Map<String, Object>> getSettings(@AuthenticationPrincipal UserPrincipal principal) {
        User u = principal.getUser();
        List<Map<String, Object>> rows = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                "SELECT * FROM user_preferences WHERE user_id = ? LIMIT 1", u.getId()));

        Map<String, Object> prefs = rows.isEmpty() ? null : rows.get(0);
        Map<String, Object> settings = new LinkedHashMap<>();
        settings.put("theme", prefs != null && prefs.get("theme") != null ? prefs.get("theme") : "soft-lavender");
        settings.put("language", prefs != null && prefs.get("language") != null ? prefs.get("language") : u.getPreferredLanguage());
        settings.put("viewMode", prefs != null && prefs.get("view_mode") != null ? prefs.get("view_mode") : "desktop");
        settings.put("soundAlertsEnabled", prefs == null || !isZero(prefs.get("sound_alerts_enabled")));
        settings.put("soundTone", prefs != null && prefs.get("sound_tone") != null ? prefs.get("sound_tone") : "gentle_chime");
        settings.put("alarmVolume", prefs != null && prefs.get("alarm_volume") != null
                ? ((Number) prefs.get("alarm_volume")).intValue() : 80);
        String rawMealTimes = prefs != null && prefs.get("meal_times") != null ? String.valueOf(prefs.get("meal_times")) : null;
        settings.put("mealTimes", authService.parseMealTimes(rawMealTimes));
        settings.put("pushNotificationsEnabled", prefs == null || !isZero(prefs.get("push_notifications_enabled")));

        Map<String, Object> account = new LinkedHashMap<>();
        account.put("fullName", u.getFullName());
        account.put("email", u.getEmail());
        account.put("phoneNumber", u.getPhoneNumber());
        account.put("role", u.getRole());

        return ResponseEntity.ok(Map.of("settings", settings, "account", account));
    }

    @PutMapping
    @Transactional
    @SuppressWarnings("unchecked")
    public ResponseEntity<Map<String, Object>> updateSettings(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestBody Map<String, Object> body) throws Exception {
        User u = principal.getUser();
        List<Map<String, Object>> existingRows = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                "SELECT * FROM user_preferences WHERE user_id = ? LIMIT 1", u.getId()));
        Map<String, Object> current = existingRows.isEmpty() ? Map.of() : existingRows.get(0);

        String curTheme = current.get("theme") != null ? String.valueOf(current.get("theme")) : "soft-lavender";
        String curLang = current.get("language") != null ? String.valueOf(current.get("language")) : "en";
        String curView = current.get("view_mode") != null ? String.valueOf(current.get("view_mode")) : "desktop";
        int curSound = current.containsKey("sound_alerts_enabled") && isZero(current.get("sound_alerts_enabled")) ? 0 : 1;
        String curTone = current.get("sound_tone") != null ? String.valueOf(current.get("sound_tone")) : "gentle_chime";
        int curVolume = current.get("alarm_volume") instanceof Number n ? n.intValue() : 80;
        int curPush = current.containsKey("push_notifications_enabled") && isZero(current.get("push_notifications_enabled")) ? 0 : 1;
        Map<String, Object> curMealTimes = authService.parseMealTimes(
                current.get("meal_times") != null ? String.valueOf(current.get("meal_times")) : null);

        String reqTheme = body.get("theme") != null ? String.valueOf(body.get("theme")) : null;
        String theme = reqTheme != null && ValidationUtils.VALID_THEMES.contains(reqTheme) ? reqTheme : curTheme;

        String reqLang = body.get("language") != null ? String.valueOf(body.get("language")) : null;
        String language = reqLang != null && ValidationUtils.VALID_LANGUAGES.contains(reqLang) ? reqLang : curLang;

        String reqView = body.get("viewMode") != null ? String.valueOf(body.get("viewMode")) : null;
        String viewMode = reqView != null && ValidationUtils.VALID_VIEW_MODES.contains(reqView) ? reqView : curView;

        int soundAlertsEnabled = body.containsKey("soundAlertsEnabled")
                ? (Boolean.TRUE.equals(body.get("soundAlertsEnabled")) ? 1 : 0) : curSound;

        String reqTone = body.get("soundTone") != null ? String.valueOf(body.get("soundTone")) : null;
        String soundTone = reqTone != null && ValidationUtils.VALID_SOUND_TONES.contains(reqTone) ? reqTone : curTone;

        int alarmVolume = curVolume;
        if (body.get("alarmVolume") instanceof Number n) {
            alarmVolume = Math.max(0, Math.min(100, (int) Math.round(n.doubleValue())));
        } else if (body.get("alarmVolume") != null) {
            try {
                alarmVolume = Math.max(0, Math.min(100, (int) Math.round(Double.parseDouble(String.valueOf(body.get("alarmVolume"))))));
            } catch (Exception ignored) {}
        }

        Map<String, Object> mealTimes = new LinkedHashMap<>(curMealTimes);
        if (body.get("mealTimes") instanceof Map<?, ?> incoming) {
            for (String key : List.of("breakfast", "lunch", "snacks", "dinner")) {
                Object raw = ((Map<Object, Object>) incoming).get(key);
                if (raw != null) {
                    LocalTime lt = DateTimeUtils.normalizeTime(String.valueOf(raw));
                    if (lt != null) {
                        mealTimes.put(key, DateTimeUtils.formatTimeHHMM(lt));
                    }
                }
            }
        }

        int pushNotificationsEnabled = body.containsKey("pushNotificationsEnabled")
                ? (Boolean.TRUE.equals(body.get("pushNotificationsEnabled")) ? 1 : 0) : curPush;

        String mealTimesJson = objectMapper.writeValueAsString(mealTimes);

        jdbc.update(
                """
                INSERT INTO user_preferences (
                  user_id, theme, language, view_mode, sound_alerts_enabled, sound_tone, alarm_volume, meal_times, push_notifications_enabled
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE theme = VALUES(theme), language = VALUES(language), view_mode = VALUES(view_mode),
                  sound_alerts_enabled = VALUES(sound_alerts_enabled), sound_tone = VALUES(sound_tone),
                  alarm_volume = VALUES(alarm_volume), meal_times = VALUES(meal_times),
                  push_notifications_enabled = VALUES(push_notifications_enabled)
                """,
                u.getId(), theme, language, viewMode, soundAlertsEnabled, soundTone, alarmVolume, mealTimesJson, pushNotificationsEnabled);

        jdbc.update("UPDATE users SET preferred_language = ? WHERE id = ?", language, u.getId());
        if ("patient".equalsIgnoreCase(u.getRole())) {
            jdbc.update("UPDATE patient_profiles SET preferred_language = ? WHERE user_id = ?", language, u.getId());
        }

        Map<String, Object> settings = new LinkedHashMap<>();
        settings.put("theme", theme);
        settings.put("language", language);
        settings.put("viewMode", viewMode);
        settings.put("soundAlertsEnabled", soundAlertsEnabled != 0);
        settings.put("soundTone", soundTone);
        settings.put("alarmVolume", alarmVolume);
        settings.put("mealTimes", mealTimes);
        settings.put("pushNotificationsEnabled", pushNotificationsEnabled != 0);

        return ResponseEntity.ok(Map.of("message", "Preferences saved.", "settings", settings));
    }

    private boolean isZero(Object val) {
        if (val == null) return false;
        if (val instanceof Boolean b) return !b;
        if (val instanceof Number n) return n.intValue() == 0;
        return "0".equals(String.valueOf(val)) || "false".equalsIgnoreCase(String.valueOf(val));
    }
}
