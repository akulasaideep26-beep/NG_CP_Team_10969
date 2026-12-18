package com.meditrack.controller;

import com.meditrack.config.GlobalExceptionHandler.ApiException;
import com.meditrack.entity.PatientProfile;
import com.meditrack.repository.PatientProfileRepository;
import com.meditrack.security.UserPrincipal;
import com.meditrack.service.PatientAccessService;
import com.meditrack.service.PatientAccessService.AccessContext;
import com.meditrack.service.UploadStorageService;
import com.meditrack.service.UploadStorageService.StoredFile;
import com.meditrack.util.DateTimeUtils;
import com.meditrack.util.ValidationUtils;
import jakarta.servlet.http.HttpServletRequest;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/profile")
public class ProfileController {

    private final PatientAccessService accessService;
    private final PatientProfileRepository patientProfileRepository;
    private final UploadStorageService uploadStorageService;
    private final JdbcTemplate jdbc;

    public ProfileController(
            PatientAccessService accessService,
            PatientProfileRepository patientProfileRepository,
            UploadStorageService uploadStorageService,
            JdbcTemplate jdbc) {
        this.accessService = accessService;
        this.patientProfileRepository = patientProfileRepository;
        this.uploadStorageService = uploadStorageService;
        this.jdbc = jdbc;
    }

    private Map<String, Object> toProfileDto(PatientProfile p) {
        Map<String, Object> dto = new LinkedHashMap<>();
        dto.put("id", p.getId());
        dto.put("fullName", p.getFullName());
        dto.put("age", p.getAge());
        dto.put("dateOfBirth", p.getDateOfBirth() != null ? p.getDateOfBirth().toString() : null);
        dto.put("contactNumber", p.getContactNumber());
        dto.put("email", p.getEmail());
        dto.put("preferredLanguage", p.getPreferredLanguage());
        dto.put("emergencyContactName", p.getEmergencyContactName());
        dto.put("emergencyContactPhone", p.getEmergencyContactPhone());
        dto.put("knownHealthConditions", p.getKnownHealthConditions());
        dto.put("allergies", p.getAllergies());
        dto.put("dietaryPreferences", p.getDietaryPreferences());
        dto.put("mobilityLimitations", p.getMobilityLimitations());
        dto.put("relevantHealthNotes", p.getRelevantHealthNotes());
        try {
            String avatarUrl = jdbc.queryForObject(
                    "SELECT COALESCE(pp.avatar_url, u.avatar_url) FROM patient_profiles pp JOIN users u ON u.id = pp.user_id WHERE pp.id = ? LIMIT 1",
                    String.class,
                    p.getId());
            dto.put("avatarUrl", avatarUrl);
        } catch (Exception ignored) {
            dto.put("avatarUrl", null);
        }
        return dto;
    }

    @GetMapping
    public ResponseEntity<Map<String, Object>> getProfile(
            @AuthenticationPrincipal UserPrincipal principal,
            HttpServletRequest request) {
        AccessContext ctx = accessService.resolveAccess(principal.getUser(), request, null, null, false);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("profile", toProfileDto(ctx.patientProfile()));
        out.put("canEdit", ctx.isOwner());
        return ResponseEntity.ok(out);
    }

    @PutMapping
    @Transactional
    public ResponseEntity<Map<String, Object>> updateProfile(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        Integer bodyPid = ValidationUtils.parsePositiveInt(body.get("patientId"));
        AccessContext ctx = accessService.resolveAccess(principal.getUser(), request, bodyPid, null, false);
        if (!ctx.isOwner()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "Only the patient account owner can edit their personal medical profile.");
        }

        PatientProfile p = ctx.patientProfile();
        String fullName = ValidationUtils.sanitizeString(
                body.containsKey("fullName") ? body.get("fullName") : p.getFullName(), 150);

        Integer age = p.getAge();
        if (body.containsKey("age")) {
            Object rawAge = body.get("age");
            if (rawAge == null || String.valueOf(rawAge).isBlank()) {
                age = null;
            } else {
                try {
                    age = Integer.parseInt(String.valueOf(rawAge).trim());
                } catch (Exception e) {
                    throw new ApiException(HttpStatus.BAD_REQUEST, "Age must be between 1 and 120.");
                }
            }
        }

