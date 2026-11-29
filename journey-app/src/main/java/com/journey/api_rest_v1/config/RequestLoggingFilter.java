package com.journey.api_rest_v1.config;

import java.io.IOException;
import java.util.UUID;
import java.util.regex.Pattern;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Gives every request an id and logs one line when it finishes (method, path, status, time, user).
 *
 * <p>The id is in every log line written while the request runs ({@code [req=...]}, see logging.pattern.level),
 * in the {@code X-Request-Id} response header, and in 500 responses, so a user's bug report can be matched to the
 * logs. An incoming {@code X-Request-Id} (from a proxy) is kept when it looks safe. Query strings are never logged:
 * they can carry tokens (the chat stream) or search text.</p>
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class RequestLoggingFilter extends OncePerRequestFilter {

    public static final String HEADER = "X-Request-Id";
    public static final String MDC_REQUEST = "requestId";
    public static final String MDC_USER = "userId";
    /** Set by {@link UserLoggingFilter} once the user is known, so the finish line can name them. */
    static final String USER_ATTRIBUTE = RequestLoggingFilter.class.getName() + ".user";

    private static final Logger log = LoggerFactory.getLogger("journey.requests");
    private static final Pattern SAFE_ID = Pattern.compile("[A-Za-z0-9-]{8,64}");
    /** Requests slower than this are logged as warnings. */
    private static final long SLOW_MS = 3000;

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String incoming = request.getHeader(HEADER);
        String id = incoming != null && SAFE_ID.matcher(incoming).matches()
                ? incoming : UUID.randomUUID().toString().substring(0, 13);
        MDC.put(MDC_REQUEST, id);
        response.setHeader(HEADER, id);
        long start = System.nanoTime();
        try {
            chain.doFilter(request, response);
        } finally {
            long ms = (System.nanoTime() - start) / 1_000_000;
            Object user = request.getAttribute(USER_ATTRIBUTE);
            if (user != null) MDC.put(MDC_USER, user.toString());
            String path = request.getRequestURI();
            int status = response.getStatus();
            if (status >= 500) {
                log.error("{} {} -> {} in {}ms", request.getMethod(), path, status, ms);
            } else if (ms > SLOW_MS) {
                log.warn("{} {} -> {} in {}ms (slow)", request.getMethod(), path, status, ms);
            } else if (path.startsWith("/actuator/")) {
                log.debug("{} {} -> {} in {}ms", request.getMethod(), path, status, ms);
            } else {
                log.info("{} {} -> {} in {}ms", request.getMethod(), path, status, ms);
            }
            MDC.remove(MDC_USER);
            MDC.remove(MDC_REQUEST);
        }
    }

    /** The current request's id, for error responses. */
    public static String currentId() {
        return MDC.get(MDC_REQUEST);
    }
}
