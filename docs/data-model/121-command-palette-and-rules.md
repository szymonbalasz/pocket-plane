# Data model: command palette, shortcuts, rules quick reference

Part of the [data model](README.md): the section index and how to add one are there.

## 121. Sprint 9: command palette and keyboard shortcuts (SP1)

From [play-shell](../specs/play-shell.md#8-data-model) §8 sprint 9 (FR-SHELL-184, -193, -194; [ADR-0067](../architecture/adr/0067-command-registry.md)). **Built by `build/sp-palette`**: no table, column or record type. Protocol side: [protocol §152](../protocol/152-command-palette-and-rules.md#152-sprint-9-command-palette-and-keyboard-shortcuts-sp1).

| Field / store | Rule | Source |
|---|---|---|
| Palette command / search provider *(client code)* | registry entries in `commands.ts` (append-only); never sent or stored | FR-SHELL-184, -199 |
| Recent picks | browser `localStorage` `pp.palette.v1.<campaignId>.<dm \| playerId>` = JSON array of row keys (`c:<command id>`, `w:<window kind>`, `i:<provider>:<record id>`), newest first, ≤ 8 (zod `RecentPicks`: longer lists cut, duplicates dropped; junk → none + one warning); keys that no longer resolve are dropped when shown; compendium rows are never recorded; never sent | FR-SHELL-194 |
| Keyboard setting | browser `localStorage` `pp.keys.v1` = `{singleKey: boolean}` (zod strict; missing / junk → `{singleKey: true}`); device-wide (no campaign in the key); never sent | FR-SHELL-193 |
| Palette UI | page memory: open, input, sheet open; the highlighted row; the element focused before it opened | FR-SHELL-180 |

- **Derived:** palette rows and ranks (client, per keystroke); the sheet's rows (from the registry and `when`).
- **Persisted runtime state:** the two browser keys above.

## 126. Sprint 9: rules quick reference (SP2)

From [compendium](../specs/compendium.md#8-data-model) §8 / §8.1 sprint 9 (#338, #339). **Built by `build/sp-rules`**: no new table, column or record type. Protocol side: [protocol §158](../protocol/152-command-palette-and-rules.md#158-sprint-9-rules-quick-reference-sp2).

| Field / store | Change | Rule | Source |
|---|---|---|---|
| `compendium_entry.kind` | + `rule` | text enum with no CHECK: `drizzle-kit push` changes nothing (schema test) | FR-CMP-59 |
| `rule` facets / body | `{chapter, section, order}` / `{text}` | chapter ≤ 40 (Open5e `parent`; homebrew "House rules"), section ≤ 60 (homebrew free text, may be empty), order 0–999 (card position; homebrew 0); text markdown-lite; entry ≤ 32 KB; `sourceKey` `rule/<section-slug>/<card-slug>` | FR-CMP-59, -61, -67 |
| `compendium_source.counts` | + `rule` | a source imported before sprint 9 has no `rule` count (read as a partial record) | FR-CMP-59 |
| Bundled `srd-5.1` | + `sections.json` | 21 `wotc-srd` sections (`RULES_SECTIONS` + `RULES_EXTRA`) → 160 cards; `version` changes (new file + `ADAPTER_VERSION` 4) | FR-CMP-60 |
| Pins *(browser `localStorage`)* | `pp.rules.pins.v1.<campaignId>` | JSON array ≤ 30 entry ids, oldest dropped past 30, unknown / 404 ids dropped; never sent | FR-CMP-66 |
| Open cards, page, search *(client memory)* | per page load | which cards are open per page, the shown page, the search text, an `openRules` target | FR-CMP-66, -69 |

- **Derived:** pages (`@shared/compendium/rules-pages.ts`, code), the page index and page bodies (REST, per request: the best-ranked visible entry per page key), the rules ETag (source version, role, homebrew-rule version `count:newest updatedAt`, body hash).
- **Fixtures:** `cmp-rules-mini`, `cmp-rule-house`; bundles `sp-rules`, `sp-rules-e2e`; `session-sim-13` + `cmp-rules-mini`.
- **Persisted runtime state:** rule rows (imported: global; house rules: per campaign) in `compendium_entry`.
- **CON-44:** 0 B.
