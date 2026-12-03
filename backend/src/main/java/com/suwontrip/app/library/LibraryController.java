package com.suwontrip.app.library;

import com.suwontrip.app.auth.security.SessionSecurity;
import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.HandlerMapping;

@RestController
@RequestMapping("/api/v1/me")
class LibraryController {
    private final SessionSecurity sessions;
    private final LibraryService service;

    LibraryController(SessionSecurity sessions, LibraryService service) {
        this.sessions = sessions;
        this.service = service;
    }

    @GetMapping("/library")
    ResponseEntity<LibraryService.Library> get(HttpServletRequest request) {
        return response(service.get(user(request)));
    }

    @PutMapping({"/favorites/{id}", "/history/menus/{id}", "/history/cafes/{id}", "/visited-cafes/{id}"})
    ResponseEntity<LibraryService.Library> put(@PathVariable String id,
            @RequestBody(required = false) LibraryService.Visit input, HttpServletRequest request) {
        return response(service.put(user(request), kind(request), id, input));
    }

    @PutMapping("/library/visits/{id}")
    ResponseEntity<LibraryService.Library> visit(@PathVariable String id,
            @RequestBody(required = false) LibraryService.Visit input, HttpServletRequest request) {
        return response(service.visit(user(request), id, input));
    }

    @DeleteMapping({"/favorites", "/history/menus", "/history/cafes", "/visited-cafes",
            "/favorites/{id}", "/history/menus/{id}", "/history/cafes/{id}", "/visited-cafes/{id}"})
    ResponseEntity<LibraryService.Library> delete(@PathVariable(required = false) String id, HttpServletRequest request) {
        return response(service.delete(user(request), kind(request), id));
    }

    @PatchMapping("/settings")
    ResponseEntity<LibraryService.Library> settings(@RequestBody LibraryService.Settings input, HttpServletRequest request) {
        return response(service.update(user(request), input));
    }

    @PostMapping("/library/import")
    ResponseEntity<LibraryService.Library> importLocal(@RequestBody LibraryService.ImportRequest input, HttpServletRequest request) {
        return response(service.importLocal(user(request), input));
    }

    @ExceptionHandler(LibraryService.Problem.class)
    ResponseEntity<Map<String, Object>> problem(LibraryService.Problem problem) {
        String message = switch (problem.code) {
            case "FAVORITE_LIMIT" -> "즐겨찾기는 최대 100곳까지 저장할 수 있어요.";
            case "CATALOG_ITEM_NOT_FOUND" -> "현재 카탈로그에서 항목을 찾을 수 없어요.";
            default -> "개인 데이터 입력을 확인해 주세요.";
        };
        return ResponseEntity.status(problem.status).cacheControl(CacheControl.noStore())
                .body(Map.of("code", problem.code, "message", message, "errors", List.of()));
    }

    @ExceptionHandler(org.springframework.http.converter.HttpMessageNotReadableException.class)
    ResponseEntity<Map<String, Object>> malformed() {
        return ResponseEntity.badRequest().cacheControl(CacheControl.noStore())
                .body(Map.of("code", "INVALID_REQUEST", "message", "요청 형식을 확인해 주세요.", "errors", List.of()));
    }

    private String user(HttpServletRequest request) {
        return sessions.current(request).user().id();
    }

    private static String kind(HttpServletRequest request) {
        String pattern = request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE).toString();
        if (pattern.startsWith("/api/v1/me/favorites")) return "favorites";
        if (pattern.startsWith("/api/v1/me/history/menus")) return "recentMenus";
        if (pattern.startsWith("/api/v1/me/history/cafes")) return "recentCafes";
        return "viewed";
    }

    private static ResponseEntity<LibraryService.Library> response(LibraryService.Library library) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(library);
    }
}
