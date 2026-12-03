package com.suwontrip.app.auth.security;

import java.io.IOException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;

import com.suwontrip.app.auth.exception.AuthErrorCode;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

final class ApiAuthenticationFilter extends OncePerRequestFilter {
    private final AuthErrorWriter errors;

    ApiAuthenticationFilter(AuthErrorWriter errors) {
        this.errors = errors;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
            FilterChain chain) throws ServletException, IOException {

        String path = request.getServletPath();
        if (path.isEmpty()) {
            path = request.getRequestURI().substring(request.getContextPath().length());
        }

        boolean publicSessionRequest = path.equals("/api/v1/auth/session")
                && (request.getMethod().equals("GET") || request.getMethod().equals("POST"));

        boolean registration = path.equals("/api/v1/auth/register") && request.getMethod().equals("POST");
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();

        // Spring의 익명 Authentication도 isAuthenticated()가 true일 수 있어 타입을 따로 제외한다.
        boolean authenticated = authentication != null && authentication.isAuthenticated()
                && !(authentication instanceof AnonymousAuthenticationToken);

        if (path.startsWith("/api/v1/") && !publicSessionRequest && !registration && !authenticated) {
            errors.write(response, AuthErrorCode.AUTHENTICATION_REQUIRED);
            return;
        }
        String expectedUser = request.getHeader("X-Expected-User");
        if (expectedUser != null && (path.equals("/api/v1/me/preferences") || path.equals("/api/v1/menu-recommendations"))
                && (!(authentication.getPrincipal() instanceof DemoUserDetails user)
                    || !matchesUser(expectedUser, user.userId()))) {
            errors.write(response, AuthErrorCode.SESSION_CHANGED);
            return;
        }
        chain.doFilter(request, response);
    }

    private static boolean matchesUser(String value, String userId) {
        try {
            return URLDecoder.decode(value, StandardCharsets.UTF_8).equals(userId);
        } catch (IllegalArgumentException exception) {
            return false;
        }
    }
}
