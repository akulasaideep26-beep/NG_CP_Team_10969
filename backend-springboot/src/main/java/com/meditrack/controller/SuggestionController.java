package com.meditrack.controller;

import com.meditrack.security.UserPrincipal;
import com.meditrack.service.PatientAccessService;
import com.meditrack.service.PatientAccessService.AccessContext;
import com.meditrack.service.SuggestionService;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/suggestions")
public class SuggestionController {

    private final PatientAccessService accessService;
    private final SuggestionService suggestionService;

    public SuggestionController(PatientAccessService accessService, SuggestionService suggestionService) {
        this.accessService = accessService;
        this.suggestionService = suggestionService;
    }

    @GetMapping("/food")
    public ResponseEntity<Map<String, Object>> fetchFoodSuggestions(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(defaultValue = "active") String profile,
            HttpServletRequest request) {
        AccessContext ctx = accessService.resolveAccess(principal.getUser(), request, null, null, false);
        return ResponseEntity.ok(suggestionService.getFoodSuggestions(ctx.patientProfile(), profile));
    }

    @GetMapping("/exercise")
    public ResponseEntity<Map<String, Object>> fetchExerciseSuggestions(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(defaultValue = "active") String profile,
            HttpServletRequest request) {
        AccessContext ctx = accessService.resolveAccess(principal.getUser(), request, null, null, false);
        return ResponseEntity.ok(suggestionService.getExerciseSuggestions(ctx.patientProfile(), profile));
    }
}
