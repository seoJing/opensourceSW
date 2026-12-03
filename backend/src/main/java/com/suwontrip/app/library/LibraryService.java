package com.suwontrip.app.library;

import com.suwontrip.app.catalog.persistence.CatalogRepository;
import com.suwontrip.app.recommendation.CatalogMenuCardLookup;
import com.suwontrip.app.recommendation.MenuCardLookup.Card;
import com.suwontrip.app.recommendation.MenuCardLookup.Cafe;
import java.time.Clock;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class LibraryService {
    record Settings(Boolean record, String sort) {}
    record CafeEntry(Cafe cafe, List<Card> menus, long seenAt) {}
    record MenuEntry(Card menu, long seenAt) {}
    record Library(Settings settings, String importState, List<CafeEntry> favorites, List<MenuEntry> recentMenus,
                   List<CafeEntry> recentCafes, List<CafeEntry> viewed) {}
    record Visit(String menuId) {}
    record ImportEntry(String id, List<String> menuIds) {}
    record ImportRequest(boolean decline, Settings settings, List<ImportEntry> favorites,
                         List<ImportEntry> recentMenus, List<ImportEntry> recentCafes, List<ImportEntry> viewed) {}
    static final class Problem extends RuntimeException {
        final HttpStatus status;
        final String code;
        Problem(HttpStatus status, String code) { this.status = status; this.code = code; }
    }

    private static final String FAVORITES = "favorites";
    private static final String MENUS = "recentMenus";
    private static final String CAFES = "recentCafes";
    private static final String VIEWED = "viewed";
    private static final String ELIGIBLE = "eligible";
    private final LibraryRepository repo;
    private final CatalogRepository catalog;
    private final Clock clock;

    LibraryService(LibraryRepository repo, CatalogRepository catalog, Clock clock) {
        this.repo = repo;
        this.catalog = catalog;
        this.clock = clock;
    }

    @Transactional(readOnly = true, isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public Library get(String user) {
        return snapshot(user, repo.state(user, false));
    }

    @Transactional
    public Library put(String user, String kind, String id, Visit visit) {
        var state = repo.state(user, true);
        String menu = visit == null ? null : visit.menuId();
        if (kind.equals(FAVORITES)) {
            validateCatalog(kind, id, menu);
            var entries = repo.items(user, kind);
            if (entries.stream().noneMatch(entry -> entry.id().equals(id)) && entries.size() >= limit(kind)) {
                throw new Problem(HttpStatus.CONFLICT, "FAVORITE_LIMIT");
            }
            if (entries.stream().noneMatch(entry -> entry.id().equals(id))) {
                save(user, kind, id, menu, nextTimestamp(user));
            }
        } else if (state.record()) {
            validateCatalog(kind, id, menu);
            save(user, kind, id, menu, nextTimestamp(user));
        }
        return snapshot(user, closeImport(user, state));
    }

    @Transactional
    public Library visit(String user, String cafe, Visit visit) {
        var state = repo.state(user, true);
        if (!state.record()) return snapshot(user, state);
        String menu = visit == null ? null : visit.menuId();
        validateCatalog(CAFES, cafe, menu);
        long now = nextTimestamp(user);
        save(user, CAFES, cafe, menu, now);
        save(user, VIEWED, cafe, menu, now);
        if (menu != null) save(user, MENUS, menu, null, now);
        return snapshot(user, closeImport(user, state));
    }

    @Transactional
    public Library delete(String user, String kind, String id) {
        var state = repo.state(user, true);
        repo.delete(user, kind, id);
        return snapshot(user, closeImport(user, state));
    }

    @Transactional
    public Library update(String user, Settings input) {
        var state = repo.state(user, true);
        var next = changedSettings(state, input, ELIGIBLE.equals(state.importState()) ? "closed" : state.importState());
        repo.settings(user, next);
        return snapshot(user, next);
    }

    @Transactional
    public Library importLocal(String user, ImportRequest input) {
        var state = repo.state(user, true);
        if (!ELIGIBLE.equals(state.importState())) return snapshot(user, state);
        if (input == null) throw invalid();
        var next = input.decline() ? new LibraryRepository.State(state.record(), state.sort(), "declined")
                : changedSettings(state, input.settings(), "imported");
        if (!input.decline()) {
            importList(user, FAVORITES, input.favorites());
            importList(user, MENUS, input.recentMenus());
            importList(user, CAFES, input.recentCafes());
            importList(user, VIEWED, input.viewed());
        }
        repo.settings(user, next);
        return snapshot(user, next);
    }

    private void importList(String user, String kind, List<ImportEntry> entries) {
        if (entries == null) return;
        if (entries.size() > limit(kind)) throw invalid();
        long now = clock.millis();
        var seen = new java.util.HashSet<String>();
        for (var entry : entries) {
            if (entry == null || !validId(entry.id())) throw invalid();
            if (!seen.add(entry.id())) continue;
            boolean known = kind.equals(MENUS) ? catalog.findMenuWithPhoto(entry.id()).isPresent()
                    : catalog.findCafe(entry.id()).isPresent();
            if (!known) continue;
            long at = now--;
            save(user, kind, entry.id(), null, at);
            if (!kind.equals(MENUS) && entry.menuIds() != null) {
                if (entry.menuIds().size() > 30) throw invalid();
                for (String menu : entry.menuIds()) {
                    if (!validId(menu)) throw invalid();
                    if (catalog.findMenuWithPhoto(menu).filter(item -> item.menu().cafeId().equals(entry.id())).isPresent()) {
                        repo.link(user, kind, entry.id(), menu, at--);
                    }
                }
            }
        }
    }

    private static boolean validId(String id) {
        return id != null && !id.isBlank() && id.length() <= 64;
    }

    private void validateCatalog(String kind, String id, String menu) {
        if (!validId(id) || menu != null && !validId(menu)) throw invalid();
        if (kind.equals(MENUS)) {
            if (catalog.findMenuWithPhoto(id).isEmpty()) throw missing();
        } else {
            if (catalog.findCafe(id).isEmpty()) throw missing();
            if (menu != null && catalog.findMenuWithPhoto(menu).filter(item -> item.menu().cafeId().equals(id)).isEmpty()) {
                throw missing();
            }
        }
    }

    private void save(String user, String kind, String id, String menu, long at) {
        repo.put(user, kind, id, at, limit(kind));
        if (menu != null && !kind.equals(MENUS)) repo.link(user, kind, id, menu, at);
    }

    private static int limit(String kind) {
        return kind.equals(FAVORITES) || kind.equals(VIEWED) ? 100 : 30;
    }

    private long nextTimestamp(String user) {
        return Math.max(clock.millis(), repo.latestSeenAt(user) + 1);
    }

    private LibraryRepository.State closeImport(String user, LibraryRepository.State state) {
        if (!ELIGIBLE.equals(state.importState())) return state;
        var next = new LibraryRepository.State(state.record(), state.sort(), "closed");
        repo.settings(user, next);
        return next;
    }

    private static LibraryRepository.State changedSettings(LibraryRepository.State state, Settings input, String importState) {
        if (input == null) return new LibraryRepository.State(state.record(), state.sort(), importState);
        if (input.sort() != null && !Set.of("recent", "name", "distance").contains(input.sort())) throw invalid();
        return new LibraryRepository.State(input.record() == null ? state.record() : input.record(),
                input.sort() == null ? state.sort() : input.sort(), importState);
    }

    private Library snapshot(String user, LibraryRepository.State state) {
        var projection = new Projection(repo.links(user));
        var menus = repo.items(user, MENUS).stream()
                .flatMap(item -> projection.menu(item.id()).stream().map(menu -> new MenuEntry(menu, item.seenAt()))).toList();
        return new Library(new Settings(state.record(), state.sort()), state.importState(),
                projection.cafes(user, FAVORITES), menus, projection.cafes(user, CAFES), projection.cafes(user, VIEWED));
    }

    private final class Projection {
        private record CafeKey(String kind, String cafe) {}
        private final Map<CafeKey, List<LibraryRepository.Link>> links;
        private final Map<String, Optional<Cafe>> cafes = new HashMap<>();
        private final Map<String, Optional<Card>> menus = new HashMap<>();

        Projection(List<LibraryRepository.Link> rows) {
            links = rows.stream().collect(java.util.stream.Collectors.groupingBy(row -> new CafeKey(row.kind(), row.cafeId())));
        }

        Optional<Cafe> cafe(String id) {
            return cafes.computeIfAbsent(id, key -> catalog.findCafe(key).map(CatalogMenuCardLookup::toCafe));
        }

        Optional<Card> menu(String id) {
            return menus.computeIfAbsent(id, key -> catalog.findMenuWithPhoto(key)
                    .flatMap(entry -> cafe(entry.menu().cafeId()).map(cafe -> CatalogMenuCardLookup.toCard(entry, cafe))));
        }

        List<CafeEntry> cafes(String user, String kind) {
            return repo.items(user, kind).stream().flatMap(item -> cafe(item.id()).stream().map(cafe -> {
                var associated = links.getOrDefault(new CafeKey(kind, item.id()), List.of()).stream()
                        .flatMap(link -> menu(link.menuId()).stream()).filter(card -> card.cafeId().equals(item.id())).toList();
                return new CafeEntry(cafe, associated, item.seenAt());
            })).toList();
        }
    }

    private static Problem invalid() { return new Problem(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_LIBRARY_INPUT"); }
    private static Problem missing() { return new Problem(HttpStatus.NOT_FOUND, "CATALOG_ITEM_NOT_FOUND"); }
}
