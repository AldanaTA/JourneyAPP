package com.journey.api_rest_v1.service.impl;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.MailException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;

import com.journey.api_rest_v1.config.MailProperties;
import com.journey.api_rest_v1.service.MailRequest;

/**
 * Sends account emails (welcome, email change, block notices, feedback alerts) on a background thread after the
 * transaction that asked for them commits. Without a mail server (MAIL_HOST) nothing is sent and a warning is
 * logged. Addresses and bodies are never logged, only what kind of email it was.
 */
@Component
public class AccountMailer {

    private static final Logger log = LoggerFactory.getLogger(AccountMailer.class);

    private final ObjectProvider<JavaMailSender> mailSender;
    private final MailProperties properties;
    private final boolean mailConfigured;

    public AccountMailer(ObjectProvider<JavaMailSender> mailSender, MailProperties properties,
            @Value("${spring.mail.host:}") String mailHost) {
        this.mailSender = mailSender;
        this.properties = properties;
        this.mailConfigured = mailHost != null && !mailHost.isBlank();
    }

    /** Whether emails can be sent at all (a mail server is configured). */
    public boolean isConfigured() {
        return mailConfigured;
    }

    // fallbackExecution: also sent when published outside a transaction.
    @Async
    @TransactionalEventListener(fallbackExecution = true)
    public void send(MailRequest mail) {
        JavaMailSender sender = mailConfigured ? mailSender.getIfAvailable() : null;
        if (sender == null) {
            log.warn("No mail server is configured (MAIL_HOST); the {} email was not sent.", mail.purpose());
            return;
        }
        if (mail.to() == null || mail.to().isBlank()) {
            log.debug("The {} email has no recipient; skipped.", mail.purpose());
            return;
        }
        SimpleMailMessage message = new SimpleMailMessage();
        message.setFrom(properties.from());
        message.setTo(mail.to());
        message.setSubject(mail.subject());
        message.setText(mail.body());
        try {
            sender.send(message);
            log.info("Sent the {} email", mail.purpose());
        } catch (MailException ex) {
            log.error("Could not send the {} email: {}", mail.purpose(), ex.getMessage());
        }
    }
}
