package com.journey.api_rest_v1.config;

import java.util.Map;
import java.util.stream.Collectors;

import java.sql.SQLException;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

import jakarta.servlet.http.HttpServletRequest;

/**
 * Problem-detail error responses (RFC 9457) for the whole API. Same as Spring's default, except that invalid
 * request bodies say what is wrong: {@code detail} lists the failed rules ("Email is required; Password must be
 * at least 8 characters") and {@code errors} maps each field to its message, so forms can show them. Deleting
 * something that is still in use (a trait a character has) answers 409 with an explanation instead of a bare 500.
 * Anything unexpected is logged with its stack trace and the request id, and the 500 response carries the same id
 * ({@code requestId}) so a bug report can be matched to the log.
 */
@RestControllerAdvice
public class ValidationErrorHandler extends ResponseEntityExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(ValidationErrorHandler.class);

    @Override
    protected ResponseEntity<Object> handleMethodArgumentNotValid(MethodArgumentNotValidException ex,
            HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        Map<String, String> errors = ex.getBindingResult().getFieldErrors().stream()
                .collect(Collectors.toMap(FieldError::getField, ValidationErrorHandler::message,
                        (first, second) -> first, java.util.LinkedHashMap::new));
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST,
                errors.isEmpty() ? "Invalid request" : String.join("; ", errors.values()));
        problem.setProperty("errors", errors);
        return handleExceptionInternal(ex, problem, headers, HttpStatus.BAD_REQUEST, request);
    }

    /** Postgres: a row other rows still reference (ON DELETE RESTRICT). */
    private static final String FOREIGN_KEY_VIOLATION = "23503";

    /**
     * A DELETE refused because other data still points at the row (e.g. characters that have the trait): 409 with a
     * message saying so. Anything else is not handled here and stays a 500.
     */
    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<ProblemDetail> handleStillInUse(DataIntegrityViolationException ex, HttpServletRequest request) {
        if (!"DELETE".equalsIgnoreCase(request.getMethod()) || !FOREIGN_KEY_VIOLATION.equals(sqlState(ex))) {
            return handleUnexpected(ex, request);
        }
        return ResponseEntity.status(HttpStatus.CONFLICT).body(ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT,
                "This is still in use (for example by a character), so it cannot be deleted. Remove it there first."));
    }

    /** Anything not handled elsewhere: logged with its stack trace; the client gets a reference to quote. */
    @ExceptionHandler(Exception.class)
    public ResponseEntity<ProblemDetail> handleUnexpected(Exception ex, HttpServletRequest request) {
        String requestId = RequestLoggingFilter.currentId();
        log.error("Unexpected error on {} {}", request.getMethod(), request.getRequestURI(), ex);
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.INTERNAL_SERVER_ERROR,
                "Something went wrong on our side. If it keeps happening, report it with reference " + requestId + ".");
        problem.setProperty("requestId", requestId);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(problem);
    }

    private static String sqlState(Throwable error) {
        for (Throwable t = error; t != null; t = t.getCause()) {
            if (t instanceof SQLException sql && sql.getSQLState() != null) return sql.getSQLState();
        }
        return null;
    }

    /** Custom messages ("Email is required") as written; default ones get the field name ("email must be ..."). */
    private static String message(FieldError error) {
        String message = error.getDefaultMessage() == null ? "is invalid" : error.getDefaultMessage();
        boolean custom = !message.isEmpty() && Character.isUpperCase(message.charAt(0));
        return custom ? message : error.getField().replace('_', ' ') + " " + message;
    }
}
