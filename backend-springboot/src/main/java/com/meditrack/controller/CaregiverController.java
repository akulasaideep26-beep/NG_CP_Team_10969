package com.meditrack.controller;

import com.meditrack.config.GlobalExceptionHandler.ApiException;
import com.meditrack.entity.User;
import com.meditrack.security.UserPrincipal;
import com.meditrack.util.JdbcRowHelper;
import com.meditrack.util.ValidationUtils;
import java.sql.PreparedStatement;
import java.sql.Statement;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/caregivers")
public class CaregiverController {

    private final JdbcTemplate jdbc;

    public CaregiverController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping
    public ResponseEntity<Map<String, Object>> listCaregivers(@AuthenticationPrincipal UserPrincipal principal) {
        User user = principal.getUser();
        if ("caregiver".equalsIgnoreCase(user.getRole())) {
            List<Map<String, Object>> assigned = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                    """
                    SELECT cp.id AS caregiver_profile_id, cp.caregiver_name, cp.relationship, cp.follow_up_notes,
                           cpa.patient_id, pp.full_name AS patient_name, pp.age AS patient_age,
                           pp.contact_number AS patient_contact, pp.known_health_conditions,
                           cpa.can_view_medications, cpa.can_view_dose_status, cpa.can_view_meal_checkins,
                           cpa.can_view_reminders, cpa.can_manage_schedules, cpa.access_status
                    FROM caregiver_profiles cp
                    INNER JOIN caregiver_patient_access cpa ON cpa.caregiver_profile_id = cp.id
                    INNER JOIN patient_profiles pp ON pp.id = cpa.patient_id
                    WHERE cp.caregiver_user_id = ? AND cpa.access_status != 'revoked'
                    ORDER BY pp.full_name ASC
                    """,
                    user.getId()));

