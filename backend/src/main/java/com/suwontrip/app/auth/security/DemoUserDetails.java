package com.suwontrip.app.auth.security;

import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.core.userdetails.User;

final class DemoUserDetails extends User {

    private static final long serialVersionUID = 1L;

    private final String userId;
    private final String displayName;

    DemoUserDetails(String userId, String loginId, String displayName, String passwordHash) {
        super(loginId, passwordHash, AuthorityUtils.createAuthorityList("ROLE_USER"));
        this.userId = userId;
        this.displayName = displayName;
    }

    String userId() {
        return userId;
    }

    String displayName() {
        return displayName;
    }
}
