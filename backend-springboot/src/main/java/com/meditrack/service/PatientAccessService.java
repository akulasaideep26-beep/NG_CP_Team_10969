package com.meditrack.service;

import com.meditrack.config.GlobalExceptionHandler.ApiException;
import com.meditrack.entity.CaregiverPatientAccess;
import com.meditrack.entity.PatientProfile;
import com.meditrack.entity.User;
import com.meditrack.repository.CaregiverPatientAccessRepository;
import com.meditrack.repository.PatientProfileRepository;
import com.meditrack.util.ValidationUtils;
import jakarta.servlet.http.HttpServletRequest;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

@Service
public class PatientAccessService {

    public record AccessContext(PatientProfile patientProfile, Map<String, Object> permissions, boolean isOwner) {}

    private final PatientProfileRepository patientProfileRepository;
    private final CaregiverPatientAccessRepository caregiverPatientAccessRepository;

    public PatientAccessService(
            PatientProfileRepository patientProfileRepository,
            CaregiverPatientAccessRepository caregiverPatientAccessRepository) {
        this.patientProfileRepository = patientProfileRepository;
        this.caregiverPatientAccessRepository = caregiverPatientAccessRepository;
    }

    public AccessContext resolveAccess(
            User user,
            HttpServletRequest request,
            Integer bodyPatientId,
            String requiredPermission,
            boolean requireWrite) {

        Integer requestedId = ValidationUtils.parsePositiveInt(request.getParameter("patientId"));
        if (requestedId == null) requestedId = ValidationUtils.parsePositiveInt(bodyPatientId);
        if (requestedId == null) requestedId = ValidationUtils.parsePositiveInt(request.getHeader("X-Patient-Id"));

        if ("patient".equalsIgnoreCase(user.getRole())) {
            PatientProfile own = patientProfileRepository.findByUserId(user.getId())
                    .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Patient profile not found."));
            if (requestedId != null && !requestedId.equals(own.getId())) {
                throw new ApiException(HttpStatus.FORBIDDEN,
                        "Access denied: You are not authorized to access another patient's records.");
            }
            Map<String, Object> perms = new LinkedHashMap<>();
            perms.put("can_view_medications", 1);
            perms.put("can_view_dose_status", 1);
            perms.put("can_view_meal_checkins", 1);
            perms.put("can_view_reminders", 1);
            perms.put("can_manage_schedules", 1);
            perms.put("isOwner", true);
            return new AccessContext(own, perms, true);
        }

        if ("caregiver".equalsIgnoreCase(user.getRole())) {
            List<CaregiverPatientAccess> accessRows =
                    caregiverPatientAccessRepository.findActiveAccessForCaregiverUser(user.getId());
            if (accessRows.isEmpty()) {
                throw new ApiException(HttpStatus.FORBIDDEN,
                        "No active patient assignments found for this caregiver account.");
            }

            CaregiverPatientAccess matched = accessRows.get(0);
            if (requestedId != null) {
                final Integer targetId = requestedId;
                matched = accessRows.stream()
                        .filter(r -> r.getPatient().getId().equals(targetId))
                        .findFirst()
                        .orElseThrow(() -> new ApiException(HttpStatus.FORBIDDEN,
                                "Access denied: You do not have permission to view this patient's records."));
            }

            if (requiredPermission != null && !hasPermission(matched, requiredPermission)) {
                throw new ApiException(HttpStatus.FORBIDDEN,
                        "Access denied: Missing permission (" + requiredPermission + ").");
            }
            if (requireWrite && !Boolean.TRUE.equals(matched.getCanManageSchedules())) {
                throw new ApiException(HttpStatus.FORBIDDEN,
                        "Read-only caregiver access: Schedule modification permission is not enabled.");
            }

            Map<String, Object> perms = new LinkedHashMap<>();
            perms.put("can_view_medications", Boolean.TRUE.equals(matched.getCanViewMedications()) ? 1 : 0);
            perms.put("can_view_dose_status", Boolean.TRUE.equals(matched.getCanViewDoseStatus()) ? 1 : 0);
            perms.put("can_view_meal_checkins", Boolean.TRUE.equals(matched.getCanViewMealCheckins()) ? 1 : 0);
            perms.put("can_view_reminders", Boolean.TRUE.equals(matched.getCanViewReminders()) ? 1 : 0);
            perms.put("can_manage_schedules", Boolean.TRUE.equals(matched.getCanManageSchedules()) ? 1 : 0);
            perms.put("isOwner", false);

            return new AccessContext(matched.getPatient(), perms, false);
        }

        throw new ApiException(HttpStatus.FORBIDDEN, "Unauthorized role.");
    }

    private boolean hasPermission(CaregiverPatientAccess access, String perm) {
        return switch (perm) {
            case "can_view_medications" -> Boolean.TRUE.equals(access.getCanViewMedications());
            case "can_view_dose_status" -> Boolean.TRUE.equals(access.getCanViewDoseStatus());
            case "can_view_meal_checkins" -> Boolean.TRUE.equals(access.getCanViewMealCheckins());
            case "can_view_reminders" -> Boolean.TRUE.equals(access.getCanViewReminders());
            case "can_manage_schedules" -> Boolean.TRUE.equals(access.getCanManageSchedules());
            default -> false;
        };
    }
}