            Map<String, Object> out = new LinkedHashMap<>();
            out.put("role", "caregiver");
            out.put("caregivers", List.of());
            out.put("assignedPatients", assigned);
            return ResponseEntity.ok(out);
        }

        List<Map<String, Object>> patientRows = jdbc.queryForList(
                "SELECT id FROM patient_profiles WHERE user_id = ? LIMIT 1", user.getId());
        Integer patientId = patientRows.isEmpty() ? null : ((Number) patientRows.get(0).get("id")).intValue();

        List<Map<String, Object>> caregivers = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                """
                SELECT cp.*, cpa.id AS access_id, cpa.patient_id, cpa.can_view_medications, cpa.can_view_dose_status,
                       cpa.can_view_meal_checkins, cpa.can_view_reminders, cpa.can_manage_schedules, cpa.access_status,
                       pp.full_name AS assigned_patient_name
                FROM caregiver_profiles cp
                LEFT JOIN caregiver_patient_access cpa ON cpa.caregiver_profile_id = cp.id
                LEFT JOIN patient_profiles pp ON pp.id = cpa.patient_id
                WHERE cp.owner_user_id = ?
                ORDER BY cp.created_at DESC
                """,
                user.getId()));

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("role", "patient");
        out.put("patientId", patientId);
        out.put("caregivers", caregivers);
        out.put("assignedPatients", List.of());
        return ResponseEntity.ok(out);
    }

    @PostMapping
    @Transactional
    public ResponseEntity<Map<String, Object>> createCaregiver(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestBody Map<String, Object> body) {
        User user = principal.getUser();
        if (!"patient".equalsIgnoreCase(user.getRole())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "Only patient accounts can add or manage their caregiver assignments.");
        }

        String caregiverName = ValidationUtils.sanitizeString(
                body.get("caregiverName") != null ? body.get("caregiverName") : body.get("caregiver_name"), 150);
        String contactNumber = ValidationUtils.sanitizeString(
                body.get("contactNumber") != null ? body.get("contactNumber") : body.get("contact_number"), 30);
        String emailRaw = ValidationUtils.sanitizeString(body.get("email"), 190);
        String email = emailRaw != null ? emailRaw.toLowerCase() : null;
        String relationship = ValidationUtils.sanitizeString(body.get("relationship"), 80);
        String followUpNotes = ValidationUtils.sanitizeString(
                body.get("followUpNotes") != null ? body.get("followUpNotes") : body.get("follow_up_notes"), 1000);

        if (caregiverName == null || !ValidationUtils.isValidPhone(contactNumber)
                || !ValidationUtils.isValidEmail(email) || relationship == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST,
                    "Caregiver name, valid contact number, valid email, and relationship are required.");
        }

        List<Map<String, Object>> patientRows = jdbc.queryForList(
                "SELECT id FROM patient_profiles WHERE user_id = ? LIMIT 1", user.getId());
        if (patientRows.isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Patient profile not found.");
        }
        int ownPatientId = ((Number) patientRows.get(0).get("id")).intValue();
        Integer requestedPatientId = ValidationUtils.parsePositiveInt(
                body.get("patientId") != null ? body.get("patientId") : body.get("patient_id"));
        if (requestedPatientId != null && requestedPatientId != ownPatientId) {
            throw new ApiException(HttpStatus.FORBIDDEN, "You can only assign caregivers to your own patient profile.");
        }

        List<Map<String, Object>> matchingUsers = jdbc.queryForList(
                "SELECT id FROM users WHERE LOWER(email) = ? AND role = 'caregiver' LIMIT 1", email);
        Integer caregiverUserId = matchingUsers.isEmpty() ? null : ((Number) matchingUsers.get(0).get("id")).intValue();

        KeyHolder keyHolder = new GeneratedKeyHolder();
        jdbc.update(con -> {
            PreparedStatement ps = con.prepareStatement(
                    """
                    INSERT INTO caregiver_profiles
                      (owner_user_id, caregiver_user_id, caregiver_name, contact_number, email, relationship, follow_up_notes)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    Statement.RETURN_GENERATED_KEYS);
            ps.setInt(1, user.getId());
            if (caregiverUserId != null) ps.setInt(2, caregiverUserId);
            else ps.setNull(2, java.sql.Types.INTEGER);
            ps.setString(3, caregiverName);
            ps.setString(4, contactNumber);
            ps.setString(5, email);
            ps.setString(6, relationship);
            if (followUpNotes != null) ps.setString(7, followUpNotes);
            else ps.setNull(7, java.sql.Types.VARCHAR);
            return ps;
        }, keyHolder);

        int cpId = keyHolder.getKey().intValue();
        int canViewMeds = !Boolean.FALSE.equals(body.get("canViewMedications")) ? 1 : 0;
        int canViewDose = !Boolean.FALSE.equals(body.get("canViewDoseStatus")) ? 1 : 0;
        int canViewMeals = !Boolean.FALSE.equals(body.get("canViewMealCheckins")) ? 1 : 0;
        int canViewRem = !Boolean.FALSE.equals(body.get("canViewReminders")) ? 1 : 0;
        int canManage = Boolean.TRUE.equals(body.get("canManageSchedules")) ? 1 : 0;
        String rawStatus = body.get("accessStatus") != null ? String.valueOf(body.get("accessStatus")) : "active";
        String accessStatus = List.of("active", "paused", "revoked").contains(rawStatus) ? rawStatus : "active";

        jdbc.update(
                """
                INSERT INTO caregiver_patient_access (
                  caregiver_profile_id, patient_id, can_view_medications, can_view_dose_status,
                  can_view_meal_checkins, can_view_reminders, can_manage_schedules, access_status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                cpId, ownPatientId, canViewMeds, canViewDose, canViewMeals, canViewRem, canManage, accessStatus);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("message", "Caregiver added and permissions saved.");
        out.put("caregiverId", cpId);
        return ResponseEntity.status(HttpStatus.CREATED).body(out);
    }

    @PutMapping("/{id}")
    @Transactional
    public ResponseEntity<Map<String, Object>> updateCaregiver(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable Integer id,
            @RequestBody Map<String, Object> body) {
        User user = principal.getUser();
        if (!"patient".equalsIgnoreCase(user.getRole())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "Only patient accounts can edit caregiver records.");
        }
        if (id == null || id <= 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid caregiver ID.");
        }

        List<Map<String, Object>> existing = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                "SELECT * FROM caregiver_profiles WHERE id = ? AND owner_user_id = ? LIMIT 1", id, user.getId()));
        if (existing.isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Caregiver record not found.");
        }

        Map<String, Object> cur = existing.get(0);
        String caregiverName = ValidationUtils.sanitizeString(
                body.containsKey("caregiverName") ? body.get("caregiverName") : cur.get("caregiver_name"), 150);
        String contactNumber = ValidationUtils.sanitizeString(
                body.containsKey("contactNumber") ? body.get("contactNumber") : cur.get("contact_number"), 30);
        String emailRaw = ValidationUtils.sanitizeString(
                body.containsKey("email") ? body.get("email") : cur.get("email"), 190);
        String email = emailRaw != null ? emailRaw.toLowerCase() : null;
        String relationship = ValidationUtils.sanitizeString(
                body.containsKey("relationship") ? body.get("relationship") : cur.get("relationship"), 80);
        String followUpNotes = ValidationUtils.sanitizeString(
                body.containsKey("followUpNotes") ? body.get("followUpNotes") : cur.get("follow_up_notes"), 1000);

        if (caregiverName == null || !ValidationUtils.isValidPhone(contactNumber)
                || !ValidationUtils.isValidEmail(email) || relationship == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Valid name, contact number, email, and relationship are required.");
        }

        List<Map<String, Object>> matchingUsers = jdbc.queryForList(
                "SELECT id FROM users WHERE LOWER(email) = ? AND role = 'caregiver' LIMIT 1", email);
        Object caregiverUserId = matchingUsers.isEmpty() ? cur.get("caregiver_user_id") : matchingUsers.get(0).get("id");

        jdbc.update(
                """
                UPDATE caregiver_profiles
                SET caregiver_user_id = ?, caregiver_name = ?, contact_number = ?, email = ?, relationship = ?, follow_up_notes = ?
                WHERE id = ? AND owner_user_id = ?
                """,
                caregiverUserId, caregiverName, contactNumber, email, relationship, followUpNotes, id, user.getId());

        int canViewMeds = !Boolean.FALSE.equals(body.get("canViewMedications")) ? 1 : 0;
        int canViewDose = !Boolean.FALSE.equals(body.get("canViewDoseStatus")) ? 1 : 0;
        int canViewMeals = !Boolean.FALSE.equals(body.get("canViewMealCheckins")) ? 1 : 0;
        int canViewRem = !Boolean.FALSE.equals(body.get("canViewReminders")) ? 1 : 0;
        int canManage = Boolean.TRUE.equals(body.get("canManageSchedules")) ? 1 : 0;
        String rawStatus = body.get("accessStatus") != null ? String.valueOf(body.get("accessStatus")) : "active";
        String accessStatus = List.of("active", "paused", "revoked").contains(rawStatus) ? rawStatus : "active";

        jdbc.update(
                """
                UPDATE caregiver_patient_access
                SET can_view_medications = ?, can_view_dose_status = ?, can_view_meal_checkins = ?,
                    can_view_reminders = ?, can_manage_schedules = ?, access_status = ?
                WHERE caregiver_profile_id = ?
                """,
                canViewMeds, canViewDose, canViewMeals, canViewRem, canManage, accessStatus, id);

        return ResponseEntity.ok(Map.of("message", "Caregiver updated successfully."));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Map<String, Object>> deleteCaregiver(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable Integer id) {
        User user = principal.getUser();
        if (!"patient".equalsIgnoreCase(user.getRole())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "Only patient accounts can delete caregiver records.");
        }
        if (id == null || id <= 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid caregiver ID.");
        }

        List<Map<String, Object>> existing = jdbc.queryForList(
                "SELECT id FROM caregiver_profiles WHERE id = ? AND owner_user_id = ? LIMIT 1", id, user.getId());
        if (existing.isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Caregiver record not found.");
        }

        jdbc.update("DELETE FROM caregiver_profiles WHERE id = ? AND owner_user_id = ?", id, user.getId());
        return ResponseEntity.ok(Map.of("message", "Caregiver removed."));
    }
}
