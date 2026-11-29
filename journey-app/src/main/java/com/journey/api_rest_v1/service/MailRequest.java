package com.journey.api_rest_v1.service;

/**
 * An email to send once the current transaction commits (see AccountMailer), so it only goes out when the change it
 * describes was saved. Built by {@code MailTemplates}.
 *
 * @param to      The recipient.
 * @param subject The subject line.
 * @param body    Plain text; may hold one-time links, so it is never logged.
 * @param purpose A short label for the logs ("welcome", "email-change", ...).
 */
public record MailRequest(String to, String subject, String body, String purpose) {

    /** Keeps the body (links with tokens) and the address out of logs. */
    @Override
    public String toString() {
        return "MailRequest[" + purpose + "]";
    }
}
