package com.meditrack.controller;

import com.meditrack.config.GlobalExceptionHandler.ApiException;
import com.meditrack.entity.MedicationSchedule;
import com.meditrack.repository.MedicationScheduleRepository;
import com.meditrack.security.UserPrincipal;
import com.meditrack.service.OcrService;
import com.meditrack.service.PatientAccessService;
import com.meditrack.service.PatientAccessService.AccessContext;
import com.meditrack.service.ScheduleService;
import com.meditrack.service.UploadStorageService;
import com.meditrack.service.UploadStorageService.StoredFile;
import com.meditrack.util.DateTimeUtils;
import com.meditrack.util.JdbcRowHelper;
import com.meditrack.util.ValidationUtils;
import jakarta.servlet.http.HttpServletRequest;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.PreparedStatement;
import java.sql.Statement;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.*;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/prescriptions")
public class PrescriptionController {

    private final PatientAccessService accessService;
    private final UploadStorageService storageService;
    private final OcrService ocrService;
    private final ScheduleService scheduleService;
    private final MedicationScheduleRepository scheduleRepository;
    private final JdbcTemplate jdbc;

    public PrescriptionController(
            PatientAccessService accessService,
            UploadStorageService storageService,
            OcrService ocrService,
            ScheduleService scheduleService,
            MedicationScheduleRepository scheduleRepository,
            JdbcTemplate jdbc) {
        this.accessService = accessService;
        this.storageService = storageService;
        this.ocrService = ocrService;
        this.scheduleService = scheduleService;
        this.scheduleRepository = scheduleRepository;
        this.jdbc = jdbc;
    }

    @PostMapping({"/scan", "/upload"})
    public ResponseEntity<Map<String, Object>> uploadAndScanPrescription(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(value = "document", required = false) MultipartFile document,
            @RequestParam(value = "sourceType", required = false) String sourceTypeRaw,
            HttpServletRequest request) {
        AccessContext ctx = accessService.resolveAccess(principal.getUser(), request, null, "can_view_medications", true);
        StoredFile stored = storageService.storePrescriptionFile(document);

        try {
            String sourceType = "medicine_scan".equals(sourceTypeRaw) ? "medicine_scan" : "prescription_scan";
            Object extractedMedicines = List.of();
            Map<String, Object> medicineScanAnalysis = null;
            int ocrConfidence;
            String ocrRawText;
            Object ocrNotice = null;
            String doctorName = null;

            if ("medicine_scan".equals(sourceType)) {
                Map<String, Object> pkg = ocrService.validateAndAnalyzeMedicinePackaging(stored.path(), stored.mimeType());
                if (!Boolean.TRUE.equals(pkg.get("isValid"))) {
                    storageService.removeFileQuietly(stored.path());
                    return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY)
                            .body(Map.of("error", pkg.get("error"), "rejected", true));
                }
                ocrConfidence = ((Number) pkg.get("ocrConfidence")).intValue();
                ocrRawText = (String) pkg.get("ocrRawText");
                medicineScanAnalysis = pkg;
            } else {
                Map<String, Object> scan = ocrService.validateAndParsePrescription(stored.path(), stored.mimeType());
                if (!Boolean.TRUE.equals(scan.get("isValid"))) {
                    storageService.removeFileQuietly(stored.path());
                    return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY)
                            .body(Map.of("error", scan.get("error"), "rejected", true));
                }
                ocrConfidence = ((Number) scan.get("ocrConfidence")).intValue();
                ocrRawText = (String) scan.get("ocrRawText");
                ocrNotice = scan.get("ocrNotice");
                doctorName = (String) scan.get("doctorName");
                extractedMedicines = scan.get("extractedMedicines");
            }

