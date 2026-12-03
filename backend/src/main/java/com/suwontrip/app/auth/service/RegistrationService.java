package com.suwontrip.app.auth.service;

import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.regex.Pattern;

import com.suwontrip.app.auth.config.AuthProperties;
import com.suwontrip.app.auth.dto.RegistrationRequest;
import com.suwontrip.app.auth.dto.RegistrationResponse;
import com.suwontrip.app.auth.exception.AuthErrorCode;
import com.suwontrip.app.auth.exception.AuthException;
import com.suwontrip.app.auth.security.LoginIds;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

@Service
public class RegistrationService {
    private static final Pattern DISPLAY_NAME = Pattern.compile("[\\p{L}\\p{N} ]{2,20}");
    private final AccountRepository accounts;
    private final AuthProperties properties;
    private final PasswordEncoder passwords;

    public RegistrationService(AccountRepository accounts, AuthProperties properties, PasswordEncoder passwords) {
        this.accounts = accounts;
        this.properties = properties;
        this.passwords = passwords;
    }

    public RegistrationResponse register(RegistrationRequest request) {
        String loginId = LoginIds.normalize(request.loginId());
        String displayName = LoginIds.trim(request.displayName());
        String password = request.password();
        AuthProperties.Demo demo = properties.demo();
        if ("fe-demo".equals(loginId) || demo.configured() && loginId.equals(LoginIds.normalize(demo.loginId()))) {
            throw new AuthException(AuthErrorCode.LOGIN_ID_UNAVAILABLE);
        }
        if (!LoginIds.validInput(request.loginId()) || !DISPLAY_NAME.matcher(displayName).matches() || !validPassword(password)) {
            throw new AuthException(AuthErrorCode.INVALID_REGISTRATION);
        }
        if (accounts.findByLoginId(loginId).isPresent()) {
            throw new AuthException(AuthErrorCode.LOGIN_ID_UNAVAILABLE);
        }

        String id = "account:" + UUID.randomUUID();
        if (id.equals(demo.userId())) {
            throw new AuthException(AuthErrorCode.SERVICE_UNAVAILABLE);
        }
        if (!accounts.insert(new AccountRepository.Account(id, loginId, displayName, passwords.encode(password)))) {
            throw new AuthException(AuthErrorCode.LOGIN_ID_UNAVAILABLE);
        }
        return new RegistrationResponse(id, loginId, displayName);
    }

    private static boolean validPassword(String password) {
        if (password == null || LoginIds.trim(password).isEmpty() || password.indexOf(0) >= 0
                || !StandardCharsets.UTF_8.newEncoder().canEncode(password)) return false;
        int length = password.codePointCount(0, password.length());
        return length >= 8 && length <= 64 && password.getBytes(StandardCharsets.UTF_8).length <= 72;
    }
}
