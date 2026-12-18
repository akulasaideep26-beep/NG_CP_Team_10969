package com.meditrack.controller;

import com.meditrack.config.GlobalExceptionHandler.ApiException;
import com.meditrack.security.UserPrincipal;
import com.meditrack.service.PatientAccessService;
import com.meditrack.service.PatientAccessService.AccessContext;
import com.meditrack.service.PushService;
import com.meditrack.service.ScheduleService;
import com.meditrack.util.DateTimeUtils;
import com.meditrack.util.JdbcRowHelper;
import com.meditrack.util.ValidationUtils;
import jakarta.servlet.http.HttpServletRequest;
import java.sql.PreparedStatement;
import java.sql.Statement;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/reminders")
public class ReminderController {

    private static final Map<String, String> STATUS_MAP = Map.of(
            "taken", "Taken",
            "snooze", "Snoozed",
            "snoozed", "Snoozed",
            "skip", "Skipped",
            "skipped", "Skipped",
            "missed", "Missed",
            "scheduled", "Scheduled",
            "undo", "Scheduled"
    );

    private static final Map<String, String> LOG_STATUS_MAP = Map.of(
            "Taken", "Taken",
            "Scheduled", "Pending",
            "Snoozed", "Snoozed",
            "Skipped", "Skipped",
            "Missed", "Missed"
    );

    private final PatientAccessService accessService;
    private final ScheduleService scheduleService;
    private final PushService pushService;
    private final JdbcTemplate jdbc;

    public ReminderController(
            PatientAccessService accessService,
            ScheduleService scheduleService,
            PushService pushService,
            JdbcTemplate jdbc) {
        this.accessService = accessService;
        this.scheduleService = scheduleService;
        this.pushService = pushService;
        this.jdbc = jdbc;
    }

