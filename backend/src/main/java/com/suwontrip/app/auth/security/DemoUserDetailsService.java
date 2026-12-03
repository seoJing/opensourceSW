package com.suwontrip.app.auth.security;

import java.util.Optional;

import com.suwontrip.app.auth.config.AuthProperties;
import com.suwontrip.app.auth.service.AccountRepository;
import com.suwontrip.app.auth.exception.AuthErrorCode;
import com.suwontrip.app.auth.exception.AuthException;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;

@Service
public class DemoUserDetailsService implements UserDetailsService {
    private final AuthProperties properties;

    private final AccountRepository accounts;

    public DemoUserDetailsService(AuthProperties properties, AccountRepository accounts) {
        this.accounts = accounts;
        this.properties = properties;
    }

    @Override
    public UserDetails loadUserByUsername(String loginId) {
        AuthProperties.Demo demo = properties.demo();

        String normalized = LoginIds.normalize(loginId);
        boolean matchesDemo = demo.configured() && normalized.equals(LoginIds.normalize(demo.loginId()));
        Optional<AccountRepository.Account> account = LoginIds.validInput(loginId) ? accounts.findByLoginId(normalized) : Optional.empty();
        if ((matchesDemo && (account.isPresent() || accounts.containsId(demo.userId())))
                || account.filter(value -> value.id().equals(demo.userId())).isPresent()) {
            throw new AuthException(AuthErrorCode.SERVICE_UNAVAILABLE);
        }
        if (matchesDemo && demo.loginId().equals(loginId)) {
            return new DemoUserDetails(demo.userId(), demo.loginId(), demo.displayName(), demo.passwordHash());
        }
        return account.map(value -> new DemoUserDetails(value.id(), value.loginId(), value.displayName(), value.passwordHash()))
                .orElseThrow(() -> new UsernameNotFoundException("Invalid credentials"));
    }
}
