package com.journey.api_rest_v1.config;

import java.io.IOException;

import org.slf4j.MDC;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Adds the signed-in user's id to the log lines of the request ({@code [user=...]}). Runs inside the security
 * filter chain, right after the access token is checked (see SecurityConfig). Only the id is logged, never names or
 * emails.
 */
public class UserLoggingFilter extends OncePerRequestFilter {

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        boolean signedIn = auth != null && auth.isAuthenticated() && !"anonymousUser".equals(auth.getPrincipal());
        if (signedIn) {
            MDC.put(RequestLoggingFilter.MDC_USER, auth.getName());
            request.setAttribute(RequestLoggingFilter.USER_ATTRIBUTE, auth.getName());
        }
        try {
            chain.doFilter(request, response);
        } finally {
            MDC.remove(RequestLoggingFilter.MDC_USER);
        }
    }
}