    @GetMapping
    public ResponseEntity<Map<String, Object>> listReminders(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(required = false) String date,
            HttpServletRequest request) {
        AccessContext ctx = accessService.resolveAccess(principal.getUser(), request, null, "can_view_reminders", false);
        LocalDate today = DateTimeUtils.parseDateOrToday(date);
        String todayStr = today.toString();

        scheduleService.syncDailyDosesAndReminders(ctx.patientProfile().getId(), today);

        List<Map<String, Object>> reminders = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                """
                SELECT r.*, ms.food_instruction, ms.brand, ms.strength, ms.doctor_instructions,
                       COALESCE(ms.image_url, mi.image_url) AS image_url
                FROM reminders r
                LEFT JOIN medication_schedules ms ON ms.id = r.schedule_id
                LEFT JOIN medicine_information mi ON mi.id = ms.medicine_info_id
                WHERE r.patient_id = ? AND r.reminder_date = ?
                ORDER BY r.reminder_time ASC, r.id ASC
                """,
                ctx.patientProfile().getId(), todayStr));

        List<Map<String, Object>> history = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                """
                SELECT id, notification_type, title, body, medicine_name, dosage, scheduled_time,
                       delivery_channel, delivery_status, action_taken, is_read, created_at
                FROM notifications
                WHERE user_id = ? OR patient_id = ?
                ORDER BY created_at DESC
                LIMIT 30
                """,
                principal.getUser().getId(), ctx.patientProfile().getId()));

        Map<String, Object> pushConfig = new LinkedHashMap<>();
        pushConfig.put("webPushConfigured", pushService.isWebPushConfigured());
        pushConfig.put("vapidPublicKey", pushService.getPublicVapidKey());

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("date", todayStr);
        out.put("reminders", reminders);
        out.put("notificationHistory", history);
        out.put("pushConfig", pushConfig);
        return ResponseEntity.ok(out);
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> createReminder(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        Integer bodyPid = ValidationUtils.parsePositiveInt(body.get("patientId"));
        AccessContext ctx = accessService.resolveAccess(principal.getUser(), request, bodyPid, "can_view_reminders", true);

        String title = ValidationUtils.sanitizeString(body.get("title"), 180);
        if (title == null) title = "Medication Reminder";
        String medicineName = ValidationUtils.sanitizeString(
                body.get("medicineName") != null ? body.get("medicineName") : body.get("medicine_name"), 150);
        String dosage = ValidationUtils.sanitizeString(body.get("dosage"), 100);
        String reminderDate = DateTimeUtils.parseDateOrToday(
                body.get("reminderDate") != null ? String.valueOf(body.get("reminderDate"))
                        : (body.get("reminder_date") != null ? String.valueOf(body.get("reminder_date")) : null))
                .toString();
        LocalTime remTime = DateTimeUtils.normalizeTime(
                body.get("reminderTime") != null ? String.valueOf(body.get("reminderTime"))
                        : (body.get("reminder_time") != null ? String.valueOf(body.get("reminder_time")) : null));
        if (remTime == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Valid reminder time (HH:MM) is required.");
        }
        String mealCtxRaw = body.get("mealContext") != null ? String.valueOf(body.get("mealContext")) : "none";
        String mealContext = List.of("none", "breakfast", "lunch", "snacks", "dinner").contains(mealCtxRaw)
                ? mealCtxRaw : "none";
        Integer scheduleId = ValidationUtils.parsePositiveInt(body.get("scheduleId"));

        KeyHolder kh = new GeneratedKeyHolder();
        final String fTitle = title;
        final String fTime = DateTimeUtils.formatTimeHHMMSS(remTime);
        jdbc.update(con -> {
            PreparedStatement ps = con.prepareStatement(
                    "INSERT INTO reminders (patient_id, schedule_id, title, medicine_name, dosage, reminder_date, reminder_time, meal_context, status, sound_enabled) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Scheduled', 1)",
                    Statement.RETURN_GENERATED_KEYS);
            ps.setInt(1, ctx.patientProfile().getId());
            if (scheduleId != null) ps.setInt(2, scheduleId); else ps.setNull(2, java.sql.Types.INTEGER);
            ps.setString(3, fTitle);
            ps.setString(4, medicineName);
            ps.setString(5, dosage);
            ps.setString(6, reminderDate);
            ps.setString(7, fTime);
            ps.setString(8, mealContext);
            return ps;
        }, kh);

        int newId = kh.getKey().intValue();
        Map<String, Object> created = JdbcRowHelper.normalizeRow(
                jdbc.queryForMap("SELECT * FROM reminders WHERE id = ? LIMIT 1", newId));
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of(
                "message", "Reminder created.",
                "reminder", created
        ));
    }

    @PutMapping("/{id}")
    public ResponseEntity<Map<String, Object>> updateReminder(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable Integer id,
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        Integer bodyPid = ValidationUtils.parsePositiveInt(body.get("patientId"));
        AccessContext ctx = accessService.resolveAccess(principal.getUser(), request, bodyPid, "can_view_reminders", false);

        List<Map<String, Object>> rows = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                "SELECT * FROM reminders WHERE id = ? AND patient_id = ? LIMIT 1",
                id, ctx.patientProfile().getId()));
        if (rows.isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Reminder not found.");
        }

        Map<String, Object> rem = rows.get(0);
        String actionRaw = body.get("action") != null ? String.valueOf(body.get("action"))
                : (body.get("status") != null ? String.valueOf(body.get("status")) : "");
        String nextStatus = STATUS_MAP.get(actionRaw.toLowerCase());
        if (nextStatus == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid reminder action.");
        }

        Integer snoozeMins = ValidationUtils.parsePositiveInt(body.get("snoozeMinutes"));
        int mins = snoozeMins != null ? snoozeMins : 10;
        LocalDateTime now = DateTimeUtils.nowIST();
        LocalDateTime snoozeUntil = "Snoozed".equals(nextStatus) ? now.plusMinutes(mins) : null;
        LocalDateTime skippedAt = "Skipped".equals(nextStatus) ? now : null;
        LocalDateTime takenAt = "Taken".equals(nextStatus) ? now : null;

        jdbc.update(
                "UPDATE reminders SET status = ?, snoozed_until = ?, snooze_until = ?, skipped_at = ? WHERE id = ? AND patient_id = ?",
                nextStatus, snoozeUntil, snoozeUntil, skippedAt, id, ctx.patientProfile().getId());

        if (rem.get("schedule_id") != null) {
            Integer schedId = ((Number) rem.get("schedule_id")).intValue();
            jdbc.update(
                    """
                    UPDATE medication_logs
                    SET status = ?, taken_at = ?, skipped_at = ?, snooze_until = ?, logged_by_user_id = ?
                    WHERE patient_id = ? AND schedule_id = ? AND log_date = ? AND scheduled_time = ?
                    """,
                    LOG_STATUS_MAP.get(nextStatus),
                    takenAt,
                    skippedAt,
                    snoozeUntil,
                    principal.getUser().getId(),
                    ctx.patientProfile().getId(),
                    schedId,
                    String.valueOf(rem.get("reminder_date")),
                    String.valueOf(rem.get("reminder_time")));
        }

        String remTime = String.valueOf(rem.get("reminder_time"));
        String schedTimeHHMM = remTime.length() >= 5 ? remTime.substring(0, 5) : remTime;
        String medLabel = rem.get("medicine_name") != null ? String.valueOf(rem.get("medicine_name"))
                : String.valueOf(rem.get("title"));
        String dosage = rem.get("dosage") != null ? String.valueOf(rem.get("dosage")) : null;

        jdbc.update(
                """
                INSERT INTO notifications (user_id, patient_id, reminder_id, notification_type, title, body, medicine_name, dosage, scheduled_time, delivery_channel, delivery_status, action_taken, is_read)
                VALUES (?, ?, ?, 'medication', ?, ?, ?, ?, ?, 'in_app', 'actioned', ?, 1)
                """,
                principal.getUser().getId(),
                ctx.patientProfile().getId(),
                id,
                medLabel + " (" + schedTimeHHMM + ")",
                medLabel + " scheduled at " + schedTimeHHMM + " marked " + nextStatus + ".",
                medLabel,
                dosage,
                schedTimeHHMM,
                nextStatus.toLowerCase());

        Map<String, Object> updated = JdbcRowHelper.normalizeRow(
                jdbc.queryForMap("SELECT * FROM reminders WHERE id = ? LIMIT 1", id));
        return ResponseEntity.ok(Map.of(
                "message", "Reminder updated to " + nextStatus + ".",
                "reminder", updated
        ));
    }
}
