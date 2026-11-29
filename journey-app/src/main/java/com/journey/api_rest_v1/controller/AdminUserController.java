package com.journey.api_rest_v1.controller;

import java.util.UUID;

import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.journey.api_rest_v1.dto.admin.AdminUserDto;
import com.journey.api_rest_v1.dto.admin.AdminUserPageDto;
import com.journey.api_rest_v1.service.AuthService.ClientInfo;
import com.journey.api_rest_v1.service.CurrentUser;
import com.journey.api_rest_v1.service.impl.AdminUserService;

import jakarta.servlet.http.HttpServletRequest;

/** User management under {@code /api/v1/admin/users}; admins only (see SecurityConfig). */
@RestController
@RequestMapping("/api/v1/admin/users")
public class AdminUserController {

    private final AdminUserService service;
    private final CurrentUser currentUser;

    public AdminUserController(AdminUserService service, CurrentUser currentUser) {
        this.service = service;
        this.currentUser = currentUser;
    }

    /** Users matching {@code q} (display name, username, or email), newest first, one page at a time. */
    @GetMapping
    public ResponseEntity<AdminUserPageDto> list(
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "ALL") AdminUserService.Status status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "25") int size) {
        return ResponseEntity.ok(service.list(q, status, page, size));
    }

    /**
     * Blocks the user with a reason (emailed to them): they are signed out everywhere and cannot sign in until
     * unblocked.
     */
    @PostMapping("/{userId}/block")
    public ResponseEntity<AdminUserDto> block(@PathVariable UUID userId, @RequestBody(required = false) BlockRequest request) {
        return ResponseEntity.ok(service.block(currentUser.requireId(), userId, request == null ? null : request.reason()));
    }

    /** Body of POST /{userId}/block: why (emailed to the user). */
    public record BlockRequest(String reason) {
    }

    /** Lets a blocked user sign in again. */
    @PostMapping("/{userId}/unblock")
    public ResponseEntity<AdminUserDto> unblock(@PathVariable UUID userId) {
        return ResponseEntity.ok(service.unblock(currentUser.requireId(), userId));
    }

    /** Whether the user is an admin (body {@code {"admin": true}}); head admin only. */
    @PutMapping("/{userId}/admin")
    public ResponseEntity<AdminUserDto> setAdmin(@PathVariable UUID userId, @RequestBody SetAdminRequest request) {
        return ResponseEntity.ok(service.setAdmin(currentUser.requireId(), userId, request.admin()));
    }

    /** Body of PUT /{userId}/admin. */
    public record SetAdminRequest(boolean admin) {
    }

    /** Emails the user a link to choose a new password (the same email as "Forgot password"). */
    @PostMapping("/{userId}/password-reset")
    public ResponseEntity<Void> sendPasswordReset(@PathVariable UUID userId, HttpServletRequest http) {
        service.sendPasswordReset(userId, new ClientInfo(http.getHeader(HttpHeaders.USER_AGENT), http.getRemoteAddr()));
        return ResponseEntity.accepted().build();
    }
}