        LocalDate dob = p.getDateOfBirth();
        if (body.containsKey("dateOfBirth")) {
            Object rawDob = body.get("dateOfBirth");
            dob = rawDob == null || String.valueOf(rawDob).isBlank()
                    ? null : DateTimeUtils.parseDateOrNull(String.valueOf(rawDob));
        }

        String contactNumber = ValidationUtils.sanitizeString(
                body.containsKey("contactNumber") ? body.get("contactNumber") : p.getContactNumber(), 30);
        String emailRaw = ValidationUtils.sanitizeString(
                body.containsKey("email") ? body.get("email") : p.getEmail(), 190);
        String email = emailRaw != null ? emailRaw.toLowerCase() : null;

        String langReq = body.get("preferredLanguage") != null ? String.valueOf(body.get("preferredLanguage")) : null;
        String preferredLanguage = langReq != null && ValidationUtils.VALID_LANGUAGES.contains(langReq)
                ? langReq : p.getPreferredLanguage();

        if (fullName == null || !ValidationUtils.isValidPhone(contactNumber) || !ValidationUtils.isValidEmail(email)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Valid full name, contact number, and email are required.");
        }
        if (age != null && (age < 1 || age > 120)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Age must be between 1 and 120.");
        }

        p.setFullName(fullName);
        p.setAge(age);
        p.setDateOfBirth(dob);
        p.setContactNumber(contactNumber);
        p.setEmail(email);
        p.setPreferredLanguage(preferredLanguage);
        p.setEmergencyContactName(ValidationUtils.sanitizeString(body.get("emergencyContactName"), 150));
        p.setEmergencyContactPhone(ValidationUtils.sanitizeString(body.get("emergencyContactPhone"), 30));
        p.setKnownHealthConditions(ValidationUtils.sanitizeString(body.get("knownHealthConditions"), 1000));
        p.setAllergies(ValidationUtils.sanitizeString(body.get("allergies"), 1000));
        p.setDietaryPreferences(ValidationUtils.sanitizeString(body.get("dietaryPreferences"), 255));
        p.setMobilityLimitations(ValidationUtils.sanitizeString(body.get("mobilityLimitations"), 255));
        p.setRelevantHealthNotes(ValidationUtils.sanitizeString(body.get("relevantHealthNotes"), 2000));
        p.setUpdatedAt(DateTimeUtils.nowIST());
        p = patientProfileRepository.save(p);

        jdbc.update(
                "UPDATE users SET full_name = ?, age = ?, phone_number = ?, preferred_language = ? WHERE id = ?",
                fullName, age, contactNumber, preferredLanguage, principal.getUser().getId());
        jdbc.update(
                "UPDATE user_preferences SET language = ? WHERE user_id = ?",
                preferredLanguage, principal.getUser().getId());

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("message", "Patient profile updated.");
        out.put("profile", toProfileDto(p));
        return ResponseEntity.ok(out);
    }

    @PostMapping(value = "/avatar", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Transactional
    public ResponseEntity<Map<String, Object>> uploadProfileAvatar(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam("avatar") MultipartFile file) {
        StoredFile stored = uploadStorageService.storeAvatarImage(file);
        String avatarUrl = "/uploads/avatars/" + stored.filename();
        Integer userId = principal.getUser().getId();
        String role = principal.getUser().getRole();

        jdbc.update("UPDATE users SET avatar_url = ? WHERE id = ?", avatarUrl, userId);
        if ("patient".equalsIgnoreCase(role)) {
            jdbc.update("UPDATE patient_profiles SET avatar_url = ? WHERE user_id = ?", avatarUrl, userId);
        } else if ("caregiver".equalsIgnoreCase(role)) {
            jdbc.update("UPDATE caregiver_profiles SET avatar_url = COALESCE(avatar_url, ?) WHERE caregiver_user_id = ?",
                    avatarUrl, userId);
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("message", "Profile photo updated.");
        out.put("avatarUrl", avatarUrl);
        return ResponseEntity.ok(out);
    }
}
