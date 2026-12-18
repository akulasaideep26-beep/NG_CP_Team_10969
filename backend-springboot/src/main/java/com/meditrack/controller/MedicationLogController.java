package com.meditrack.controller;

import com.meditrack.config.GlobalExceptionHandler.ApiException;
import com.meditrack.security.UserPrincipal;
import com.meditrack.service.PatientAccessService;
import com.meditrack.service.PatientAccessService.AccessContext;
import com.meditrack.util.DateTimeUtils;
import com.meditrack.util.JdbcRowHelper;
import com.meditrack.util.ValidationUtils;
import jakarta.servlet.http.HttpServletRequest;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/medication-logs")
public class MedicationLogController {

    private static final Map<String, String> STATUS_MAP = Map.of(
            "taken", "Taken",
            "undo", "Pending",
            "pending", "Pending",
            "snooze", "Snoozed",
            "snoozed", "Snoozed",
            "skip", "Skipped",
            "skipped", "Skipped",
            "missed", "Missed"
    );

    private static final Map<String, String> REM_STATUS_MAP = Map.of(
            "Taken", "Taken",
            "Pending", "Scheduled",
            "Snoozed", "Snoozed",
            "Skipped", "Skipped",
            "Missed", "Missed"
    );

    private final PatientAccessService accessService;
    private final JdbcTemplate jdbc;

    public MedicationLogController(PatientAccessService accessService, JdbcTemplate jdbc) {
        this.accessService = accessService;
        this.jdbc = jdbc;
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> logDosePost(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        return handleLogAction(principal, null, body, request);
    }

    @PutMapping("/{id}")
    public ResponseEntity<Map<String, Object>> logDosePut(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable Integer id,
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        return handleLogAction(principal, id, body, request);
    }

    private ResponseEntity<Map<String, Object>> handleLogAction(
            UserPrincipal principal,
            Integer pathId,
            Map<String, Object> body,
            HttpServletRequest request) {
        Integer bodyPid = ValidationUtils.parsePositiveInt(body.get("patientId"));
        AccessContext ctx = accessService.resolveAccess(principal.getUser(), request, bodyPid, "can_view_dose_status", false);

        Integer logId = pathId != null ? pathId : ValidationUtils.parsePositiveInt(body.get("logId"));
        Integer scheduleId = ValidationUtils.parsePositiveInt(body.get("scheduleId"));
        String actionRaw = body.get("action") != null ? String.valueOf(body.get("action"))
                : (body.get("status") != null ? String.valueOf(body.get("status")) : "");
        String nextStatus = STATUS_MAP.get(actionRaw.toLowerCase());
        if (nextStatus == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid dose action. Allowed: taken, undo, snooze, skip, missed.");
        }

        List<Map<String, Object>> rows;
        if (logId != null) {
            rows = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                    "SELECT * FROM medication_logs WHERE id = ? AND patient_id = ? LIMIT 1",
                    logId, ctx.patientProfile().getId()));
        } else if (scheduleId != null) {
            String today = body.get("logDate") != null ? String.valueOf(body.get("logDate")) : DateTimeUtils.todayISTString();
            LocalTime st = DateTimeUtils.normalizeTime(body.get("scheduledTime") != null ? String.valueOf(body.get("scheduledTime")) : null);
            String stStr = st != null ? DateTimeUtils.formatTimeHHMMSS(st) : "09:00:00";
            rows = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                    "SELECT * FROM medication_logs WHERE schedule_id = ? AND patient_id = ? AND log_date = ? AND scheduled_time = ? LIMIT 1",
                    scheduleId, ctx.patientProfile().getId(), today, stStr));
        } else {
            rows = List.of();
        }

        if (rows.isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Dose log entry not found.");
        }

        Map<String, Object> logRow = rows.get(0);
        Integer resolvedLogId = ((Number) logRow.get("id")).intValue();
        Integer resolvedSchedId = ((Number) logRow.get("schedule_id")).intValue();
        String logDate = String.valueOf(logRow.get("log_date"));
        String schedTime = String.valueOf(logRow.get("scheduled_time"));

        Integer snoozeMins = ValidationUtils.parsePositiveInt(body.get("snoozeMinutes"));
        int mins = snoozeMins != null ? snoozeMins : 10;
        LocalDateTime now = DateTimeUtils.nowIST();
        LocalDateTime takenAt = "Taken".equals(nextStatus) ? now : null;
        LocalDateTime skippedAt = "Skipped".equals(nextStatus) ? now : null;
        LocalDateTime snoozeUntil = "Snoozed".equals(nextStatus) ? now.plusMinutes(mins) : null;

        jdbc.update(
                "UPDATE medication_logs SET status = ?, taken_at = ?, skipped_at = ?, snooze_until = ?, logged_by_user_id = ? WHERE id = ? AND patient_id = ?",
                nextStatus, takenAt, skippedAt, snoozeUntil, principal.getUser().getId(), resolvedLogId, ctx.patientProfile().getId());

        jdbc.update(
                "UPDATE reminders SET status = ?, snoozed_until = ?, snooze_until = ?, skipped_at = ? WHERE patient_id = ? AND schedule_id = ? AND reminder_date = ? AND reminder_time = ?",
                REM_STATUS_MAP.get(nextStatus), snoozeUntil, snoozeUntil, skippedAt,
                ctx.patientProfile().getId(), resolvedSchedId, logDate, schedTime);

        if (!"Pending".equals(nextStatus)) {
            List<Map<String, Object>> schedInfo = jdbc.queryForList(
                    "SELECT medicine_name, strength, dosage FROM medication_schedules WHERE id = ? LIMIT 1",
                    resolvedSchedId);
            String medName = "Medication";
            String medDosage = "";
            if (!schedInfo.isEmpty()) {
                Object mn = schedInfo.get(0).get("medicine_name");
                Object str = schedInfo.get(0).get("strength");
                medName = ((mn != null ? mn.toString() : "") + (str != null && !str.toString().isBlank() ? " " + str : "")).trim();
                medDosage = schedInfo.get(0).get("dosage") != null ? schedInfo.get(0).get("dosage").toString() : "";
            }
            String schedTimeHHMM = schedTime.length() >= 5 ? schedTime.substring(0, 5) : schedTime;
            jdbc.update(
                    """
                    INSERT INTO notifications (user_id, patient_id, notification_type, title, body, medicine_name, dosage, scheduled_time, delivery_channel, delivery_status, action_taken, is_read)
                    VALUES (?, ?, 'medication', ?, ?, ?, ?, ?, 'in_app', 'actioned', ?, 1)
                    """,
                    principal.getUser().getId(),
                    ctx.patientProfile().getId(),
                    "Dose " + nextStatus + ": " + medName,
                    medName + " scheduled for " + schedTimeHHMM + " was marked " + nextStatus + ".",
                    medName,
                    medDosage,
                    schedTimeHHMM,
                    nextStatus.toLowerCase());
        }

        Map<String, Object> updated = JdbcRowHelper.normalizeRow(
                jdbc.queryForMap("SELECT * FROM medication_logs WHERE id = ? LIMIT 1", resolvedLogId));

        return ResponseEntity.ok(Map.of(
                "message", "Dose marked as " + nextStatus + ".",
                "doseLog", updated
        ));
    }
}
