package com.journey.api_rest_v1.config;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.WeakHashMap;
import java.util.regex.Pattern;

import org.aspectj.lang.ProceedingJoinPoint;
import org.aspectj.lang.annotation.Around;
import org.aspectj.lang.annotation.Aspect;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.server.ResponseStatusException;

/**
 * Logging for every service (everything in the {@code service} packages), under each service's own logger name:
 *
 * <ul>
 *   <li>Changes (methods named create..., update..., delete..., block..., ...) at INFO when they succeed, with the
 *       ids they were called with, so "who changed what" can be found later.</li>
 *   <li>Refusals (a 4xx ResponseStatusException) at DEBUG; server-side failures (5xx) and unexpected exceptions at
 *       ERROR. Inside a web request the stack trace is logged once, by the error handler (with the request id);
 *       outside one (background mail, scheduled jobs) it is logged here.</li>
 *   <li>Calls slower than a second at WARN.</li>
 * </ul>
 *
 * <p>Only ids (UUIDs) are ever written from the arguments: request bodies can hold passwords, emails, or tokens.</p>
 */
@Aspect
@Component
public class ServiceLoggingAspect {

    private static final long SLOW_MS = 1000;
    private static final Pattern CHANGE = Pattern.compile(
            "^(create|update|delete|add|remove|set|save|replace|import|export|join|transfer|reset|block|unblock|send"
            + "|finalize|edit|roll|combat|register|change|request|reorder|mark|logout)[A-Z]?.*");
    private static final Pattern UUID_TEXT = Pattern.compile(
            "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");
    /** Exceptions already logged, so a failure passing through several services is reported once. */
    private static final Set<Throwable> LOGGED = Collections.synchronizedSet(Collections.newSetFromMap(new WeakHashMap<>()));

    @Around("within(com.journey.api_rest_v1.service..*) && execution(public * *(..))")
    public Object log(ProceedingJoinPoint call) throws Throwable {
        Class<?> type = call.getSignature().getDeclaringType();
        Logger log = LoggerFactory.getLogger(type);
        String method = call.getSignature().getName();
        long start = System.nanoTime();
        try {
            Object result = call.proceed();
            long ms = (System.nanoTime() - start) / 1_000_000;
            if (ms > SLOW_MS) {
                log.warn("{} took {}ms {}", method, ms, ids(call.getArgs()));
            } else if (CHANGE.matcher(method).matches()) {
                log.info("{} ok in {}ms {}", method, ms, ids(call.getArgs()));
            } else if (log.isDebugEnabled()) {
                log.debug("{} ok in {}ms", method, ms);
            }
            return result;
        } catch (ResponseStatusException ex) {
            if (ex.getStatusCode().is5xxServerError() && LOGGED.add(ex)) {
                log.error("{} failed: {} {}", method, ex.getReason(), ids(call.getArgs()), ex);
            } else if (log.isDebugEnabled()) {
                log.debug("{} refused ({}): {}", method, ex.getStatusCode().value(), ex.getReason());
            }
            throw ex;
        } catch (Throwable ex) {
            if (LOGGED.add(ex)) {
                if (RequestContextHolder.getRequestAttributes() != null) {
                    // The error handler logs the stack trace with the request id.
                    log.error("{} failed {}: {}", method, ids(call.getArgs()), ex.toString());
                } else {
                    log.error("{} failed {}", method, ids(call.getArgs()), ex);
                }
            }
            throw ex;
        }
    }

    /** The UUIDs among the arguments, as a list; nothing else is ever written (bodies, collections, text). */
    private static String ids(Object[] args) {
        List<String> ids = new ArrayList<>();
        for (Object arg : args) {
            if (arg instanceof UUID uuid) {
                ids.add(uuid.toString());
            } else if (arg instanceof String text && UUID_TEXT.matcher(text).matches()) {
                ids.add(text);
            }
        }
        return ids.isEmpty() ? "" : ids.toString();
    }
}
