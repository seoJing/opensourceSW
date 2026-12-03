package com.suwontrip.app.auth.security;

import com.suwontrip.app.auth.support.AuthTestAccount;
import com.suwontrip.app.catalog.CatalogCafe;
import com.suwontrip.app.catalog.CatalogMenu;
import com.suwontrip.app.catalog.persistence.CatalogRepository;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class LibraryHttpTests {
    private static final String ROOT = "/api/v1/me";
    @Autowired MockMvc mvc;
    @MockitoBean CatalogRepository catalog;

    @BeforeEach
    void catalogEntries() {
        when(catalog.findCafe("cafe")).thenReturn(Optional.of(new CatalogCafe("cafe", "Cafe", "Address", null, null)));
        when(catalog.findMenuWithPhoto("menu")).thenReturn(Optional.of(new CatalogRepository.MenuWithPhoto(
                new CatalogMenu("menu", "cafe", "Latte", null, null, false, CatalogMenu.Availability.AVAILABLE, null, null),
                "https://example.com/latte.png")));
    }

    @Test
    void protectsWritesAndUsesOnlyTheAuthenticatedUser() throws Exception {
        mvc.perform(get(ROOT + "/library")).andExpect(status().isUnauthorized());
        var first = user(principal("fe-demo"));
        mvc.perform(put(ROOT + "/favorites/cafe").with(first)).andExpect(status().isForbidden());
        mvc.perform(put(ROOT + "/favorites/cafe").with(first).with(csrf()).header("X-Expected-User", "different"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("SESSION_CHANGED"));
        for (int i = 0; i < 2; i++) {
            mvc.perform(put(ROOT + "/favorites/cafe").with(first).with(csrf())
                            .contentType("application/json").content("{\"menuId\":\"menu\"}"))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.favorites.length()").value(1))
                    .andExpect(jsonPath("$.favorites[0].menus[0].imageUrl").value("https://example.com/latte.png"));
        }
        mvc.perform(get(ROOT + "/library").with(user(principal("account:other"))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.favorites").isEmpty());
        mvc.perform(delete(ROOT + "/favorites").with(first).with(csrf()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.favorites").isEmpty())
                .andExpect(jsonPath("$.importState").value("closed"));
    }

    @Test
    void importsOnceAndDoesNotRestoreDeletedItems() throws Exception {
        var account = user(principal("account:import"));
        var input = "{\"favorites\":[{\"id\":\"cafe\"},{\"id\":\"missing\"}],\"settings\":{\"sort\":\"name\"}}";
        mvc.perform(post(ROOT + "/library/import").with(account).with(csrf()).contentType("application/json").content(input))
                .andExpect(status().isOk()).andExpect(jsonPath("$.importState").value("imported"))
                .andExpect(jsonPath("$.favorites.length()").value(1)).andExpect(jsonPath("$.settings.sort").value("name"));
        mvc.perform(delete(ROOT + "/favorites/cafe").with(account).with(csrf())).andExpect(status().isOk());
        mvc.perform(post(ROOT + "/library/import").with(account).with(csrf()).contentType("application/json").content(input))
                .andExpect(status().isOk()).andExpect(jsonPath("$.favorites").isEmpty());
    }

    @Test
    void recordsVisitsAtomicallyAndKeepsHistoryWhenRecordingIsDisabled() throws Exception {
        var account = user(principal("account:visits"));
        mvc.perform(put(ROOT + "/library/visits/cafe").with(account).with(csrf())
                        .contentType("application/json").content("{\"menuId\":\"menu\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.recentMenus.length()").value(1))
                .andExpect(jsonPath("$.recentCafes.length()").value(1)).andExpect(jsonPath("$.viewed.length()").value(1));
        mvc.perform(patch(ROOT + "/settings").with(account).with(csrf())
                        .contentType("application/json").content("{\"record\":false}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.recentMenus.length()").value(1));
        mvc.perform(delete(ROOT + "/history/menus").with(account).with(csrf())).andExpect(status().isOk());
        mvc.perform(put(ROOT + "/library/visits/cafe").with(account).with(csrf())
                        .contentType("application/json").content("{\"menuId\":\"menu\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.recentMenus").isEmpty())
                .andExpect(jsonPath("$.settings.record").value(false));
    }

    private static DemoUserDetails principal(String id) {
        return new DemoUserDetails(id, id, "Reader", AuthTestAccount.HASH);
    }
}
