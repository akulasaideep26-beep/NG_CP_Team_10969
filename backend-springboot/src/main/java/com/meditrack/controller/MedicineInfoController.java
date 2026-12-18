package com.meditrack.controller;

import com.meditrack.config.GlobalExceptionHandler.ApiException;
import com.meditrack.security.UserPrincipal;
import com.meditrack.service.MedicineInfoService;
import com.meditrack.service.PatientAccessService;
import com.meditrack.service.PatientAccessService.AccessContext;
import com.meditrack.util.ValidationUtils;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/medicine-information")
public class MedicineInfoController {

    private final PatientAccessService accessService;
    private final MedicineInfoService medicineInfoService;

    public MedicineInfoController(PatientAccessService accessService, MedicineInfoService medicineInfoService) {
        this.accessService = accessService;
        this.medicineInfoService = medicineInfoService;
    }

    @GetMapping
    public ResponseEntity<Map<String, Object>> getAll(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(required = false) String q,
            HttpServletRequest request) {
        AccessContext ctx = accessService.resolveAccess(principal.getUser(), request, null, "can_view_medications", false);
        String search = ValidationUtils.sanitizeString(q, 120);
        return ResponseEntity.ok(medicineInfoService.listMedicineInformation(ctx.patientProfile().getId(), search != null ? search : ""));
    }

    @GetMapping("/{id}")
    public ResponseEntity<Map<String, Object>> getOne(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable String id,
            HttpServletRequest request) {
        AccessContext ctx = accessService.resolveAccess(principal.getUser(), request, null, "can_view_medications", false);
        String identifier = ValidationUtils.sanitizeString(id, 150);
        if (identifier == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Medicine identifier is required.");
        }
        return ResponseEntity.ok(medicineInfoService.getMedicineInformationByIdOrName(identifier, ctx.patientProfile().getId()));
    }
}
