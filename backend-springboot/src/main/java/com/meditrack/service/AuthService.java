package com.meditrack.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.meditrack.config.GlobalExceptionHandler.ApiException;
import com.meditrack.entity.CaregiverPatientAccess;
import com.meditrack.entity.CaregiverProfile;
import com.meditrack.entity.PasswordReset;
import com.meditrack.entity.PatientProfile;
import com.meditrack.entity.User;
import com.meditrack.entity.UserPreference;
import com.meditrack.repository.CaregiverPatientAccessRepository;
import com.meditrack.repository.CaregiverProfileRepository;
import com.meditrack.repository.PasswordResetRepository;
import com.meditrack.repository.PatientProfileRepository;
import com.meditrack.repository.UserPreferenceRepository;
import com.meditrack.repository.UserRepository;
import com.meditrack.security.JwtTokenProvider;
import com.meditrack.util.DateTimeUtils;
import com.meditrack.util.ValidationUtils;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {

    private static final Map<String, String> DEFAULT_MEAL_TIMES = Map.of(
            "breakfast", "08:00",
            "lunch", "13:00",
            "snacks", "17:00",
            "dinner", "20:00"
    );

    private final UserRepository userRepository;
    private final UserPreferenceRepository userPreferenceRepository;
    private final PatientProfileRepository patientProfileRepository;
    private final CaregiverProfileRepository caregiverProfileRepository;
    private final CaregiverPatientAccessRepository caregiverPatientAccessRepository;
    private final PasswordResetRepository passwordResetRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtTokenProvider jwtTokenProvider;
    private final ObjectMapper objectMapper;

    public AuthService(
            UserRepository userRepository,
            UserPreferenceRepository userPreferenceRepository,
            PatientProfileRepository patientProfileRepository,
            CaregiverProfileRepository caregiverProfileRepository,
            CaregiverPatientAccessRepository caregiverPatientAccessRepository,
            PasswordResetRepository passwordResetRepository,
            PasswordEncoder passwordEncoder,
            JwtTokenProvider jwtTokenProvider,
            ObjectMapper objectMapper) {
        this.userRepository = userRepository;
        this.userPreferenceRepository = userPreferenceRepository;
        this.patientProfileRepository = patientProfileRepository;
        this.caregiverProfileRepository = caregiverProfileRepository;
        this.caregiverPatientAccessRepository = caregiverPatientAccessRepository;
        this.passwordResetRepository = passwordResetRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtTokenProvider = jwtTokenProvider;
        this.objectMapper = objectMapper;
    }

    public Map<String, Object> parseMealTimes(String raw) {
        Map<String, Object> result = new LinkedHashMap<>(DEFAULT_MEAL_TIMES);
        if (raw == null || raw.isBlank()) return result;
        try {
            Map<String, String> parsed = objectMapper.readValue(raw, new TypeReference<>() {});
            for (String key : List.of("breakfast", "lunch", "snacks", "dinner")) {
                if (parsed.get(key) != null && !parsed.get(key).isBlank()) {
                    result.put(key, parsed.get(key));
                }
            }
        } catch (Exception ignored) {}
        return result;
    }

    public Map<String, Object> getUserWithPreferences(Integer userId) {
        User u = userRepository.findById(userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "User not found."));
        UserPreference up = userPreferenceRepository.findByUserId(userId).orElse(null);

        Integer patientProfileId = null;
        List<Map<String, Object>> assignedPatients = new ArrayList<>();

        if ("patient".equalsIgnoreCase(u.getRole())) {
            patientProfileId = patientProfileRepository.findByUserId(u.getId())
                    .map(PatientProfile::getId)
                    .orElse(null);
        } else if ("caregiver".equalsIgnoreCase(u.getRole())) {
            List<CaregiverPatientAccess> rows =
                    caregiverPatientAccessRepository.findActiveAccessForCaregiverUser(u.getId());
            for (CaregiverPatientAccess cpa : rows) {
                Map<String, Object> p = new LinkedHashMap<>();
                p.put("patient_id", cpa.getPatient().getId());
                p.put("full_name", cpa.getPatient().getFullName());
                p.put("age", cpa.getPatient().getAge());
                p.put("can_view_medications", Boolean.TRUE.equals(cpa.getCanViewMedications()) ? 1 : 0);
                p.put("can_view_dose_status", Boolean.TRUE.equals(cpa.getCanViewDoseStatus()) ? 1 : 0);
                p.put("can_view_meal_checkins", Boolean.TRUE.equals(cpa.getCanViewMealCheckins()) ? 1 : 0);
                p.put("can_view_reminders", Boolean.TRUE.equals(cpa.getCanViewReminders()) ? 1 : 0);
                p.put("can_manage_schedules", Boolean.TRUE.equals(cpa.getCanManageSchedules()) ? 1 : 0);
                assignedPatients.add(p);
            }
        }

        Map<String, Object> prefs = new LinkedHashMap<>();
        prefs.put("theme", up != null && up.getTheme() != null ? up.getTheme() : "soft-lavender");
        prefs.put("language", up != null && up.getLanguage() != null ? up.getLanguage() : u.getPreferredLanguage());
        prefs.put("viewMode", up != null && up.getViewMode() != null ? up.getViewMode() : "desktop");
        prefs.put("soundAlertsEnabled", up == null || !Boolean.FALSE.equals(up.getSoundAlertsEnabled()));
        prefs.put("soundTone", up != null && up.getSoundTone() != null ? up.getSoundTone() : "gentle_chime");
        prefs.put("alarmVolume", up != null && up.getAlarmVolume() != null ? up.getAlarmVolume() : 80);
        prefs.put("mealTimes", parseMealTimes(up != null ? up.getMealTimes() : null));
        prefs.put("pushNotificationsEnabled", up == null || !Boolean.FALSE.equals(up.getPushNotificationsEnabled()));

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", u.getId());
        out.put("fullName", u.getFullName());
        out.put("email", u.getEmail());
        out.put("phoneNumber", u.getPhoneNumber());
        out.put("role", u.getRole());
        out.put("age", u.getAge());
        out.put("patientProfileId", patientProfileId);
        out.put("assignedPatients", assignedPatients);
        out.put("preferences", prefs);
        return out;
    }

    @Transactional
    public AuthResult register(Map<String, Object> body) {
        String fullName = ValidationUtils.sanitizeString(
                body.get("fullName") != null ? body.get("fullName") : body.get("full_name"), 150);
        String emailRaw = ValidationUtils.sanitizeString(body.get("email"), 190);
        String email = emailRaw != null ? emailRaw.toLowerCase() : null;
        String phoneNumber = ValidationUtils.sanitizeString(
                body.get("phoneNumber") != null ? body.get("phoneNumber") : body.get("phone_number"), 30);
        String password = body.get("password") instanceof String s ? s : null;
        String role = "caregiver".equals(body.get("role")) ? "caregiver" : "patient";

        Integer age = null;
        if (body.get("age") != null && !String.valueOf(body.get("age")).isBlank()) {
            try {
                age = Integer.parseInt(String.valueOf(body.get("age")).trim());
            } catch (Exception e) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "Age must be between 1 and 120.");
            }
            if (age < 1 || age > 120) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "Age must be between 1 and 120.");
            }
        }

        Object langObj = body.get("preferredLanguage") != null ? body.get("preferredLanguage") : body.get("preferred_language");
        String preferredLanguage = langObj != null && ValidationUtils.VALID_LANGUAGES.contains(String.valueOf(langObj))
                ? String.valueOf(langObj)
                : "en";

        if (fullName == null || fullName.length() < 2) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Please enter a valid full name.");
        }
        if (!ValidationUtils.isValidEmail(email)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Please enter a valid email address.");
        }
        if (!ValidationUtils.isValidPhone(phoneNumber)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Please enter a valid phone number.");
        }
        if (!ValidationUtils.isStrongEnoughPassword(password)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Password must be at least 8 characters long.");
        }
        if (userRepository.existsByEmail(email)) {
            throw new ApiException(HttpStatus.CONFLICT, "An account with this email already exists.");
        }

        LocalDateTime now = DateTimeUtils.nowIST();
        User u = new User();
        u.setFullName(fullName);
        u.setEmail(email);
        u.setPhoneNumber(phoneNumber);
        u.setPasswordHash(passwordEncoder.encode(password));
        u.setRole(role);
        u.setAge(age);
        u.setPreferredLanguage(preferredLanguage);
        u.setIsActive(true);
        u.setCreatedAt(now);
        u.setUpdatedAt(now);
        u = userRepository.save(u);

        UserPreference up = new UserPreference();
        up.setUser(u);
        up.setTheme("soft-lavender");
        up.setLanguage(preferredLanguage);
        up.setViewMode("desktop");
        up.setSoundAlertsEnabled(true);
        up.setSoundTone("gentle_chime");
        up.setAlarmVolume(80);
        up.setPushNotificationsEnabled(true);
        up.setCreatedAt(now);
        up.setUpdatedAt(now);
        userPreferenceRepository.save(up);

        Integer patientProfileId = null;
        if ("patient".equals(role)) {
            PatientProfile pp = new PatientProfile();
            pp.setUser(u);
            pp.setFullName(fullName);
            pp.setAge(age);
            pp.setContactNumber(phoneNumber);
            pp.setEmail(email);
            pp.setPreferredLanguage(preferredLanguage);
            pp.setCreatedAt(now);
            pp.setUpdatedAt(now);
            pp = patientProfileRepository.save(pp);
            patientProfileId = pp.getId();
        } else {
            List<CaregiverProfile> unlinked = caregiverProfileRepository.findByEmailIgnoreCaseAndCaregiverUserIsNull(email);
            for (CaregiverProfile cp : unlinked) {
                cp.setCaregiverUser(u);
                cp.setUpdatedAt(now);
                caregiverProfileRepository.save(cp);
            }
        }

        Map<String, Object> userPayload = getUserWithPreferences(u.getId());
        String token = jwtTokenProvider.generateToken(u.getId(), email, role, fullName, patientProfileId);
        return new AuthResult("Registration successful.", token, userPayload);
    }

    @Transactional
    public AuthResult login(Map<String, Object> body) {
        Object idRaw = body.get("email") != null ? body.get("email")
                : (body.get("identifier") != null ? body.get("identifier") : body.get("phone"));
        String identifier = ValidationUtils.sanitizeString(idRaw, 190);
        String password = body.get("password") instanceof String s ? s : null;
        Object reqRoleObj = body.get("role") != null ? body.get("role") : body.get("selectedRole");
        String requestedRole = reqRoleObj != null && !String.valueOf(reqRoleObj).isBlank()
                ? String.valueOf(reqRoleObj).toLowerCase()
                : null;

        boolean validEmail = identifier != null && ValidationUtils.isValidEmail(identifier.toLowerCase());
        boolean validPhone = identifier != null && ValidationUtils.isValidPhone(identifier);

        if ((!validEmail && !validPhone) || password == null || password.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Email or phone and password are required.");
        }
        if (requestedRole != null && !List.of("patient", "caregiver").contains(requestedRole)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid login role selected.");
        }

        User user;
        if (validEmail) {
            user = userRepository.findByEmail(identifier.toLowerCase())
                    .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "Invalid credentials."));
        } else {
            String digits = identifier.replaceAll("\\D", "");
            String last10 = digits.length() > 10 ? digits.substring(digits.length() - 10) : digits;
            user = userRepository.findByNormalizedPhone(digits, last10)
                    .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "Invalid credentials."));
        }
        if (!Boolean.TRUE.equals(user.getIsActive())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "This account has been deactivated.");
        }
        if (!passwordEncoder.matches(password, user.getPasswordHash())) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Invalid email or password.");
        }
        if (requestedRole != null && !requestedRole.equalsIgnoreCase(user.getRole())) {
            String expectedLabel = "caregiver".equalsIgnoreCase(user.getRole()) ? "Caregiver Login" : "Patient Login";
            throw new ApiException(HttpStatus.FORBIDDEN,
                    "This account is registered as a " + user.getRole() + ". Please switch to " + expectedLabel + " to sign in.");
        }

        user.setLastLoginAt(DateTimeUtils.nowIST());
        user.setUpdatedAt(DateTimeUtils.nowIST());
        userRepository.save(user);

        Map<String, Object> userPayload = getUserWithPreferences(user.getId());
        Integer patientProfileId = (Integer) userPayload.get("patientProfileId");
        String token = jwtTokenProvider.generateToken(
                user.getId(), user.getEmail(), user.getRole(), user.getFullName(), patientProfileId);
        return new AuthResult("Login successful.", token, userPayload);
    }

    @Transactional
    public Map<String, Object> forgotPassword(Map<String, Object> body) {
        String emailRaw = ValidationUtils.sanitizeString(body.get("email"), 190);
        String email = emailRaw != null ? emailRaw.toLowerCase() : null;
        if (!ValidationUtils.isValidEmail(email)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Please provide a valid email address.");
        }

        var userOpt = userRepository.findByEmail(email);
        if (userOpt.isEmpty()) {
            return Map.of(
                    "message", "If an account matches that email, password reset instructions are ready.",
                    "emailConfigured", false
            );
        }

        String rawToken = ValidationUtils.generateResetToken();
        String tokenHash = ValidationUtils.sha256Hex(rawToken);
        LocalDateTime now = DateTimeUtils.nowIST();

        PasswordReset pr = new PasswordReset();
        pr.setUser(userOpt.get());
        pr.setTokenHash(tokenHash);
        pr.setExpiresAt(now.plusMinutes(30));
        pr.setCreatedAt(now);
        passwordResetRepository.save(pr);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("message", "Password reset token generated. Note: External SMTP email service is not configured in local mode; use the verification code below on the Reset Password form.");
        out.put("emailConfigured", false);
        out.put("localResetToken", rawToken);
        out.put("expiresInMinutes", 30);
        return out;
    }

    @Transactional
    public Map<String, Object> resetPassword(Map<String, Object> body) {
        String token = ValidationUtils.sanitizeString(body.get("token"), 128);
        String newPassword = body.get("newPassword") instanceof String s ? s
                : (body.get("password") instanceof String p ? p : null);

        if (token == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Reset token is required.");
        }
        if (!ValidationUtils.isStrongEnoughPassword(newPassword)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "New password must be at least 8 characters long.");
        }

        String tokenHash = ValidationUtils.sha256Hex(token);
        PasswordReset pr = passwordResetRepository.findTopByTokenHashOrderByIdDesc(tokenHash)
                .filter(r -> r.getUsedAt() == null && r.getExpiresAt().isAfter(DateTimeUtils.nowIST()))
                .orElseThrow(() -> new ApiException(HttpStatus.BAD_REQUEST, "Invalid or expired password reset token."));

        User u = pr.getUser();
        u.setPasswordHash(passwordEncoder.encode(newPassword));
        u.setUpdatedAt(DateTimeUtils.nowIST());
        userRepository.save(u);

        pr.setUsedAt(DateTimeUtils.nowIST());
        passwordResetRepository.save(pr);

        return Map.of("message", "Password has been reset successfully. You may now log in.");
    }

    @Transactional
    public Map<String, Object> changePassword(Integer userId, Map<String, Object> body) {
        String currentPassword = body.get("currentPassword") instanceof String s ? s : null;
        String newPassword = body.get("newPassword") instanceof String s ? s : null;

        if (currentPassword == null || !ValidationUtils.isStrongEnoughPassword(newPassword)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Current password and a new password (min 8 chars) are required.");
        }

        User u = userRepository.findById(userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "User not found."));
        if (!passwordEncoder.matches(currentPassword, u.getPasswordHash())) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Current password is incorrect.");
        }

        u.setPasswordHash(passwordEncoder.encode(newPassword));
        u.setUpdatedAt(DateTimeUtils.nowIST());
        userRepository.save(u);

        return Map.of("message", "Password updated successfully.");
    }

    public record AuthResult(String message, String token, Map<String, Object> user) {}
}
