package com.suwontrip.app.auth.security;

import java.time.Duration;
import java.util.Optional;

import com.suwontrip.app.auth.config.AuthProperties;
import com.suwontrip.app.auth.exception.AuthErrorCode;
import com.suwontrip.app.auth.exception.AuthException;
import com.suwontrip.app.auth.service.AccountRepository;
import com.suwontrip.app.auth.support.AuthTestAccount;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class DemoUserDetailsServiceTests {
    private final AccountRepository accounts = mock(AccountRepository.class);

    @Test
    void refusesBothPathsWhenDemoConfigurationUsesAnExistingLoginId() {
        when(accounts.findByLoginId("reader")).thenReturn(Optional.of(account("account:reader")));
        var service = configured("demo-user", "Reader");

        assertUnavailable(service, "Reader");
        assertUnavailable(service, " reader ");
        assertThat(configured("demo-user", "fe-demo").loadUserByUsername("reader").getUsername()).isEqualTo("reader");
    }

    @Test
    void refusesBothPathsWhenDemoConfigurationUsesAnExistingUserId() {
        when(accounts.containsId("account:reader")).thenReturn(true);
        when(accounts.findByLoginId("reader")).thenReturn(Optional.of(account("account:reader")));
        var service = configured("account:reader", "fe-demo");

        assertUnavailable(service, "fe-demo");
        assertUnavailable(service, "reader");
    }

    @Test
    void databaseFailuresDoNotFallBackToTheDemoAccount() {
        var unavailable = new DataAccessResourceFailureException("database unavailable");
        when(accounts.containsId("demo-user")).thenThrow(unavailable);
        when(accounts.findByLoginId("reader")).thenThrow(unavailable);
        var service = configured("demo-user", "fe-demo");

        assertThatThrownBy(() -> service.loadUserByUsername("fe-demo")).isSameAs(unavailable);
        assertThatThrownBy(() -> service.loadUserByUsername("reader")).isSameAs(unavailable);
    }

    private DemoUserDetailsService configured(String id, String loginId) {
        var demo = new AuthProperties.Demo(id, "Demo", loginId, AuthTestAccount.HASH);
        return new DemoUserDetailsService(new AuthProperties(demo, 5, Duration.ofMinutes(1), 1000), accounts);
    }

    private static AccountRepository.Account account(String id) {
        return new AccountRepository.Account(id, "reader", "Reader", AuthTestAccount.HASH);
    }

    private static void assertUnavailable(DemoUserDetailsService service, String loginId) {
        assertThatThrownBy(() -> service.loadUserByUsername(loginId)).isInstanceOfSatisfying(
                AuthException.class, exception -> assertThat(exception.code()).isEqualTo(AuthErrorCode.SERVICE_UNAVAILABLE));
    }
}
