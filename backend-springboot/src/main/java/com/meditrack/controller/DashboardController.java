package com.meditrack.controller;

import com.meditrack.entity.PatientProfile;
import com.meditrack.security.UserPrincipal;
import com.meditrack.service.PatientAccessService;
import com.meditrack.service.PatientAccessService.AccessContext;
import com.meditrack.service.ScheduleService;
import com.meditrack.util.DateTimeUtils;
import com.meditrack.util.JdbcRowHelper;
import jakarta.servlet.http.HttpServletRequest;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/dashboard")
public class DashboardController {

    private final PatientAccessService accessService;
    private final ScheduleService scheduleService;
    private final JdbcTemplate jdbc;

    public DashboardController(
            PatientAccessService accessService,
            ScheduleService scheduleService,
            JdbcTemplate jdbc) {
        this.accessService = accessService;
        this.scheduleService = scheduleService;
        this.jdbc = jdbc;
    }

    private void ensureTodayMeals(Integer patientId, String today) {
        for (String meal : List.of("breakfast", "lunch", "snacks", "dinner")) {
            jdbc.update(
                    "INSERT IGNORE INTO meal_checkins (patient_id, checkin_date, meal_type, status) VALUES (?, ?, ?, 'Pending')",
                    patientId, today, meal);
        }
    }

    @GetMapping
    public ResponseEntity<Map<String, Object>> getDashboard(
            @AuthenticationPrincipal UserPrincipal principal,
            HttpServletRequest request) {
        AccessContext ctx = accessService.resolveAccess(principal.getUser(), request, null, null, false);
        PatientProfile patient = ctx.patientProfile();
        LocalDate todayDate = DateTimeUtils.todayIST();
        String today = todayDate.toString();
        Map<String, Object> perms = ctx.permissions();

        List<Map<String, Object>> doses = List.of();
        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("scheduledDoses", 0);
        summary.put("takenDoses", 0);
        summary.put("pendingDoses", 0);
        summary.put("missedDoses", 0);
        summary.put("skippedDoses", 0);
        summary.put("missedOrSkippedDoses", 0);

        boolean canViewMeds = Integer.valueOf(1).equals(perms.get("can_view_medications"));
        boolean canViewDose = Integer.valueOf(1).equals(perms.get("can_view_dose_status"));
        if (canViewMeds || canViewDose) {
            Map<String, Object> daily = scheduleService.getDailyDoses(patient.getId(), todayDate);
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> dailyList = (List<Map<String, Object>>) daily.get("doses");
            @SuppressWarnings("unchecked")
            Map<String, Object> dailySummary = (Map<String, Object>) daily.get("summary");
            doses = dailyList;
            summary = dailySummary;
        }

        List<Map<String, Object>> todayMeals = List.of();
        if (Integer.valueOf(1).equals(perms.get("can_view_meal_checkins"))) {
            ensureTodayMeals(patient.getId(), today);
            todayMeals = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                    """
                    SELECT id, meal_type, status, responded_at, checkin_date
                    FROM meal_checkins
                    WHERE patient_id = ? AND checkin_date = ?
                    ORDER BY FIELD(meal_type, 'breakfast', 'lunch', 'snacks', 'dinner')
                    """,
                    patient.getId(), today));
        }

        List<Map<String, Object>> upcomingReminders = List.of();
        if (Integer.valueOf(1).equals(perms.get("can_view_reminders"))) {
            upcomingReminders = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                    """
                    SELECT r.id, r.schedule_id, r.title, r.medicine_name, r.dosage, r.reminder_date, r.reminder_time,
                           r.meal_context, r.status, r.snoozed_until, r.snooze_until,
                           ms.food_instruction, ms.strength, ms.brand,
                           COALESCE(ms.image_url, mi.image_url) AS image_url
                    FROM reminders r
                    LEFT JOIN medication_schedules ms ON ms.id = r.schedule_id
                    LEFT JOIN medicine_information mi ON mi.id = ms.medicine_info_id
                    WHERE r.patient_id = ? AND r.reminder_date = ? AND r.status IN ('Scheduled', 'Snoozed')
                    ORDER BY r.reminder_time ASC
                    LIMIT 5
                    """,
                    patient.getId(), today));
        }

        List<Map<String, Object>> waterRows = jdbc.queryForList(
                "SELECT glasses_count FROM water_intake WHERE patient_id = ? AND intake_date = ? LIMIT 1",
                patient.getId(), today);
        int waterGlasses = waterRows.isEmpty() ? 0 : ((Number) waterRows.get(0).get("glasses_count")).intValue();

        Map<String, Object> patientDto = new LinkedHashMap<>();
        patientDto.put("id", patient.getId());
        patientDto.put("fullName", patient.getFullName());
        patientDto.put("age", patient.getAge());
        patientDto.put("knownHealthConditions", patient.getKnownHealthConditions());

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("date", today);
        out.put("patient", patientDto);
        out.put("permissions", perms);
        out.put("summary", summary);
        out.put("todaysDoses", doses);
        out.put("todaysMeals", todayMeals);
        out.put("upcomingReminders", upcomingReminders);
        out.put("waterGlasses", waterGlasses);
        return ResponseEntity.ok(out);
    }
}
