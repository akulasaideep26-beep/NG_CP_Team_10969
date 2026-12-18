package com.meditrack.controller;

import com.meditrack.config.GlobalExceptionHandler.ApiException;
import com.meditrack.security.UserPrincipal;
import com.meditrack.service.PatientAccessService;
import com.meditrack.service.PatientAccessService.AccessContext;
import com.meditrack.util.DateTimeUtils;
import com.meditrack.util.JdbcRowHelper;
import com.meditrack.util.ValidationUtils;
import jakarta.servlet.http.HttpServletRequest;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/water")
public class WaterController {

    private final PatientAccessService accessService;
    private final JdbcTemplate jdbc;

    public WaterController(PatientAccessService accessService, JdbcTemplate jdbc) {
        this.accessService = accessService;
        this.jdbc = jdbc;
    }

    @GetMapping
    public ResponseEntity<Map<String, Object>> getWaterIntake(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(required = false) String date,
            HttpServletRequest request) {
        AccessContext ctx = accessService.resolveAccess(principal.getUser(), request, null, "can_view_meal_checkins", false);
        String today = DateTimeUtils.parseDateOrToday(date).toString();

        List<Map<String, Object>> rows = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                "SELECT intake_date, glasses_count FROM water_intake WHERE patient_id = ? AND intake_date = ? LIMIT 1",
                ctx.patientProfile().getId(), today));

        int count = rows.isEmpty() ? 0 : ((Number) rows.get(0).get("glasses_count")).intValue();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("date", today);
        out.put("glassesCount", count);
        return ResponseEntity.ok(out);
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> updateWaterIntake(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        Integer bodyPid = ValidationUtils.parsePositiveInt(body.get("patientId"));
        AccessContext ctx = accessService.resolveAccess(principal.getUser(), request, bodyPid, "can_view_meal_checkins", false);
        String today = body.get("date") != null && !String.valueOf(body.get("date")).isBlank()
                ? DateTimeUtils.parseDateOrToday(String.valueOf(body.get("date"))).toString()
                : DateTimeUtils.todayISTString();

        Integer delta = parseIntOrNull(body.get("delta"));
        Integer explicitCount = parseIntOrNull(body.get("glassesCount"));

        List<Map<String, Object>> existing = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                "SELECT glasses_count FROM water_intake WHERE patient_id = ? AND intake_date = ? LIMIT 1",
                ctx.patientProfile().getId(), today));
        int current = existing.isEmpty() ? 0 : ((Number) existing.get(0).get("glasses_count")).intValue();

        int nextCount;
        if (explicitCount != null && explicitCount >= 0 && explicitCount <= 30) {
            nextCount = explicitCount;
        } else if (delta != null && (delta == 1 || delta == -1)) {
            nextCount = Math.max(0, Math.min(30, current + delta));
        } else {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Provide delta (+1 or -1) or a valid glassesCount.");
        }

        jdbc.update(
                """
                INSERT INTO water_intake (patient_id, intake_date, glasses_count)
                VALUES (?, ?, ?)
                ON DUPLICATE KEY UPDATE glasses_count = VALUES(glasses_count)
                """,
                ctx.patientProfile().getId(), today, nextCount);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("date", today);
        out.put("glassesCount", nextCount);
        out.put("message", "Water intake updated.");
        return ResponseEntity.ok(out);
    }

    private Integer parseIntOrNull(Object val) {
        if (val == null) return null;
        if (val instanceof Number n) {
            double d = n.doubleValue();
            if (d == Math.rint(d)) return (int) d;
            return null;
        }
        try {
            return Integer.parseInt(String.valueOf(val).trim());
        } catch (Exception e) {
            return null;
        }
    }
}
