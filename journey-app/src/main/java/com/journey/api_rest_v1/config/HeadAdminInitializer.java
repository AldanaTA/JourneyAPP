package com.journey.api_rest_v1.config;

import java.nio.charset.StandardCharsets;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Locale;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import com.journey.api_rest_v1.domain.users.AuthIdentity;
import com.journey.api_rest_v1.domain.users.AuthProvider;
import com.journey.api_rest_v1.domain.users.User;
import com.journey.api_rest_v1.repository.AccessTokenRepository;
import com.journey.api_rest_v1.repository.AuthIdentityRepository;
import com.journey.api_rest_v1.repository.PasswordResetTokenRepository;
import com.journey.api_rest_v1.repository.RefreshTokenRepository;
import com.journey.api_rest_v1.repository.UserRepository;

/**
 * Makes sure the head admin exists and does not use a published password, before the API takes requests.
 *
 * <ul>
 *   <li>No head admin yet (a new database): creates one with the username ADMIN_USERNAME (default "admin") and the
 *       password ADMIN_PASSWORD. Startup fails if ADMIN_PASSWORD is missing or too weak.</li>
 *   <li>The head admin still has the password hash the schema used to seed (it is public in the repository's
 *       history): replaces it with ADMIN_PASSWORD and signs out every session of that account. Startup fails if
 *       ADMIN_PASSWORD is not set.</li>
 *   <li>Otherwise ADMIN_PASSWORD is ignored, so it never resets a password changed in Account settings, and it can
 *       be removed from .env.</li>
 * </ul>
 */
@Component
public class HeadAdminInitializer implements SmartInitializingSingleton {

    private static final Logger log = LoggerFactory.getLogger(HeadAdminInitializer.class);

    /** The bcrypt hash the schema seeded for "admin" before this class existed. Treated as no password at all. */
    static final String PUBLISHED_SEED_HASH = "$2a$12$xXIn.bfC1dMY.WH4n8qtgexIDZ6Kh53v19i/0j2cvyMuenyJWA8/S";
    static final int MIN_PASSWORD_LENGTH = 12;
    private static final int MAX_PASSWORD_BYTES = 72;

    private final UserRepository userRepository;
    private final AuthIdentityRepository identityRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final AccessTokenRepository accessTokenRepository;
    private final PasswordResetTokenRepository resetTokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final TransactionTemplate transaction;
    private final String username;
    private final String password;

    public HeadAdminInitializer(UserRepository userRepository,
            AuthIdentityRepository identityRepository,
            RefreshTokenRepository refreshTokenRepository,
            AccessTokenRepository accessTokenRepository,
            PasswordResetTokenRepository resetTokenRepository,
            PasswordEncoder passwordEncoder,
            PlatformTransactionManager transactionManager,
            @Value("${journey.admin.username:admin}") String username,
            @Value("${journey.admin.password:}") String password) {
        this.userRepository = userRepository;
        this.identityRepository = identityRepository;
        this.refreshTokenRepository = refreshTokenRepository;
        this.accessTokenRepository = accessTokenRepository;
        this.resetTokenRepository = resetTokenRepository;
        this.passwordEncoder = passwordEncoder;
        this.transaction = new TransactionTemplate(transactionManager);
        this.username = username == null ? "" : username.trim().toLowerCase(Locale.ROOT);
        this.password = password == null ? "" : password;
    }

    /** Runs once every bean exists (Flyway has migrated the schema), before the web server starts. */
    @Override
    public void afterSingletonsInstantiated() {
        transaction.executeWithoutResult(status -> userRepository.findFirstByHeadAdminTrue()
                .ifPresentOrElse(this::checkExisting, this::create));
    }

    private void create() {
        requireStrongPassword("No head admin exists yet");
        if (username.isEmpty()) {
            throw new IllegalStateException("ADMIN_USERNAME must not be blank");
        }
        if (identityRepository.findByProviderAndProviderSubject(AuthProvider.PASSWORD, username).isPresent()) {
            throw new IllegalStateException("No head admin exists, but the username \"" + username
                    + "\" is taken by another account. Set ADMIN_USERNAME to a free username.");
        }
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);

        User user = new User();
        user.setDisplayName(username);
        user.setAdmin(true);
        user.setHeadAdmin(true);
        user = userRepository.save(user);

        AuthIdentity identity = new AuthIdentity();
        identity.setUser(user);
        identity.setProvider(AuthProvider.PASSWORD);
        identity.setProviderSubject(username);
        identity.setPasswordHash(passwordEncoder.encode(password));
        identity.setPasswordUpdatedAt(now);
        identityRepository.save(identity);

        log.warn("Created the head admin {} (username \"{}\") from ADMIN_PASSWORD. ADMIN_PASSWORD can now be removed "
                + "from .env; change the password in Account settings.", user.getId(), username);
    }

    private void checkExisting(User headAdmin) {
        AuthIdentity identity = identityRepository.findByUser_IdAndProvider(headAdmin.getId(), AuthProvider.PASSWORD)
                .orElse(null);
        if (identity != null && PUBLISHED_SEED_HASH.equals(identity.getPasswordHash())) {
            requireStrongPassword("The head admin still has the default password from the schema, which is public");
            OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
            identity.setPasswordHash(passwordEncoder.encode(password));
            identity.setPasswordUpdatedAt(now);
            resetTokenRepository.invalidateAllForUser(headAdmin.getId(), now);
            refreshTokenRepository.revokeAllForUser(headAdmin.getId(), now, "default_password_replaced");
            accessTokenRepository.revokeAllForUser(headAdmin.getId(), now);
            log.warn("Replaced the head admin's default password with ADMIN_PASSWORD (user {}); every session of that "
                    + "account was signed out. ADMIN_PASSWORD can now be removed from .env.", headAdmin.getId());
        } else if (!password.isEmpty()) {
            log.info("ADMIN_PASSWORD is ignored: the head admin already exists (user {}). It can be removed from .env.",
                    headAdmin.getId());
        }
    }

    private void requireStrongPassword(String reason) {
        if (password.isBlank()) {
            throw new IllegalStateException(reason + ". Set ADMIN_PASSWORD in .env (at least " + MIN_PASSWORD_LENGTH
                    + " characters, e.g. openssl rand -base64 24) and start the API again.");
        }
        if (password.length() < MIN_PASSWORD_LENGTH) {
            throw new IllegalStateException("ADMIN_PASSWORD must be at least " + MIN_PASSWORD_LENGTH + " characters");
        }
        if (password.getBytes(StandardCharsets.UTF_8).length > MAX_PASSWORD_BYTES) {
            throw new IllegalStateException("ADMIN_PASSWORD must be at most " + MAX_PASSWORD_BYTES + " bytes");
        }
        if (password.toLowerCase(Locale.ROOT).contains(username) && !username.isEmpty()) {
            throw new IllegalStateException("ADMIN_PASSWORD must not contain the admin username");
        }
    }
}
