# Protocol: built client delivery, browser errors

Part of the [protocol](README.md): the section index and how to add one are there.

## 99. Sprint 5: compressed + cached built client (D12)

From [dice-extras](../specs/dice-extras.md#6-functional-requirements) FR-DICEX-52 (§6.1 table H; BL-21; OQ-DICEX-40 A, -41 A, #256) and [ADR-0052](../architecture/adr/0052-static-serving.md). **Built by `fix/static-compress`** (seams S11: `src/server/app.ts`, `vite.config.ts`). HTTP headers on the built client only; no intent, event, record, signal or WS change. Data side: [data model §77](../data-model/001-foundation.md#77-sprint-5-compressed--cached-built-client-d12).

| Route (`start` only; dev = Vite) | Answer | Source |
|---|---|---|
| `GET /assets/*` | `serveStatic({ root, precompressed: true, onFound })`: `Accept-Encoding` has `br` → the `.br` sibling, `Content-Encoding: br`; else `gzip` → `.gz`, `gzip`; else the plain file. `Vary: Accept-Encoding` and `Cache-Control: public, max-age=31536000, immutable` on every found file, plain ones too; a missing file → 404 without them. No `ETag` / `Last-Modified` | FR-DICEX-52 |
| `GET /`, `GET /p/*` | DM / player `index.html`, `Cache-Control: no-cache`, never compressed | FR-DICEX-52 |
| Build (`vite.config.ts` `precompress()`) | `writeBundle`: every `assets/*.js` / `*.css` ≥ 1,024 B gets `.br` (quality 11) and `.gz` (level 9) beside it; an in-memory build (`write: false`) writes none | FR-DICEX-52 |

- **Visibility:** the same files and headers for the DM and every player (public build output, no secrets). The asset store (`/api/assets/*`, §14) is unchanged.
- **Tests:** `src/server/static.test.ts` (`FR-DICEX-52 compressed chunk served`: br / gzip / none, `Vary` on a sibling-less file, 404 bare, HTML `no-cache`), `e2e/static-compress.e2e.ts` (`FR-DICEX-52 compressed build output`: siblings decompress to the same bytes, none under 1 KB, `dice3d` `.br` ≤ 140 KB, the e2e server's `dice3d` answer).
- **Measured** (this build): `dice3d` 632,343 B → 132,499 B br / 160,853 B gz.

## 216. Browser errors (fix/play-safety)

A crash in anyone's browser leaves one line in the server's output and in `play`'s log file (DM #489). No intent, event, record type or column; nothing is stored and nothing goes to other clients.

`POST /api/client-errors` `{client: "dm" | "player", where (≤ 80), message (≤ 500), stack? (≤ 4,000)}` → `204`. Strict: any other field, or a body over 32 KB → `400 invalid`.

| Rule | |
|---|---|
| Auth | `Bearer <DM secret>` or `Player <link token>`, as the compendium reads ([ADR-0046](../architecture/adr/0046-compendium-scope.md)); the campaign needn't be active. Neither or a wrong one → `401`; a locked DM login → `429` |
| Limit | 10 a minute per person (the DM, each player), in memory → `429 throttled` |
| Log line | One `error` line: role and player name (from the credential, not the body), client, `where`, message, stack. Line breaks become ` \| `; control and invisible characters go. The caller's credential, the DM secret, player links, link tokens and asset ids are replaced by `[hidden]` (`redact`, `@shared/client-errors/redact`, which `play`'s log file runs on every line too) |
| Client | `installErrorReports(client)` in both `main.tsx`: uncaught errors (`script`), unhandled rejections (`promise`) and every React error boundary through `reportClientError(error, where)` (`map`, `map layer <id>`, `window <kind>`, `sheet section <id>`, `chunk <name>`, `page`). Skips `ResizeObserver loop` and `Script error.`; the same message once a minute, 10 a minute in all; none after a `401`, a minute's pause after a `429` |

**Boundaries** (`@ui/features/play-shell/crash.tsx`): `MapBoundary` around the base layer in `PlayFrame` shows "The map stopped" (`ui-map-stopped`, `-reload`, `-reload-page`) while windows and launcher go on; `PageBoundary` in both `main.tsx` is the last resort (`ui-page-stopped`, `-reload`). react-konva draws a Stage's children in its own React root, whose errors no outer boundary sees: anything new inside a Stage goes in a `LayerGuard` (`canvas-layers.ts` wraps every registered layer), which reports the error and stops the map through `MapCrashContext`.

**Fixture:** bundle `map-crash-e2e` (= `overview-scenes`, e2e only).
