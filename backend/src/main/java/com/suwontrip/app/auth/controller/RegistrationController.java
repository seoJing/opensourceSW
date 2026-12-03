package com.suwontrip.app.auth.controller;

import java.io.IOException;
import java.time.Clock;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.suwontrip.app.auth.config.AuthProperties;
import com.suwontrip.app.auth.dto.RegistrationRequest;
import com.suwontrip.app.auth.dto.RegistrationResponse;
import com.suwontrip.app.auth.exception.AuthErrorCode;
import com.suwontrip.app.auth.exception.AuthException;
import com.suwontrip.app.auth.service.LoginAttemptLimiter;
import com.suwontrip.app.auth.service.RegistrationService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class RegistrationController {
    private static final int MAX_REQUEST_BYTES = 8192;
    private final RegistrationService registrations;
    private final LoginAttemptLimiter limiter;
    private final ObjectMapper json;

    public RegistrationController(RegistrationService registrations, AuthProperties properties, Clock clock, ObjectMapper json) {
        this.registrations = registrations;
        this.limiter = new LoginAttemptLimiter(properties, clock);
        this.json = json;
    }

    @PostMapping(path = "/api/v1/auth/register", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<RegistrationResponse> register(HttpServletRequest request, Authentication authentication) {
        if (authentication != null) {
            throw new AuthException(AuthErrorCode.ALREADY_AUTHENTICATED);
        }
        limiter.acquire(request.getRemoteAddr());
        RegistrationRequest registration = readRegistration(request);
        return ResponseEntity.status(HttpStatus.CREATED).cacheControl(CacheControl.noStore())
                .body(registrations.register(registration));
    }

    private RegistrationRequest readRegistration(HttpServletRequest request) {
        try {
            byte[] body = request.getInputStream().readNBytes(MAX_REQUEST_BYTES + 1);
            if (body.length <= MAX_REQUEST_BYTES) {
                RegistrationRequest registration = json.readValue(body, RegistrationRequest.class);
                if (registration != null) return registration;
            }
        } catch (IOException exception) {
            throw new AuthException(AuthErrorCode.INVALID_REQUEST);
        }
        throw new AuthException(AuthErrorCode.INVALID_REQUEST);
    }
}
