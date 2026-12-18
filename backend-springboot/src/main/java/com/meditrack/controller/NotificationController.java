package com.meditrack.controller;

import com.meditrack.config.GlobalExceptionHandler.ApiException;
import com.meditrack.security.UserPrincipal;
import com.meditrack.service.PatientAccessService;
import com.meditrack.service.PatientAccessService.AccessContext;
import com.meditrack.service.PushService;
import com.meditrack.util.ValidationUtils;
import jakarta.servlet.http.HttpServletRequest;
import java.sql.PreparedStatement;
import java.sql.Statement;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/notifications")
public class NotificationController {

    private final PatientAccessService accessService;
    private final PushService pushService;
    private final JdbcTemplate jdbc;

    public NotificationController(
            PatientAccessService accessService,
            PushService pushService,
            JdbcTemplate jdbc) {
        this.accessService = accessService;
        this.pushService = pushService;
        this.jdbc = jdbc;
    }

    @PostMapping("/subscribe")
    @SuppressWarnings("unchecked")
    public ResponseEntity<Map<String, Object>> subscribe(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        Object subObj = body.get("subscription");
        if (!(subObj instanceof Map<?, ?> subRaw)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Valid PushSubscription object is required.");
        }
        Map<String, Object> sub = (Map<String, Object>) subRaw;
        Object keysObj = sub.get("keys");
        if (!(keysObj instanceof Map<?, ?> keysRaw)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Valid PushSubscription object is required.");
        }
        Map<String, Object> keys = (Map<String, Object>) keysRaw;
        String endpoint = ValidationUtils.sanitizeString(sub.get("endpoint"), 500);
        String p256dh = ValidationUtils.sanitizeString(keys.get("p256dh"), 255);
        String auth = ValidationUtils.sanitizeString(keys.get("auth"), 255);
        if (endpoint == null || p256dh == null || auth == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Valid PushSubscription object is required.");
        }

        String ua = ValidationUtils.sanitizeString(request.getHeader("User-Agent"), 255);
        jdbc.update(
                """
                INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
                VALUES (?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE p256dh = VALUES(p256dh), auth = VALUES(auth)
                """,
                principal.getUser().getId(), endpoint, p256dh, auth, ua);

        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of(
                "message", "Push subscription saved.",
                "webPushConfigured", pushService.isWebPushConfigured()
        ));
    }

    @PostMapping("/test")
    public ResponseEntity<Map<String, Object>> sendTest(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestBody(required = false) Map<String, Object> body,
            HttpServletRequest request) {
        Map<String, Object> payload = body != null ? body : Map.of();
        Integer bodyPid = ValidationUtils.parsePositiveInt(payload.get("patientId"));
        AccessContext ctx = accessService.resolveAccess(principal.getUser(), request, bodyPid, "can_view_reminders", false);

        String medName = ValidationUtils.sanitizeString(payload.get("medicineName"), 150);
        if (medName == null) medName = "Metformin 500 mg";
        String dosage = ValidationUtils.sanitizeString(payload.get("dosage"), 100);
        if (dosage == null) dosage = "1 tablet";
        String scheduledTime = ValidationUtils.sanitizeString(payload.get("scheduledTime"), 20);
        if (scheduledTime == null) scheduledTime = "20:30";
        String mealContext = payload.get("mealContext") != null ? String.valueOf(payload.get("mealContext")) : "dinner";

        String title = "MediTrack Care Reminder";
        String msgBody = "Time for " + medName + " (" + dosage + ") at " + scheduledTime + ".";

        Map<String, Object> pushResult = pushService.sendWebPushToUser(principal.getUser().getId(), Map.of(
                "title", title,
                "body", msgBody,
                "medicineName", medName,
                "dosage", dosage,
                "scheduledTime", scheduledTime
        ));
        int sentCount = ((Number) pushResult.get("sentCount")).intValue();
        String channel = sentCount > 0 ? "web_push" : "in_app";

        final String fMed = medName;
        final String fDosage = dosage;
        final String fTime = scheduledTime;
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.update(con -> {
            PreparedStatement ps = con.prepareStatement(
                    """
                    INSERT INTO notifications (user_id, patient_id, notification_type, title, body, medicine_name, dosage, scheduled_time, delivery_channel, delivery_status, is_read)
                    VALUES (?, ?, 'test', ?, ?, ?, ?, ?, ?, 'sent', 0)
                    """,
                    Statement.RETURN_GENERATED_KEYS);
            ps.setInt(1, principal.getUser().getId());
            ps.setInt(2, ctx.patientProfile().getId());
            ps.setString(3, title);
            ps.setString(4, msgBody);
            ps.setString(5, fMed);
            ps.setString(6, fDosage);
            ps.setString(7, fTime);
            ps.setString(8, channel);
            return ps;
        }, kh);

        Map<String, Object> bannerPayload = new LinkedHashMap<>();
        bannerPayload.put("title", title);
        bannerPayload.put("medicineName", medName);
        bannerPayload.put("dosage", dosage);
        bannerPayload.put("scheduledTime", scheduledTime);
        bannerPayload.put("mealContext", mealContext);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("message", sentCount > 0
                ? "Web Push test notification sent."
                : "In-app test notification recorded. Browser Notification API will also trigger if browser permission is granted.");
        out.put("notificationId", kh.getKey().intValue());
        out.put("webPushConfigured", pushResult.get("configured"));
        out.put("webPushSentCount", sentCount);
        out.put("webPushNotice", pushResult.get("reason"));
        out.put("bannerPayload", bannerPayload);
        return ResponseEntity.ok(out);
    }
}
