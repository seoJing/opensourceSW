package com.suwontrip.app.auth.dto;

public record RegistrationRequest(String loginId, String password, String displayName) {
    @Override
    public String toString() {
        return "RegistrationRequest[redacted]";
    }
}
