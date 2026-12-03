package com.suwontrip.app.catalog.persistence;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import javax.sql.DataSource;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class CatalogPostgresIT extends CatalogPersistenceContract {
    private static final String VERIFIED_PHOTO_PAIRS_SHA256 =
            "06eff88daded1c456e827cd8c560d211eecac2c12cc5e730bf207d24343b30cc";
    private JdbcTemplate admin;
    private String schema;

    @Test
    void bundledCatalogMatchesEveryMenuPhotoVerifiedOnDecember3() throws NoSuchAlgorithmException {
        var catalog = Path.of("data", "catalog", "haenggung-2026-11-18.2", "catalog.json");
        assertThat(importer.importFile(catalog).menus()).isEqualTo(5011);

        var pairs = jdbc.query("""
                SELECT m.menu_id, p.image_url
                FROM catalog_active a
                JOIN catalog_dataset d USING (data_version)
                JOIN catalog_menu m USING (data_version)
                JOIN catalog_menu_photo p ON p.catalog_sha256 = d.source_sha256 AND p.menu_id = m.menu_id
                ORDER BY m.menu_id COLLATE "C"
                """, (row, index) -> row.getString("menu_id") + "\t" + row.getString("image_url"));

        assertThat(pairs).hasSize(4024);
        byte[] verifiedPairs = String.join("\n", pairs).getBytes(StandardCharsets.UTF_8);
        assertThat(HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(verifiedPairs)))
                .isEqualTo(VERIFIED_PHOTO_PAIRS_SHA256);
    }

    @Override
    protected DataSource createDatabase() {
        String url = System.getProperty("catalog.test.jdbc-url");
        if (url == null || !url.startsWith("jdbc:postgresql:")) {
            throw new IllegalStateException("-Ppostgres requires -Dcatalog.test.jdbc-url=jdbc:postgresql://...");
        }
        String username = System.getProperty("catalog.test.username", "catalog_test");
        String password = System.getProperty("catalog.test.password", "catalog_test");
        admin = new JdbcTemplate(new DriverManagerDataSource(url, username, password));
        schema = "catalog_test_" + UUID.randomUUID().toString().replace("-", "");
        admin.execute("CREATE SCHEMA " + schema);
        String separator = url.contains("?") ? "&" : "?";
        DataSource dataSource = new DriverManagerDataSource(url + separator + "currentSchema=" + schema, username, password);
        Flyway.configure().dataSource(dataSource).load().migrate();
        return dataSource;
    }

    @AfterEach
    void dropOnlyThisTestsSchema() {
        if (admin != null && schema != null) {
            admin.execute("DROP SCHEMA " + schema + " CASCADE");
        }
    }
}
