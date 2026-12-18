package com.meditrack.controller;

import com.meditrack.config.GlobalExceptionHandler.ApiException;
import com.meditrack.security.UserPrincipal;
import com.meditrack.service.PatientAccessService;
import com.meditrack.service.PatientAccessService.AccessContext;
import com.meditrack.util.DateTimeUtils;
import com.meditrack.util.JdbcRowHelper;
import com.meditrack.util.ValidationUtils;
import jakarta.servlet.http.HttpServletRequest;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/meals")
public class MealController {

    private static final DateTimeFormatter SQL_DATETIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private static final List<String> ORDERED_MEALS = List.of("breakfast", "lunch", "snacks", "dinner");

    private final PatientAccessService accessService;
    private final JdbcTemplate jdbc;

    public MealController(PatientAccessService accessService, JdbcTemplate jdbc) {
        this.accessService = accessService;
        this.jdbc = jdbc;
    }

    private void ensureMealsForDate(Integer patientId, String dateStr) {
        for (String meal : ORDERED_MEALS) {
            jdbc.update(
                    "INSERT IGNORE INTO meal_checkins (patient_id, checkin_date, meal_type, status) VALUES (?, ?, ?, 'Pending')",
                    patientId, dateStr, meal);
        }
    }

    @GetMapping
    public ResponseEntity<Map<String, Object>> getMeals(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(required = false) String date,
            HttpServletRequest request) {
        AccessContext ctx = accessService.resolveAccess(principal.getUser(), request, null, "can_view_meal_checkins", false);
        LocalDate targetDate = DateTimeUtils.parseDateOrToday(date);
        String today = targetDate.toString();
        ensureMealsForDate(ctx.patientProfile().getId(), today);

        List<Map<String, Object>> todayMeals = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                """
                SELECT id, checkin_date, meal_type, status, responded_at
                FROM meal_checkins
                WHERE patient_id = ? AND checkin_date = ?
                ORDER BY FIELD(meal_type, 'breakfast', 'lunch', 'snacks', 'dinner')
                """,
                ctx.patientProfile().getId(), today));

        String startDate = targetDate.minusDays(6).toString();
        List<Map<String, Object>> historyRows = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                """
                SELECT id, checkin_date, meal_type, status
                FROM meal_checkins
                WHERE patient_id = ? AND checkin_date BETWEEN ? AND ?
                ORDER BY checkin_date DESC, FIELD(meal_type, 'breakfast', 'lunch', 'snacks', 'dinner')
                """,
                ctx.patientProfile().getId(), startDate, today));

        Map<String, Map<String, Object>> historyMap = new LinkedHashMap<>();
        for (int i = 0; i < 7; i++) {
            String d = targetDate.minusDays(i).toString();
            Map<String, Object> dayObj = new LinkedHashMap<>();
            dayObj.put("date", d);
            dayObj.put("breakfast", "Pending");
            dayObj.put("lunch", "Pending");
            dayObj.put("snacks", "Pending");
            dayObj.put("dinner", "Pending");
            historyMap.put(d, dayObj);
        }

        for (Map<String, Object> row : historyRows) {
            String d = row.get("checkin_date") != null ? String.valueOf(row.get("checkin_date")) : null;
            String mt = row.get("meal_type") != null ? String.valueOf(row.get("meal_type")) : null;
            if (d != null && mt != null && historyMap.containsKey(d)) {
                historyMap.get(d).put(mt, row.get("status"));
            }
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("date", today);
        out.put("todayMeals", todayMeals);
        out.put("sevenDayHistory", new ArrayList<>(historyMap.values()));
        return ResponseEntity.ok(out);
    }

    @PostMapping("/checkin")
    public ResponseEntity<Map<String, Object>> upsertMealCheckin(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        Integer bodyPid = ValidationUtils.parsePositiveInt(body.get("patientId"));
        AccessContext ctx = accessService.resolveAccess(principal.getUser(), request, bodyPid, "can_view_meal_checkins", false);

        Object rawMeal = body.get("mealType") != null ? body.get("mealType") : body.get("meal_type");
        String mealType = rawMeal != null ? String.valueOf(rawMeal).trim().toLowerCase() : "";
        String status = body.get("status") != null ? String.valueOf(body.get("status")).trim() : "";
        Object rawDate = body.get("checkinDate") != null ? body.get("checkinDate") : body.get("checkin_date");
        String checkinDate = rawDate != null && !String.valueOf(rawDate).isBlank()
                ? DateTimeUtils.parseDateOrToday(String.valueOf(rawDate)).toString()
                : DateTimeUtils.todayISTString();

        if (!ValidationUtils.VALID_MEAL_TYPES.contains(mealType)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid meal type. Must be breakfast, lunch, snacks, or dinner.");
        }
        if (!ValidationUtils.VALID_MEAL_STATUSES.contains(status)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid status. Must be Yes, No, or Pending.");
        }

        String respondedAt = "Pending".equals(status) ? null : DateTimeUtils.nowIST().format(SQL_DATETIME);

        jdbc.update(
                """
                INSERT INTO meal_checkins (patient_id, checkin_date, meal_type, status, responded_at, updated_by_user_id)
                VALUES (?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE status = VALUES(status), responded_at = VALUES(responded_at),
                  updated_by_user_id = VALUES(updated_by_user_id)
                """,
                ctx.patientProfile().getId(), checkinDate, mealType, status, respondedAt, principal.getUser().getId());

        List<Map<String, Object>> rows = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                "SELECT id, checkin_date, meal_type, status, responded_at FROM meal_checkins WHERE patient_id = ? AND checkin_date = ? AND meal_type = ? LIMIT 1",
                ctx.patientProfile().getId(), checkinDate, mealType));

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("message", mealType + " marked as " + status + ".");
        out.put("mealCheckin", rows.isEmpty() ? null : rows.get(0));
        return ResponseEntity.ok(out);
    }

    @PutMapping("/checkin/{id}")
    public ResponseEntity<Map<String, Object>> updateMealCheckinById(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable Integer id,
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        Integer bodyPid = ValidationUtils.parsePositiveInt(body.get("patientId"));
        AccessContext ctx = accessService.resolveAccess(principal.getUser(), request, bodyPid, "can_view_meal_checkins", false);

        if (id == null || id <= 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid meal check-in ID.");
        }
        String status = body.get("status") != null ? String.valueOf(body.get("status")).trim() : "";
        if (!ValidationUtils.VALID_MEAL_STATUSES.contains(status)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid status. Must be Yes, No, or Pending.");
        }

        List<Map<String, Object>> existing = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                "SELECT * FROM meal_checkins WHERE id = ? AND patient_id = ? LIMIT 1",
                id, ctx.patientProfile().getId()));
        if (existing.isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Meal check-in record not found.");
        }

        String respondedAt = "Pending".equals(status) ? null : DateTimeUtils.nowIST().format(SQL_DATETIME);
        jdbc.update(
                "UPDATE meal_checkins SET status = ?, responded_at = ?, updated_by_user_id = ? WHERE id = ?",
                status, respondedAt, principal.getUser().getId(), id);

        List<Map<String, Object>> updated = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                "SELECT id, checkin_date, meal_type, status, responded_at FROM meal_checkins WHERE id = ? LIMIT 1", id));

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("message", "Meal status updated.");
        out.put("mealCheckin", updated.isEmpty() ? null : updated.get(0));
        return ResponseEntity.ok(out);
    }
}