            KeyHolder kh = new GeneratedKeyHolder();
            final String finalDoctor = doctorName;
            final String finalOcrText = ocrRawText != null && !ocrRawText.isBlank() ? ocrRawText : null;
            jdbc.update(con -> {
                PreparedStatement ps = con.prepareStatement(
                        """
                        INSERT INTO prescriptions (
                          patient_id, uploaded_by_user_id, source_type, file_name, stored_file_path,
                          mime_type, file_size_bytes, ocr_raw_text, doctor_name, verification_status
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_verification')
                        """,
                        Statement.RETURN_GENERATED_KEYS);
                ps.setInt(1, ctx.patientProfile().getId());
                ps.setInt(2, principal.getUser().getId());
                ps.setString(3, sourceType);
                ps.setString(4, ValidationUtils.sanitizeString(stored.originalName(), 255));
                ps.setString(5, stored.filename());
                ps.setString(6, stored.mimeType());
                ps.setLong(7, stored.size());
                ps.setString(8, finalOcrText);
                ps.setString(9, finalDoctor);
                return ps;
            }, kh);

            Map<String, Object> out = new LinkedHashMap<>();
            out.put("message", "Document validated and scanned. Please verify extracted fields before saving.");
            out.put("prescriptionId", kh.getKey().intValue());
            out.put("sourceType", sourceType);
            out.put("doctorName", doctorName);
            out.put("ocrConfidence", ocrConfidence);
            out.put("ocrRawText", ocrRawText);
            out.put("ocrNotice", ocrNotice);
            out.put("requiresUserVerification", true);
            out.put("extractedMedicines", extractedMedicines);
            out.put("medicineScanAnalysis", medicineScanAnalysis);
            return ResponseEntity.status(HttpStatus.CREATED).body(out);
        } catch (RuntimeException ex) {
            storageService.removeFileQuietly(stored.path());
            throw ex;
        }
    }

    @PostMapping("/{id}/rescan")
    public ResponseEntity<Map<String, Object>> rescanPrescription(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable Integer id,
            HttpServletRequest request) {
        AccessContext ctx = accessService.resolveAccess(principal.getUser(), request, null, "can_view_medications", true);
        if (id == null || id <= 0) throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid prescription ID.");

        List<Map<String, Object>> rows = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                "SELECT * FROM prescriptions WHERE id = ? AND patient_id = ? LIMIT 1",
                id, ctx.patientProfile().getId()));
        if (rows.isEmpty() || rows.get(0).get("stored_file_path") == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Stored prescription image not found.");
        }

        Map<String, Object> p = rows.get(0);
        Path fullPath = storageService.getUploadDir().resolve(Path.of(String.valueOf(p.get("stored_file_path"))).getFileName());
        if (!Files.exists(fullPath)) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Prescription file is missing on disk.");
        }

        String mime = p.get("mime_type") != null ? String.valueOf(p.get("mime_type")) : "image/png";
        Map<String, Object> scan = ocrService.validateAndParsePrescription(fullPath, mime);
        if (!Boolean.TRUE.equals(scan.get("isValid"))) {
            return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY)
                    .body(Map.of("error", scan.get("error"), "rejected", true));
        }

        String ocrRawText = (String) scan.get("ocrRawText");
        String doctorName = (String) scan.get("doctorName");
        jdbc.update(
                "UPDATE prescriptions SET ocr_raw_text = ?, doctor_name = COALESCE(?, doctor_name) WHERE id = ?",
                ocrRawText != null && !ocrRawText.isBlank() ? ocrRawText : null, doctorName, id);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("message", "Prescription re-scanned. Please verify extracted details.");
        out.put("prescriptionId", id);
        out.put("doctorName", doctorName);
        out.put("ocrConfidence", scan.get("ocrConfidence"));
        out.put("ocrRawText", ocrRawText);
        out.put("ocrNotice", scan.get("ocrNotice"));
        out.put("extractedMedicines", scan.get("extractedMedicines"));
        return ResponseEntity.ok(out);
    }

    @PostMapping("/{id}/confirm")
    @Transactional
    @SuppressWarnings("unchecked")
    public ResponseEntity<Map<String, Object>> confirmPrescriptionMedicines(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable Integer id,
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        Integer bodyPid = ValidationUtils.parsePositiveInt(body.get("patientId"));
        AccessContext ctx = accessService.resolveAccess(principal.getUser(), request, bodyPid, "can_view_medications", true);
        if (id == null || id <= 0) throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid prescription ID.");

        List<Map<String, Object>> presRows = jdbc.queryForList(
                "SELECT id FROM prescriptions WHERE id = ? AND patient_id = ? LIMIT 1",
                id, ctx.patientProfile().getId());
        if (presRows.isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Prescription record not found.");
        }

        List<Map<String, Object>> items = body.get("medicines") instanceof List<?> rawList
                ? rawList.stream().filter(Map.class::isInstance).map(m -> (Map<String, Object>) m).toList()
                : List.of();
        if (items.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Please include at least one verified medicine entry.");
        }

        List<Integer> createdSchedules = new ArrayList<>();
        for (Map<String, Object> item : items) {
            String medicineName = ValidationUtils.sanitizeString(firstNonNull(item, "medicineName", "medicine_name"), 150);
            String brand = ValidationUtils.sanitizeString(item.get("brand"), 150);
            String strength = ValidationUtils.sanitizeString(item.get("strength"), 80);
            String dosage = ValidationUtils.sanitizeString(item.get("dosage"), 100);
            String freqRaw = ValidationUtils.sanitizeString(item.get("frequency"), 100);
            String frequency = freqRaw != null ? freqRaw : "Once Daily";

            LocalTime mLt = DateTimeUtils.normalizeTime(strOrNull(firstNonNull(item, "morningTiming", "morning_timing")));
            LocalTime aLt = DateTimeUtils.normalizeTime(strOrNull(firstNonNull(item, "afternoonTiming", "afternoon_timing")));
            LocalTime nLt = DateTimeUtils.normalizeTime(strOrNull(firstNonNull(item, "nightTiming", "night_timing")));
            String mTime = DateTimeUtils.formatTimeHHMMSS(mLt);
            String aTime = DateTimeUtils.formatTimeHHMMSS(aLt);
            String nTime = DateTimeUtils.formatTimeHHMMSS(nLt);

            String foodRaw = strOrNull(firstNonNull(item, "foodInstruction", "food_instruction"));
            String foodInstruction = foodRaw != null && ValidationUtils.VALID_FOOD_INSTRUCTIONS.contains(foodRaw)
                    ? foodRaw : "After Food";

            Integer durationDays = ValidationUtils.parsePositiveInt(firstNonNull(item, "durationDays", "duration_days"));
            LocalDate startDate = DateTimeUtils.parseDateOrToday(strOrNull(firstNonNull(item, "startDate", "start_date")));
            LocalDate endDate = DateTimeUtils.parseDateOrNull(strOrNull(firstNonNull(item, "endDate", "end_date")));
            if (endDate == null && durationDays != null) {
                endDate = startDate.plusDays(durationDays);
            }

            String doctorInstructions = ValidationUtils.sanitizeString(
                    firstNonNull(item, "doctorInstructions", "doctor_instructions"), 1000);
            String imageUrl = ValidationUtils.sanitizeString(firstNonNull(item, "imageUrl", "image_url"), 500);

            if (medicineName == null || dosage == null || (mTime == null && aTime == null && nTime == null)) {
                throw new ApiException(HttpStatus.BAD_REQUEST,
                        "Each verified medicine requires medicine name, dosage, and at least one scheduled time.");
            }

            List<Map<String, Object>> medInfoRows = jdbc.queryForList(
                    "SELECT id FROM medicine_information WHERE LOWER(medicine_name) = LOWER(?) OR LOWER(generic_name) = LOWER(?) LIMIT 1",
                    medicineName, medicineName);
            Integer medInfoId = medInfoRows.isEmpty() ? null : ((Number) medInfoRows.get(0).get("id")).intValue();

            KeyHolder pmKey = new GeneratedKeyHolder();
            final Integer fMedInfoId = medInfoId;
            final String fStart = startDate.toString();
            final String fEnd = endDate != null ? endDate.toString() : null;
            jdbc.update(con -> {
                PreparedStatement ps = con.prepareStatement(
                        """
                        INSERT INTO prescription_medicines (
                          prescription_id, patient_id, medicine_info_id, medicine_name, brand, strength, dosage, frequency,
                          morning_timing, afternoon_timing, night_timing, food_instruction, duration_days,
                          start_date, end_date, doctor_instructions, image_url, user_verified
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
                        """,
                        Statement.RETURN_GENERATED_KEYS);
                ps.setInt(1, id);
                ps.setInt(2, ctx.patientProfile().getId());
                if (fMedInfoId != null) ps.setInt(3, fMedInfoId); else ps.setNull(3, java.sql.Types.INTEGER);
                ps.setString(4, medicineName);
                ps.setString(5, brand);
                ps.setString(6, strength);
                ps.setString(7, dosage);
                ps.setString(8, frequency);
                ps.setString(9, mTime);
                ps.setString(10, aTime);
                ps.setString(11, nTime);
                ps.setString(12, foodInstruction);
                if (durationDays != null) ps.setInt(13, durationDays); else ps.setNull(13, java.sql.Types.INTEGER);
                ps.setString(14, fStart);
                ps.setString(15, fEnd);
                ps.setString(16, doctorInstructions);
                ps.setString(17, imageUrl);
                return ps;
            }, pmKey);

            int pmId = pmKey.getKey().intValue();
            KeyHolder schedKey = new GeneratedKeyHolder();
            jdbc.update(con -> {
                PreparedStatement ps = con.prepareStatement(
                        """
                        INSERT INTO medication_schedules (
                          patient_id, prescription_medicine_id, medicine_info_id, medicine_name, brand, strength, dosage, frequency,
                          morning_timing, afternoon_timing, night_timing, food_instruction, duration_days,
                          start_date, end_date, doctor_instructions, image_url, is_active
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
                        """,
                        Statement.RETURN_GENERATED_KEYS);
                ps.setInt(1, ctx.patientProfile().getId());
                ps.setInt(2, pmId);
                if (fMedInfoId != null) ps.setInt(3, fMedInfoId); else ps.setNull(3, java.sql.Types.INTEGER);
                ps.setString(4, medicineName);
                ps.setString(5, brand);
                ps.setString(6, strength);
                ps.setString(7, dosage);
                ps.setString(8, frequency);
                ps.setString(9, mTime);
                ps.setString(10, aTime);
                ps.setString(11, nTime);
                ps.setString(12, foodInstruction);
                if (durationDays != null) ps.setInt(13, durationDays); else ps.setNull(13, java.sql.Types.INTEGER);
                ps.setString(14, fStart);
                ps.setString(15, fEnd);
                ps.setString(16, doctorInstructions);
                ps.setString(17, imageUrl);
                return ps;
            }, schedKey);

            createdSchedules.add(schedKey.getKey().intValue());
        }

        jdbc.update(
                "UPDATE prescriptions SET verification_status = 'verified', doctor_name = COALESCE(?, doctor_name) WHERE id = ?",
                ValidationUtils.sanitizeString(body.get("doctorName"), 150), id);

        for (Integer schedId : createdSchedules) {
            scheduleRepository.findById(schedId).ifPresent(scheduleService::rebuildFutureRemindersForSchedule);
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("message", "Verified prescription medicines saved to medication schedule.");
        out.put("scheduleIds", createdSchedules);
        return ResponseEntity.status(HttpStatus.CREATED).body(out);
    }

    @GetMapping
    public ResponseEntity<Map<String, Object>> listPrescriptions(
            @AuthenticationPrincipal UserPrincipal principal,
            HttpServletRequest request) {
        AccessContext ctx = accessService.resolveAccess(principal.getUser(), request, null, "can_view_medications", false);
        List<Map<String, Object>> rows = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                """
                SELECT id, source_type, file_name, mime_type, ocr_raw_text, doctor_name, prescription_date,
                       verification_status, notes, created_at
                FROM prescriptions
                WHERE patient_id = ?
                ORDER BY created_at DESC
                """,
                ctx.patientProfile().getId()));
        return ResponseEntity.ok(Map.of("prescriptions", rows));
    }

    @GetMapping("/{id}")
    public ResponseEntity<Map<String, Object>> getPrescriptionById(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable Integer id,
            HttpServletRequest request) {
        AccessContext ctx = accessService.resolveAccess(principal.getUser(), request, null, "can_view_medications", false);
        if (id == null || id <= 0) throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid prescription ID.");

        List<Map<String, Object>> rows = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                "SELECT * FROM prescriptions WHERE id = ? AND patient_id = ? LIMIT 1",
                id, ctx.patientProfile().getId()));
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Prescription not found.");

        List<Map<String, Object>> medicines = JdbcRowHelper.normalizeRows(jdbc.queryForList(
                "SELECT * FROM prescription_medicines WHERE prescription_id = ? ORDER BY id ASC", id));

        Map<String, Object> p = rows.get(0);
        Map<String, Object> dto = new LinkedHashMap<>();
        dto.put("id", p.get("id"));
        dto.put("sourceType", p.get("source_type"));
        dto.put("fileName", p.get("file_name"));
        dto.put("mimeType", p.get("mime_type"));
        dto.put("hasFile", p.get("stored_file_path") != null && !String.valueOf(p.get("stored_file_path")).isBlank());
        dto.put("ocrRawText", p.get("ocr_raw_text"));
        dto.put("doctorName", p.get("doctor_name"));
        dto.put("prescriptionDate", p.get("prescription_date"));
        dto.put("verificationStatus", p.get("verification_status"));
        dto.put("notes", p.get("notes"));
        dto.put("createdAt", p.get("created_at"));

        return ResponseEntity.ok(Map.of("prescription", dto, "medicines", medicines));
    }

    @GetMapping("/{id}/file")
    public ResponseEntity<Resource> getPrescriptionFile(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable Integer id,
            HttpServletRequest request) {
        AccessContext ctx = accessService.resolveAccess(principal.getUser(), request, null, "can_view_medications", false);
        if (id == null || id <= 0) throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid prescription ID.");

        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT stored_file_path, mime_type, file_name FROM prescriptions WHERE id = ? AND patient_id = ? LIMIT 1",
                id, ctx.patientProfile().getId());
        if (rows.isEmpty() || rows.get(0).get("stored_file_path") == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Prescription document file not found.");
        }

        String storedRel = String.valueOf(rows.get(0).get("stored_file_path"));
        String safeName = Path.of(storedRel).getFileName().toString();
        Path fullPath = storedRel.startsWith("medicines/")
                ? storageService.getMedicineUploadDir().resolve(safeName)
                : storageService.getUploadDir().resolve(safeName);

        if (!Files.exists(fullPath)) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Stored file missing on disk.");
        }

        String mime = rows.get(0).get("mime_type") != null
                ? String.valueOf(rows.get(0).get("mime_type")) : MediaType.APPLICATION_OCTET_STREAM_VALUE;

        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"" + safeName + "\"")
                .contentType(MediaType.parseMediaType(mime))
                .body(new FileSystemResource(fullPath));
    }

    private Object firstNonNull(Map<String, Object> map, String k1, String k2) {
        return map.get(k1) != null ? map.get(k1) : map.get(k2);
    }

    private String strOrNull(Object val) {
        return val != null ? String.valueOf(val) : null;
    }
}
