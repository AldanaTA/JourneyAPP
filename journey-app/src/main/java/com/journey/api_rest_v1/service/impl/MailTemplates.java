package com.journey.api_rest_v1.service.impl;

import org.springframework.stereotype.Component;
import org.springframework.web.util.UriComponentsBuilder;

import com.journey.api_rest_v1.config.MailProperties;
import com.journey.api_rest_v1.service.MailRequest;

/** The text of the account emails. Plain text, short, and every link points at the app (APP_BASE_URL). */
@Component
public class MailTemplates {

    private final MailProperties properties;

    public MailTemplates(MailProperties properties) {
        this.properties = properties;
    }

    public MailRequest welcome(String to, String name, String username) {
        return new MailRequest(to, "Welcome to Journey", """
                Hi %s,

                Welcome to Journey! Your account is ready; you sign in with the username %s.

                Here is what you can do:
                - Read the Core rules and the Calthora setting in the Library.
                - Look up traits, powers, items, races, jobs, and creatures in the Compendium.
                - Create characters, with a guided mode that walks you through each step.
                - Join a campaign with the code or link from your storyteller, or start your own.

                Start here: %s

                Happy adventuring,
                Journey
                """.formatted(name, username, link("/library")) + help(), "welcome");
    }

    public MailRequest confirmNewEmail(String to, String name, String rawToken, long minutesValid) {
        String link = UriComponentsBuilder.fromUriString(properties.appBaseUrl()).path("/confirm-email")
                .queryParam("token", rawToken).build().toUriString();
        return new MailRequest(to, "Confirm your new Journey email", """
                Hi %s,

                You asked to use this address for your Journey account. Confirm it here:

                %s

                The link works once and expires in %d minutes. Until you confirm, your old address stays in use.
                If you did not ask for this, ignore this email.
                """.formatted(name, link, minutesValid), "email-change-confirm");
    }

    public MailRequest emailChangeRequested(String to, String name, String newEmail) {
        return new MailRequest(to, "Your Journey email is being changed", """
                Hi %s,

                Someone signed in to your Journey account asked to change its email to %s.
                It changes only when the link sent to that address is opened.

                If this was not you, change your password now (Account settings), which also signs out every device.
                """.formatted(name, mask(newEmail)) + help(), "email-change-notice");
    }

    public MailRequest emailChanged(String to, String name, String newEmail) {
        return new MailRequest(to, "Your Journey email was changed", """
                Hi %s,

                The email of your Journey account was changed to %s. Password reset links now go there.

                If this was not you, reset your password straight away and contact us.
                """.formatted(name, mask(newEmail)) + help(), "email-changed");
    }

    public MailRequest blocked(String to, String name, String reason) {
        return new MailRequest(to, "Your Journey account was blocked", """
                Hi %s,

                An admin blocked your Journey account, so you cannot sign in for now.

                Reason: %s

                Your characters and campaigns are kept.
                """.formatted(name, reason) + (support().isEmpty()
                        ? "If you think this is a mistake, reply to the admin who contacted you.\n"
                        : "If you think this is a mistake, write to " + support() + ".\n"), "blocked");
    }

    public MailRequest unblocked(String to, String name) {
        return new MailRequest(to, "Your Journey account was unblocked", """
                Hi %s,

                Your Journey account is unblocked; you can sign in again: %s
                """.formatted(name, link("/login")), "unblocked");
    }

    public MailRequest feedbackReceived(String to, String kind, String from, String page, String message) {
        String excerpt = message.length() > 1500 ? message.substring(0, 1500) + "…" : message;
        return new MailRequest(to, "Journey " + kind + " from " + from, """
                New %s from %s%s:

                %s

                Read it and mark it handled in the Admin page: %s
                """.formatted(kind, from, page == null || page.isBlank() ? "" : " (on " + page + ")", excerpt,
                link("/admin?tab=feedback")), "feedback-alert");
    }

    private String link(String path) {
        return UriComponentsBuilder.fromUriString(properties.appBaseUrl()).path(path).build().toUriString();
    }

    private String support() {
        return properties.support() == null ? "" : properties.support().trim();
    }

    private String help() {
        return support().isEmpty() ? "" : "\nQuestions? Write to " + support() + ".\n";
    }

    /** "nora@example.com" -> "n•••@example.com", so a notice does not hand the new address to whoever reads it. */
    static String mask(String email) {
        int at = email.indexOf('@');
        if (at <= 0) return "•••";
        return email.charAt(0) + "•••" + email.substring(at);
    }
}
