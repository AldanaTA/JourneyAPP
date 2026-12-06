package com.journey.api_rest_v1.controller;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.journey.api_rest_v1.service.campaign.ContentAccess;

import com.journey.api_rest_v1.dto.rules.RuleBookDto;
import com.journey.api_rest_v1.dto.rules.RuleChapterDto;
import com.journey.api_rest_v1.dto.rules.RuleSearchResultDto;
import com.journey.api_rest_v1.service.RuleService;

/**
 * Read-only REST endpoints for rules under {@code /api/v1/rules}: books (tables of contents), whole chapters
 * ready to render, and full-text search. Rules are written by the rules importer for now.
 */
@RestController
@RequestMapping("/api/v1/rules")
public class RuleController {

    private final RuleService ruleService;

    /** Wires the rule service. */
    private final ContentAccess contentAccess;

    public RuleController(RuleService ruleService, ContentAccess contentAccess) {
        this.contentAccess = contentAccess;
        this.ruleService = ruleService;
    }

    /** Returns every book the caller may read with its chapters in reading order (no paid books they do not own). */
    @GetMapping("/books")
    public ResponseEntity<List<RuleBookDto>> getBooks() {
        // The list is cached for everyone; leave out the books (and chapters) this caller may not read.
        Set<UUID> hiddenBooks = contentAccess.unreadableBookEntries(ContentAccess.Kind.BOOK);
        Set<UUID> hiddenChapters = contentAccess.unreadableBookEntries(ContentAccess.Kind.CHAPTER);
        List<RuleBookDto> books = ruleService.getBooks().stream()
                .filter(book -> !hiddenBooks.contains(UUID.fromString(book.id())))
                .map(book -> withoutChapters(book, hiddenChapters))
                .toList();
        return new ResponseEntity<>(books, HttpStatus.OK);
    }

    /** Returns one book with its chapters in reading order. */
    @GetMapping("/books/{id}")
    public ResponseEntity<RuleBookDto> getBookById(@PathVariable String id) {
        contentAccess.requireReadable(ContentAccess.Kind.BOOK, id);
        return new ResponseEntity<>(withoutChapters(ruleService.getBookById(id),
                contentAccess.unreadableBookEntries(ContentAccess.Kind.CHAPTER)), HttpStatus.OK);
    }

    /** Returns a chapter's sections plus the entities and images they reference. */
    @GetMapping("/chapters/{id}")
    public ResponseEntity<RuleChapterDto> getChapterById(@PathVariable String id) {
        contentAccess.requireReadable(ContentAccess.Kind.CHAPTER, id);
        RuleChapterDto c = ruleService.getChapterById(id);
        // A chapter is cached for everyone: leave out linked content from paid books this caller does not own (the
        // link then shows as missing, as for deleted content).
        return new ResponseEntity<>(new RuleChapterDto(c.id(), c.title(), c.number(), c.description(),
                c.contentSourceName(), c.sections(),
                readable(c.traits(), ContentAccess.Kind.TRAIT), readable(c.powers(), ContentAccess.Kind.POWER),
                readable(c.items(), ContentAccess.Kind.ITEM), readable(c.races(), ContentAccess.Kind.RACE),
                readable(c.jobs(), ContentAccess.Kind.JOB), readable(c.creatures(), ContentAccess.Kind.CREATURE),
                c.assets()), HttpStatus.OK);
    }

    private static RuleBookDto withoutChapters(RuleBookDto book, Set<UUID> hidden) {
        if (hidden.isEmpty() || book.chapters() == null) return book;
        return new RuleBookDto(book.id(), book.title(), book.description(), book.contentSourceName(),
                book.chapters().stream().filter(ch -> !hidden.contains(UUID.fromString(ch.id()))).toList());
    }

    /** The entries of a chapter's linked content that the caller may read. */
    private <T> Map<String, T> readable(Map<String, T> linked, ContentAccess.Kind kind) {
        if (linked == null || linked.isEmpty()) return linked;
        Set<UUID> hidden = contentAccess.unreadableBookEntries(kind);
        if (hidden.isEmpty()) return linked;
        Map<String, T> result = new LinkedHashMap<>(linked);
        result.keySet().removeIf(id -> hidden.contains(UUID.fromString(id)));
        return result;
    }

    /** Searches rules text (web-search syntax), optionally within one book; best matches first. */
    @GetMapping("/search")
    public ResponseEntity<List<RuleSearchResultDto>> search(
        @RequestParam("q") String query,
        @RequestParam(required = false) String bookId,
        @RequestParam(defaultValue = "20") int limit) {
        return new ResponseEntity<>(ruleService.search(query, bookId, limit), HttpStatus.OK);
    }
}
