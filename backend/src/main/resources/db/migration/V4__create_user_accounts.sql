CREATE TABLE user_accounts (
    id TEXT PRIMARY KEY CHECK (id LIKE 'account:%'),
    login_id VARCHAR(20) NOT NULL UNIQUE CHECK (login_id = LOWER(login_id) AND CHAR_LENGTH(login_id) >= 4),
    password_hash VARCHAR(60) NOT NULL,
    display_name VARCHAR(80) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
