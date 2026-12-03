CREATE TABLE user_library_state (
    user_id TEXT PRIMARY KEY,
    record_history BOOLEAN NOT NULL DEFAULT TRUE,
    default_sort VARCHAR(8) NOT NULL DEFAULT 'recent' CHECK (default_sort IN ('recent', 'name', 'distance')),
    import_state VARCHAR(12) NOT NULL DEFAULT 'eligible' CHECK (import_state IN ('eligible', 'imported', 'declined', 'closed'))
);

CREATE TABLE user_library_item (
    user_id TEXT NOT NULL REFERENCES user_library_state(user_id),
    kind VARCHAR(12) NOT NULL CHECK (kind IN ('favorites', 'recentMenus', 'recentCafes', 'viewed')),
    item_id VARCHAR(64) NOT NULL,
    seen_at BIGINT NOT NULL,
    PRIMARY KEY (user_id, kind, item_id)
);

CREATE INDEX user_library_item_order ON user_library_item(user_id, kind, seen_at DESC, item_id);

CREATE TABLE user_library_cafe_menu (
    user_id TEXT NOT NULL,
    kind VARCHAR(12) NOT NULL CHECK (kind IN ('favorites', 'recentCafes', 'viewed')),
    cafe_id VARCHAR(64) NOT NULL,
    menu_id VARCHAR(64) NOT NULL,
    seen_at BIGINT NOT NULL,
    PRIMARY KEY (user_id, kind, cafe_id, menu_id),
    FOREIGN KEY (user_id, kind, cafe_id) REFERENCES user_library_item(user_id, kind, item_id) ON DELETE CASCADE
);

CREATE INDEX user_library_cafe_menu_order ON user_library_cafe_menu(user_id, kind, cafe_id, seen_at DESC, menu_id);
