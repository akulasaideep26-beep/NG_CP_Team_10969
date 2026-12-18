package com.meditrack.controller;

import com.meditrack.config.GlobalExceptionHandler.ApiException;
import com.meditrack.entity.MedicationSchedule;
import com.meditrack.entity.MedicineInformation;
import com.meditrack.repository.MedicationScheduleRepository;
import com.meditrack.repository.MedicineInformationRepository;
import com.meditrack.security.UserPrincipal;
import com.meditrack.service.PatientAccessService;
import com.meditrack.service.PatientAccessService.AccessContext;
import com.meditrack.service.ScheduleService;
import com.meditrack.util.DateTimeUtils;
import com.meditrack.util.JdbcRowHelper;
import com.meditrack.util.ValidationUtils;
import jakarta.servlet.http.HttpServletRequest;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/medications")
public class MedicationController {

    private final PatientAccessService accessService;
    private final ScheduleService scheduleService;
    private final MedicationScheduleRepository scheduleRepository;
    private final MedicineInformationRepository medicineInfoRepository;
    private final JdbcTemplate jdbc;

    public MedicationController(
            PatientAccessService accessService,
            ScheduleService scheduleService,
            MedicationScheduleRepository scheduleRepository,
            MedicineInformationRepository medicineInfoRepository,
            JdbcTemplate jdbc) {
        this.accessService = accessService;
        this.scheduleService = scheduleService;
        this.scheduleRepository = scheduleRepository;
        this.medicineInfoRepository = medicineInfoRepository;
        this.jdbc = jdbc;
    }

