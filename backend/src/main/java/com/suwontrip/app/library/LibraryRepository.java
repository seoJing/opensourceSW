package com.suwontrip.app.library;

import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class LibraryRepository {
    record State(boolean record, String sort, String importState) {}
    record Item(String id, long seenAt) {}
    record Link(String kind, String cafeId, String menuId) {}

    private final JdbcClient jdbc;

    LibraryRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    State state(String user, boolean lock) {
        if (lock) {
            jdbc.sql("INSERT INTO user_library_state(user_id) VALUES (?) ON CONFLICT DO NOTHING").param(user).update();
        }
        return jdbc.sql("SELECT record_history, default_sort, import_state FROM user_library_state WHERE user_id = ?"
                + (lock ? " FOR UPDATE" : "")).param(user)
                .query((row, index) -> new State(row.getBoolean(1), row.getString(2), row.getString(3)))
                .optional().orElse(new State(true, "recent", "eligible"));
    }

    void settings(String user, State state) {
        jdbc.sql("UPDATE user_library_state SET record_history=?, default_sort=?, import_state=? WHERE user_id=?")
                .params(state.record(), state.sort(), state.importState(), user).update();
    }

    List<Item> items(String user, String kind) {
        return jdbc.sql("SELECT item_id, seen_at FROM user_library_item WHERE user_id=? AND kind=? ORDER BY seen_at DESC, item_id")
                .params(user, kind).query((row, index) -> new Item(row.getString(1), row.getLong(2))).list();
    }

    List<Link> links(String user) {
        return jdbc.sql("SELECT kind,cafe_id,menu_id FROM user_library_cafe_menu WHERE user_id=? ORDER BY seen_at DESC,menu_id")
                .param(user).query((row,index) -> new Link(row.getString(1),row.getString(2),row.getString(3))).list();
    }

    long latestSeenAt(String user) {
        return jdbc.sql("SELECT COALESCE(MAX(seen_at), 0) FROM user_library_item WHERE user_id=?")
                .param(user).query(Long.class).single();
    }

    void put(String user, String kind, String id, long at, int limit) {
        if (jdbc.sql("UPDATE user_library_item SET seen_at=? WHERE user_id=? AND kind=? AND item_id=?")
                .params(at,user,kind,id).update() == 0) {
            jdbc.sql("INSERT INTO user_library_item(user_id,kind,item_id,seen_at) VALUES (?,?,?,?)")
                    .params(user,kind,id,at).update();
        }
        jdbc.sql("""
                DELETE FROM user_library_item WHERE user_id=? AND kind=? AND item_id IN
                  (SELECT item_id FROM user_library_item WHERE user_id=? AND kind=? ORDER BY seen_at DESC,item_id OFFSET ? ROWS)
                """).params(user,kind,user,kind,limit).update();
    }

    void link(String user, String kind, String cafe, String menu, long at) {
        if (jdbc.sql("UPDATE user_library_cafe_menu SET seen_at=? WHERE user_id=? AND kind=? AND cafe_id=? AND menu_id=?")
                .params(at,user,kind,cafe,menu).update() == 0) {
            jdbc.sql("INSERT INTO user_library_cafe_menu(user_id,kind,cafe_id,menu_id,seen_at) VALUES (?,?,?,?,?)")
                    .params(user,kind,cafe,menu,at).update();
        }
        jdbc.sql("""
                DELETE FROM user_library_cafe_menu WHERE user_id=? AND kind=? AND cafe_id=? AND menu_id IN
                  (SELECT menu_id FROM user_library_cafe_menu WHERE user_id=? AND kind=? AND cafe_id=?
                   ORDER BY seen_at DESC,menu_id OFFSET 30 ROWS)
                """).params(user,kind,cafe,user,kind,cafe).update();
    }

    void delete(String user, String kind, String id) {
        var query = jdbc.sql("DELETE FROM user_library_item WHERE user_id=? AND kind=?" + (id == null ? "" : " AND item_id=?"))
                .params(user,kind);
        if (id != null) query.param(id);
        query.update();
    }
}
