package com.meditrack.controller;

import com.meditrack.security.UserPrincipal;
import com.meditrack.service.AuthService;
import com.meditrack.service.AuthService.AuthResult;
import jakarta.servlet.http.HttpServletResponse;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;
    private final String cookieName;

    public AuthController(AuthService authService, @Value("${app.cookie-name:meditrack_token}") String cookieName) {
        this.authService = authService;
        this.cookieName = cookieName;
    }

    private void setAuthCookie(HttpServletResponse response, String token) {
        ResponseCookie cookie = ResponseCookie.from(cookieName, token)
                .httpOnly(true)
                .sameSite("Lax")
                .path("/")
                .maxAge(7L * 24 * 60 * 60)
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    }

    @PostMapping("/register")
    public ResponseEntity<Map<String, Object>> register(
            @RequestBody Map<String, Object> body,
            HttpServletResponse response) {
        AuthResult res = authService.register(body);
        setAuthCookie(response, res.token());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("message", res.message());
        out.put("token", res.token());
        out.put("user", res.user());
        return ResponseEntity.status(HttpStatus.CREATED).body(out);
    }

    @PostMapping("/login")
    public ResponseEntity<Map<String, Object>> login(
            @RequestBody Map<String, Object> body,
            HttpServletResponse response) {
        AuthResult res = authService.login(body);
        setAuthCookie(response, res.token());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("message", res.message());
        out.put("token", res.token());
        out.put("user", res.user());
        return ResponseEntity.ok(out);
    }

    @PostMapping("/logout")
    public ResponseEntity<Map<String, Object>> logout(HttpServletResponse response) {
        ResponseCookie cookie = ResponseCookie.from(cookieName, "")
                .httpOnly(true)
                .sameSite("Lax")
                .path("/")
                .maxAge(0)
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
        return ResponseEntity.ok(Map.of("message", "Logged out securely."));
    }

    @GetMapping("/me")
    public ResponseEntity<Map<String, Object>> me(@AuthenticationPrincipal UserPrincipal principal) {
        return ResponseEntity.ok(Map.of("user", authService.getUserWithPreferences(principal.getUser().getId())));
    }

    @PostMapping("/forgot-password")
    public ResponseEntity<Map<String, Object>> forgotPassword(@RequestBody Map<String, Object> body) {
        return ResponseEntity.ok(authService.forgotPassword(body));
    }

    @PostMapping("/reset-password")
    public ResponseEntity<Map<String, Object>> resetPassword(@RequestBody Map<String, Object> body) {
        return ResponseEntity.ok(authService.resetPassword(body));
    }

    @PostMapping("/change-password")
    public ResponseEntity<Map<String, Object>> changePassword(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestBody Map<String, Object> body) {
        return ResponseEntity.ok(authService.changePassword(principal.getUser().getId(), body));
    }
}
