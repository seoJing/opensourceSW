package com.suwontrip.app.auth.service;

import java.util.Optional;

import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class AccountRepository {
    private final JdbcClient jdbc;

    public AccountRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<Account> findByLoginId(String loginId) {
        return jdbc.sql("SELECT id, login_id, display_name, password_hash FROM user_accounts WHERE login_id = ?")
                .param(loginId)
                .query((row, index) -> new Account(row.getString("id"), row.getString("login_id"),
                        row.getString("display_name"), row.getString("password_hash")))
                .optional();
    }

    boolean insert(Account account) {
        try {
            jdbc.sql("""
                    INSERT INTO user_accounts (id, login_id, display_name, password_hash)
                    VALUES (?, ?, ?, ?)
                    """).params(account.id(), account.loginId(), account.displayName(), account.passwordHash()).update();
            return true;
        } catch (DuplicateKeyException exception) {
            if (findByLoginId(account.loginId()).isPresent()) return false;
            throw exception;
        }
    }

    public boolean containsId(String id) {
        return jdbc.sql("SELECT COUNT(*) FROM user_accounts WHERE id = ?")
                .param(id).query(Long.class).single() != 0;
    }

    public record Account(String id, String loginId, String displayName, String passwordHash) {
        @Override
        public String toString() {
            return "Account[redacted]";
        }
    }
}