    @GetMapping
    public ResponseEntity<Map<String, Object>> listMedications(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(required = false) String date,
            HttpServletRequest request) {
        AccessContext ctx = accessService.resolveAccess(principal.getUser(), request, null, "can_view_medications", false);
        LocalDate targetDate = DateTimeUtils.parseDateOrToday(date);

        List<Map<String, Object>> schedules = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                """
                SELECT ms.*, mi.medicine_category, mi.trusted_source,
                       COALESCE(ms.image_url, mi.image_url) AS resolved_image_url
                FROM medication_schedules ms
                LEFT JOIN medicine_information mi ON mi.id = ms.medicine_info_id
                WHERE ms.patient_id = ? AND ms.is_active = 1
                ORDER BY ms.created_at DESC
                """,
                ctx.patientProfile().getId()));

        Map<String, Object> daily = scheduleService.getDailyDoses(ctx.patientProfile().getId(), targetDate);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("date", targetDate.toString());
        out.put("schedules", schedules);
        out.put("dailyDoses", daily.get("doses"));
        out.put("summary", daily.get("summary"));
        return ResponseEntity.ok(out);
    }

    private MedicineInformation matchOrCreateMedicineInfo(
            String medicineName,
            String brand,
            String strength,
            String imageUrl,
            Map<String, Object> body) {
        if (medicineName == null || medicineName.isBlank()) return null;
        String clean = medicineName.trim();
        var existing = medicineInfoRepository.findFirstByMedicineNameIgnoreCaseOrGenericNameIgnoreCase(clean, clean);
        if (existing.isPresent()) {
            MedicineInformation mi = existing.get();
            if (imageUrl != null && !imageUrl.isBlank() && (mi.getImageUrl() == null || mi.getImageUrl().isBlank())) {
                mi.setImageUrl(imageUrl);
                mi.setUpdatedAt(DateTimeUtils.nowIST());
                medicineInfoRepository.save(mi);
            }
            return mi;
        }

        String uses = ValidationUtils.sanitizeString(body.get("uses"), 1000);
        String foodInfo = ValidationUtils.sanitizeString(body.get("foodInfo"), 1000);
        String sideEffects = ValidationUtils.sanitizeString(body.get("commonSideEffects"), 1000);
        String precautions = ValidationUtils.sanitizeString(body.get("importantPrecautions"), 1000);
        String storage = ValidationUtils.sanitizeString(body.get("storageInstructions"), 500);

        if (uses != null || foodInfo != null || sideEffects != null || precautions != null) {
            LocalDateTime now = DateTimeUtils.nowIST();
            MedicineInformation mi = new MedicineInformation();
            mi.setMedicineName(clean);
            mi.setGenericName(clean);
            mi.setBrandExamples(brand != null ? brand : "Standard Generic");
            mi.setStandardStrengths(strength != null ? strength : "As prescribed");
            mi.setMedicineCategory("Scanned Medicine Reference");
            mi.setGeneralUses(uses != null ? uses : "Verify therapeutic uses with your doctor or pharmacist.");
            mi.setCommonSideEffects(sideEffects != null ? sideEffects : "Refer to package insert for side effects.");
            mi.setImportantPrecautions(precautions != null ? precautions : "Verify strength and expiry date before taking.");
            mi.setFoodInteractions(foodInfo != null ? foodInfo : "Follow prescription meal timing instructions.");
            mi.setStorageInstructions(storage != null ? storage : "Store in a cool, dry place away from sunlight and moisture.");
            mi.setTrustedSource("Scanned Packaging / Label Reference");
            mi.setImageUrl(imageUrl);
            mi.setIsVerified(true);
            mi.setCreatedAt(now);
            mi.setUpdatedAt(now);
            return medicineInfoRepository.save(mi);
        }
        return null;
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> createMedication(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        Integer bodyPid = ValidationUtils.parsePositiveInt(body.get("patientId"));
        AccessContext ctx = accessService.resolveAccess(principal.getUser(), request, bodyPid, "can_view_medications", true);

        String medicineName = ValidationUtils.sanitizeString(
                body.get("medicineName") != null ? body.get("medicineName") : body.get("medicine_name"), 150);
        String brand = ValidationUtils.sanitizeString(body.get("brand"), 150);
        String strength = ValidationUtils.sanitizeString(body.get("strength"), 80);
        String dosage = ValidationUtils.sanitizeString(body.get("dosage"), 100);
        String frequency = ValidationUtils.sanitizeString(body.get("frequency"), 100);
        if (frequency == null) frequency = "Once Daily";

        LocalTime morningTiming = DateTimeUtils.normalizeTime(str(body.get("morningTiming"), body.get("morning_timing")));
        LocalTime afternoonTiming = DateTimeUtils.normalizeTime(str(body.get("afternoonTiming"), body.get("afternoon_timing")));
        LocalTime nightTiming = DateTimeUtils.normalizeTime(str(body.get("nightTiming"), body.get("night_timing")));

        String foodRaw = str(body.get("foodInstruction"), body.get("food_instruction"));
        String foodInstruction = (foodRaw != null && ValidationUtils.VALID_FOOD_INSTRUCTIONS.contains(foodRaw))
                ? foodRaw : "After Food";

        Integer durationDays = ValidationUtils.parsePositiveInt(
                body.get("durationDays") != null ? body.get("durationDays") : body.get("duration_days"));
        LocalDate startDate = DateTimeUtils.parseDateOrToday(str(body.get("startDate"), body.get("start_date")));
        LocalDate endDate = DateTimeUtils.parseDateOrNull(str(body.get("endDate"), body.get("end_date")));
        if (endDate == null && durationDays != null) {
            endDate = startDate.plusDays(durationDays);
        }

        String doctorInstructions = ValidationUtils.sanitizeString(
                body.get("doctorInstructions") != null ? body.get("doctorInstructions") : body.get("doctor_instructions"), 1000);
        String imageUrl = ValidationUtils.sanitizeString(
                body.get("imageUrl") != null ? body.get("imageUrl") : body.get("image_url"), 500);

        if (medicineName == null || dosage == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Medicine name and dosage are required.");
        }
        if (morningTiming == null && afternoonTiming == null && nightTiming == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Please specify at least one timing (Morning, Afternoon, or Night).");
        }

        Integer explicitInfoId = ValidationUtils.parsePositiveInt(
                body.get("medicineInfoId") != null ? body.get("medicineInfoId") : body.get("medicine_info_id"));
        MedicineInformation medInfo = explicitInfoId != null
                ? medicineInfoRepository.findById(explicitInfoId).orElse(null)
                : matchOrCreateMedicineInfo(medicineName, brand, strength, imageUrl, body);

        LocalDateTime now = DateTimeUtils.nowIST();
        MedicationSchedule ms = new MedicationSchedule();
        ms.setPatient(ctx.patientProfile());
        ms.setMedicineInformation(medInfo);
        ms.setMedicineName(medicineName);
        ms.setBrand(brand);
        ms.setStrength(strength);
        ms.setDosage(dosage);
        ms.setFrequency(frequency);
        ms.setRecurrenceType("daily");
        ms.setTimezone("Asia/Kolkata");
        ms.setMorningTiming(morningTiming);
        ms.setAfternoonTiming(afternoonTiming);
        ms.setNightTiming(nightTiming);
        ms.setFoodInstruction(foodInstruction);
        ms.setDurationDays(durationDays);
        ms.setStartDate(startDate);
        ms.setEndDate(endDate);
        ms.setDoctorInstructions(doctorInstructions);
        ms.setImageUrl(imageUrl);
        ms.setIsActive(true);
        ms.setVerificationStatus("patient_verified");
        ms.setCreatedAt(now);
        ms.setUpdatedAt(now);
        ms = scheduleRepository.save(ms);

        scheduleService.rebuildFutureRemindersForSchedule(ms);

        Map<String, Object> createdRow = JdbcRowHelper.normalizeRow(
                jdbc.queryForMap("SELECT * FROM medication_schedules WHERE id = ? LIMIT 1", ms.getId()));
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of(
                "message", "Medication schedule saved.",
                "medication", createdRow
        ));
    }

    @PutMapping("/{id}")
    public ResponseEntity<Map<String, Object>> updateMedication(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable Integer id,
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        Integer bodyPid = ValidationUtils.parsePositiveInt(body.get("patientId"));
        AccessContext ctx = accessService.resolveAccess(principal.getUser(), request, bodyPid, "can_view_medications", true);

        MedicationSchedule ms = scheduleRepository.findById(id)
                .filter(s -> s.getPatient().getId().equals(ctx.patientProfile().getId()))
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Medication schedule not found."));

        String medicineName = body.containsKey("medicineName") || body.containsKey("medicine_name")
                ? ValidationUtils.sanitizeString(str(body.get("medicineName"), body.get("medicine_name")), 150)
                : ms.getMedicineName();
        String brand = body.containsKey("brand")
                ? ValidationUtils.sanitizeString(body.get("brand"), 150)
                : ms.getBrand();
        String strength = body.containsKey("strength")
                ? ValidationUtils.sanitizeString(body.get("strength"), 80)
                : ms.getStrength();
        String dosage = body.containsKey("dosage")
                ? ValidationUtils.sanitizeString(body.get("dosage"), 100)
                : ms.getDosage();
        String frequency = body.containsKey("frequency")
                ? ValidationUtils.sanitizeString(body.get("frequency"), 100)
                : ms.getFrequency();

        LocalTime morningTiming = body.containsKey("morningTiming") || body.containsKey("morning_timing")
                ? DateTimeUtils.normalizeTime(str(body.get("morningTiming"), body.get("morning_timing")))
                : ms.getMorningTiming();
        LocalTime afternoonTiming = body.containsKey("afternoonTiming") || body.containsKey("afternoon_timing")
                ? DateTimeUtils.normalizeTime(str(body.get("afternoonTiming"), body.get("afternoon_timing")))
                : ms.getAfternoonTiming();
        LocalTime nightTiming = body.containsKey("nightTiming") || body.containsKey("night_timing")
                ? DateTimeUtils.normalizeTime(str(body.get("nightTiming"), body.get("night_timing")))
                : ms.getNightTiming();

        String foodRaw = str(body.get("foodInstruction"), body.get("food_instruction"));
        String foodInstruction = (foodRaw != null && ValidationUtils.VALID_FOOD_INSTRUCTIONS.contains(foodRaw))
                ? foodRaw : ms.getFoodInstruction();

        Integer durationDays = body.containsKey("durationDays") || body.containsKey("duration_days")
                ? ValidationUtils.parsePositiveInt(body.get("durationDays") != null ? body.get("durationDays") : body.get("duration_days"))
                : ms.getDurationDays();

        LocalDate startDate = body.containsKey("startDate") || body.containsKey("start_date")
                ? DateTimeUtils.parseDateOrToday(str(body.get("startDate"), body.get("start_date")))
                : ms.getStartDate();
        LocalDate endDate = body.containsKey("endDate") || body.containsKey("end_date")
                ? DateTimeUtils.parseDateOrNull(str(body.get("endDate"), body.get("end_date")))
                : ms.getEndDate();
        if (endDate == null && durationDays != null) {
            endDate = startDate.plusDays(durationDays);
        }

        String doctorInstructions = body.containsKey("doctorInstructions") || body.containsKey("doctor_instructions")
                ? ValidationUtils.sanitizeString(str(body.get("doctorInstructions"), body.get("doctor_instructions")), 1000)
                : ms.getDoctorInstructions();
        String imageUrl = body.containsKey("imageUrl") || body.containsKey("image_url")
                ? ValidationUtils.sanitizeString(str(body.get("imageUrl"), body.get("image_url")), 500)
                : ms.getImageUrl();

        if (medicineName == null || dosage == null || (morningTiming == null && afternoonTiming == null && nightTiming == null)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Medicine name, dosage, and at least one timing are required.");
        }

        MedicineInformation medInfo = medicineInfoRepository
                .findFirstByMedicineNameIgnoreCaseOrGenericNameIgnoreCase(medicineName, medicineName)
                .orElse(null);

        ms.setMedicineInformation(medInfo);
        ms.setMedicineName(medicineName);
        ms.setBrand(brand);
        ms.setStrength(strength);
        ms.setDosage(dosage);
        ms.setFrequency(frequency);
        ms.setMorningTiming(morningTiming);
        ms.setAfternoonTiming(afternoonTiming);
        ms.setNightTiming(nightTiming);
        ms.setFoodInstruction(foodInstruction);
        ms.setDurationDays(durationDays);
        ms.setStartDate(startDate);
        ms.setEndDate(endDate);
        ms.setDoctorInstructions(doctorInstructions);
        ms.setImageUrl(imageUrl);
        ms.setUpdatedAt(DateTimeUtils.nowIST());
        ms = scheduleRepository.save(ms);

        scheduleService.rebuildFutureRemindersForSchedule(ms);

        Map<String, Object> updatedRow = JdbcRowHelper.normalizeRow(
                jdbc.queryForMap("SELECT * FROM medication_schedules WHERE id = ? LIMIT 1", ms.getId()));
        return ResponseEntity.ok(Map.of(
                "message", "Medication schedule updated.",
                "medication", updatedRow
        ));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Map<String, Object>> deleteMedication(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable Integer id,
            HttpServletRequest request) {
        AccessContext ctx = accessService.resolveAccess(principal.getUser(), request, null, "can_view_medications", true);

        MedicationSchedule ms = scheduleRepository.findById(id)
                .filter(s -> s.getPatient().getId().equals(ctx.patientProfile().getId()))
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Medication schedule not found."));

        scheduleRepository.delete(ms);
        return ResponseEntity.ok(Map.of("message", "Medication schedule deleted."));
    }

    private String str(Object a, Object b) {
        Object val = a != null ? a : b;
        return val != null ? String.valueOf(val) : null;
    }
}
