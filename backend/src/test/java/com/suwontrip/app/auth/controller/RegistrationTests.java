package com.suwontrip.app.auth.controller;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {"app.auth.demo.user-id=", "app.auth.demo.display-name=",
        "app.auth.demo.login-id=", "app.auth.demo.password-hash="})
@AutoConfigureMockMvc
@ActiveProfiles("test")
class RegistrationTests {
    @Autowired private MockMvc mvc;
    @Autowired private JdbcClient jdbc;
    @Autowired private PasswordEncoder passwords;

    @Test
    void createsAccountWithoutDemoConfigurationAndAuthenticatesNormalizedId() throws Exception {
        var created = mvc.perform(post("/api/v1/auth/register").with(csrf()).contentType("application/json")
                        .content(registration(" New_Reader ")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.loginId").value("new_reader"))
                .andExpect(jsonPath("$.password").doesNotExist())
                .andExpect(jsonPath("$.csrfToken").doesNotExist())
                .andReturn();
        assertThat(created.getResponse().getContentAsString()).contains("account:");
        String hash = jdbc.sql("SELECT password_hash FROM user_accounts WHERE login_id = ?")
                .param("new_reader").query(String.class).single();
        assertThat(hash).isNotEqualTo("example-test-password");
        assertThat(passwords.matches("example-test-password", hash)).isTrue();
        mvc.perform(post("/api/v1/auth/register").with(csrf()).contentType("application/json")
                        .content(registration("NEW_READER")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("LOGIN_ID_UNAVAILABLE"));
        mvc.perform(post("/api/v1/auth/session").with(csrf()).contentType("application/json")
                        .content("{\"loginId\":\" NEW_reader \",\"password\":\"example-test-password\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.authenticated").value(true))
                .andExpect(jsonPath("$.user.displayName").value("Reader"));
    }

    @Test
    void keepsCsrfAndValidatesRegistrationInputs() throws Exception {
        mvc.perform(post("/api/v1/auth/register").contentType("application/json").content(registration("no_csrf")))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/auth/register").with(csrf()).contentType("application/json").content(registration("x")))
                .andExpect(status().isUnprocessableEntity());
        mvc.perform(post("/api/v1/auth/register").with(csrf()).contentType("application/json").content(registration("fe-demo")))
                .andExpect(status().isConflict());
    }

    private static String registration(String id) {
        return "{\"loginId\":\"" + id + "\",\"password\":\"example-test-password\",\"displayName\":\"Reader\"}";
    }

    @Test
    void rejectsRegistrationFromAnAuthenticatedSessionWithoutWritingAnAccount() throws Exception {
        mvc.perform(post("/api/v1/auth/register").with(user("existing")).with(csrf())
                        .contentType("application/json").content(registration("signed_in")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ALREADY_AUTHENTICATED"));
        assertThat(jdbc.sql("SELECT count(*) FROM user_accounts WHERE login_id = ?")
                .param("signed_in").query(Long.class).single()).isZero();
    }
}
