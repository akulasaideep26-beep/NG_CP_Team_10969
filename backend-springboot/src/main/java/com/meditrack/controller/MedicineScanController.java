package com.meditrack.controller;

import com.meditrack.security.UserPrincipal;
import com.meditrack.service.OcrService;
import com.meditrack.service.PatientAccessService;
import com.meditrack.service.PatientAccessService.AccessContext;
import com.meditrack.service.UploadStorageService;
import com.meditrack.service.UploadStorageService.StoredFile;
import com.meditrack.util.ValidationUtils;
import jakarta.servlet.http.HttpServletRequest;
import java.sql.PreparedStatement;
import java.sql.Statement;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/medicines")
public class MedicineScanController {

    private final PatientAccessService accessService;
    private final UploadStorageService storageService;
    private final OcrService ocrService;
    private final JdbcTemplate jdbc;

    public MedicineScanController(
            PatientAccessService accessService,
            UploadStorageService storageService,
            OcrService ocrService,
            JdbcTemplate jdbc) {
        this.accessService = accessService;
        this.storageService = storageService;
        this.ocrService = ocrService;
        this.jdbc = jdbc;
    }

    @PostMapping("/scan-package")
    public ResponseEntity<Map<String, Object>> scanMedicinePackage(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(value = "image", required = false) MultipartFile image,
            @RequestParam(value = "document", required = false) MultipartFile document,
            HttpServletRequest request) {
        AccessContext ctx = accessService.resolveAccess(principal.getUser(), request, null, "can_view_medications", true);
        MultipartFile file = image != null ? image : document;
        StoredFile stored = storageService.storeMedicineImage(file);

        try {
            Map<String, Object> analysis = ocrService.validateAndAnalyzeMedicinePackaging(stored.path(), stored.mimeType());
            if (!Boolean.TRUE.equals(analysis.get("isValid"))) {
                storageService.removeFileQuietly(stored.path());
                return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY)
                        .body(Map.of("error", analysis.get("error"), "rejected", true));
            }

            String imageUrl = "/uploads/medicines/" + stored.filename();
            String ocrRawText = (String) analysis.get("ocrRawText");

            KeyHolder kh = new GeneratedKeyHolder();
            jdbc.update(con -> {
                PreparedStatement ps = con.prepareStatement(
                        """
                        INSERT INTO prescriptions (
                          patient_id, uploaded_by_user_id, source_type, file_name, stored_file_path,
                          mime_type, file_size_bytes, ocr_raw_text, verification_status
                        ) VALUES (?, ?, 'medicine_scan', ?, ?, ?, ?, ?, 'pending_verification')
                        """,
                        Statement.RETURN_GENERATED_KEYS);
                ps.setInt(1, ctx.patientProfile().getId());
                ps.setInt(2, principal.getUser().getId());
                ps.setString(3, ValidationUtils.sanitizeString(stored.originalName(), 255));
                ps.setString(4, "medicines/" + stored.filename());
                ps.setString(5, stored.mimeType());
                ps.setLong(6, stored.size());
                ps.setString(7, ocrRawText != null && !ocrRawText.isBlank() ? ocrRawText : null);
                return ps;
            }, kh);

            if (analysis.get("medicineInfoId") instanceof Number infoIdNum) {
                jdbc.update(
                        "UPDATE medicine_information SET image_url = COALESCE(image_url, ?) WHERE id = ?",
                        imageUrl, infoIdNum.intValue());
            }

            Map<String, Object> out = new LinkedHashMap<>();
            out.put("message", "Medicine packaging scanned. Please verify extracted details before saving.");
            out.put("prescriptionId", kh.getKey().intValue());
            out.put("imageUrl", imageUrl);
            out.put("ocrConfidence", analysis.get("ocrConfidence"));
            out.put("ocrRawText", ocrRawText);
            out.put("medicineInfoId", analysis.get("medicineInfoId"));
            out.put("extracted", analysis.get("extracted"));
            out.put("possibleMatches", analysis.getOrDefault("possibleMatches", java.util.List.of()));
            out.put("safetyNotice", analysis.get("safetyNotice"));
            return ResponseEntity.status(HttpStatus.CREATED).body(out);
        } catch (RuntimeException ex) {
            storageService.removeFileQuietly(stored.path());
            throw ex;
        }
    }
}
