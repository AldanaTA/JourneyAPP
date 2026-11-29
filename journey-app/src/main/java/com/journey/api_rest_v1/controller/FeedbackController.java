package com.journey.api_rest_v1.controller;

import java.util.UUID;

import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.journey.api_rest_v1.dto.feedback.FeedbackDto;
import com.journey.api_rest_v1.dto.feedback.FeedbackPageDto;
import com.journey.api_rest_v1.dto.feedback.SendFeedbackRequest;
import com.journey.api_rest_v1.dto.feedback.UpdateFeedbackRequest;
import com.journey.api_rest_v1.service.CurrentUser;
import com.journey.api_rest_v1.service.impl.FeedbackService;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;

/**
 * Bug reports and feedback: any signed-in user sends them ({@code POST /api/v1/feedback}); admins read and handle
 * them under {@code /api/v1/admin/feedback} (admins only, see SecurityConfig).
 */
@RestController
public class FeedbackController {

    private final FeedbackService service;
    private final CurrentUser currentUser;

    public FeedbackController(FeedbackService service, CurrentUser currentUser) {
        this.service = service;
        this.currentUser = currentUser;
    }

    @PostMapping("/api/v1/feedback")
    public ResponseEntity<Void> send(@Valid @RequestBody SendFeedbackRequest request, HttpServletRequest http) {
        service.send(currentUser.requireId(), request, http.getHeader(HttpHeaders.USER_AGENT));
        return ResponseEntity.accepted().build();
    }

    @GetMapping("/api/v1/admin/feedback")
    public ResponseEntity<FeedbackPageDto> list(@RequestParam(defaultValue = "all") String status,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "25") int size) {
        return ResponseEntity.ok(service.list(status, page, size));
    }

    @PatchMapping("/api/v1/admin/feedback/{id}")
    public ResponseEntity<FeedbackDto> update(@PathVariable UUID id, @Valid @RequestBody UpdateFeedbackRequest request) {
        return ResponseEntity.ok(service.update(currentUser.requireId(), id, request));
    }
}
