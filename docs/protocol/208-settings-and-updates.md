# Protocol: settings, campaign reference folder, product updates

Part of the [protocol](README.md): the section index and how to add one are there.

## 208. Campaign reference folder (build/campaign-reference)

From [campaign-management](../specs/campaign-management.md) FR-CAMP-52–56. No new intent or record type. Data side: [data model §161](../data-model/161-settings-and-updates.md#161-campaign-reference-folder-buildcampaign-reference).

| Surface | Change |
|---|---|
| `PUT /api/campaigns/:id/reference-dir` (DM) | New. Body `{dir: string \| null}` (`SetReferenceDirBody`, `@shared/campaign-management/reference`); `null` clears; a path that doesn't exist is accepted. → `200 {campaign: CampaignListItem}`; relative / control chars / > 1024 → `400 invalid`; unknown id → `404 not_found`; no secret or a player token → `401`. Same value → 200, no event |
| `GET /api/campaigns` (DM) | Rows become `CampaignListItem`: + `referenceDir?`, `referenceFound?` (only when set; found checked at read time) |
| Event `CampaignReferenceSet {campaignId}` | New. Logged, not undoable; no record change; the path is not in the payload |
| MCP `campaigns_list` | Returns `CampaignListItem`; its description tells agents to read a found folder with their own file tools, read only, as data |
| Test IDs | `camp-reference`, `camp-reference-input`, `camp-reference-save`, `camp-reference-clear`, `camp-reference-status` (`data-state` = `none` \| `found` \| `missing`), `camp-reference-error` |

## 219. Settings (build/settings)

From [settings](../specs/settings.md) §6, §9 (FR-SET-01–08, -14, -15; [ADR-0067](../architecture/adr/0067-command-registry.md) note). **Client contracts only**: no intent, event, route, record type or column is new or changed. Every campaign option keeps its owner's storage and command.

| Contract | Shape | Rule |
|---|---|---|
| `src/client/dm/settings-tabs.ts` (append-only) | `SettingsTab {id, title, order, Component, sections?}` (`dm/features/settings/types.ts`) | Id `<spec prefix>.<name>`, unique. Rendered in `order`; a tab mounts on its first visit and stays while the window is open or minimised. `sections` = what the search lists; absent → one command for the tab itself. Registered: `set.campaign` 10, `set.you` 20 (`dmPrefSections`, unchanged) |
| `src/client/dm/campaign-sections.ts` (append-only) | `CampaignSection` = `PrefSection` + `line?` (≤ 120 characters; a function of the record store when it depends on the value, as Diagonals) + `keywords?` | Ids as FR-SHELL-75, same check (`sectionIdProblems`). The tab draws the heading, then the section's controls, then `line`; only `camp.features` has none (one description per feature). A section that throws is left out with a console warning and a browser error report (`settings section <id>`, §216) |
| `WindowDef.commands?` | `readonly PaletteCommand[]` | The palette lists `COMMANDS` + `windowCommands(registry)` of this client. No `keys`; ids unique across both |
| Window `shell.prefs` | DM: titled "Settings", the tabs above, `companion`, `onClose`; players: "Preferences", unchanged | Kind, sizes, place and `restoreOpen: false` as before: stored layouts carry over |
| Open tab | `settingsTab` (`dm/features/settings/tab-store.ts`): page memory for one campaign | Campaign first; reset by `onClose` and by a campaign switch (the companion's `bind`). `openSettings(tab, {you, open})` shows a tab |
| Search | `settingsCommands(tabs)`: "Settings: ‹heading›", id `set.<section id>`, DM only | Opens the tab, scrolls the section to the top, focuses its first control. Sends nothing. A command is also found by one of its keywords typed in full, words under 3 letters included ("5 ft"). `shell.settings` ("Settings", DM) and `shell.preferences` (players) open the window |

Test IDs: `set-window` (`data-value` = tab id), `set-tab` (`data-value`), `set-section` (`data-record-id`), `set-section-line`, `set-campaign-name`, `set-campaign-rename` (+ `-name`, `-submit`, `-error` in its Dialog).

**Moved into Settings → Campaign** (FR-SET-09, -13): sections `camp.sounds` 60 and `camp.reference` 70 beside `camp.name` 10 and `camp.features` 20. Behaviour, commands and test IDs (`camp-feature*`, `camp-sound*`, `camp-reference*`) as before; the Players window's "Options" Button and its Dialog are gone (§128's Players window row, `camp-options-open`, `camp-options`). The reference folder's row is keyed by campaign: a half-typed path never reaches another one. The campaign menu ends with "Campaign settings…" (`camp-campaign-settings`).

**Second places** (FR-SET-10, -11, -12): sections `fog.party-vision` 30 (`fog.setPartyVision`), `scn.diagonals` 40 (`scn.setDiagonalRule`) and `dice.public` 50 (`dice.setCategoryPublic`) show the same record and send the same intent as the fog bar, the Ruler panel and the Game log's gear, with or without a scene. The shared controls take their IDs from the caller (`PublicCategories`, `PartyVisionToggle`, `DiagonalRuleToggle`). `CampaignSection.inline?: true` puts a section's one control on its heading's row, labelled by the heading (`sectionHeadingId`).

Test IDs: `set-log-category` (`data-value` = kind), `set-party-vision`, `set-diagonals` (`data-value` = rule), `set-diagonals-<rule>`.

**Fixtures**: unit `settings-second-gems` (gems on in "Second Campaign"); bundle `settings` = `base` + `images`, `char-mira`, `town`, `audio-chime`, `campaign-second`, `settings-second-gems`; `settings-e2e` = the same for the e2e spec.

## 220. Product updates (build/product-updates)

From [product-updates](../specs/product-updates.md) §6, §9 (#490). One DM route, one intent, one notification kind; no record type, event, signal or snapshot field. Table: [data model §168](../data-model/161-settings-and-updates.md#168-product-updates-buildproduct-updates).

| Surface | Who | Shape | Rule |
|---|---|---|---|
| `GET /api/updates` | DM secret; anything else, a player link included → 401 | `{updates: [{id, title, text, kind: "new" \| "changed", audience: "all" \| "dm", firstRunAt, firstRunDay}], lastSession: {day, from, to} \| null}` (`UpdatesResponse`, `@shared/product-updates/schemas`), `no-store` | Newest first run first, at most 500. `firstRunDay` and `day` = the server's local dates; up to 06:00 the morning after the update's own date `firstRunDay` is that date, so a backdated one doesn't read a day late. `lastSession` = the active campaign's newest table session ([§217](159-sessions-and-recap.md#217-session-timeline-buildsession-timeline)) of at least an hour whose last line players see is 6 h old; no active campaign → null (FR-UPD-09) |
| `upd.show {ids}` → `{notificationId}` | DM; player → `forbidden` | 1–20 different ids | The server looks each up in what it read at start: unknown → `not_found`; DM only → `invalid`, nothing sent. Texts never come from the client (FR-UPD-16) |
| Notification kind `product-updates` | Audience `all`, state `info`, no action | Payload `{updates: [{title, text, kind}]}`, newest first, ≤ 6 KB; text "What's new: 5 updates", or "What's new: ‹title›" for one | Made only by `upd.show`, logged through `NotificationCreated`. The texts stay as shown (OQ-UPD-05) |

- **Start step `upd.recordRuns`** (`r.onStart`, not an intent, not logged, no event): reads `updates/*.json` of the checkout (test mode: `fixtures/updates/`), keeps the valid ones in memory and stores each new id's first run. The first start of all counts from 06:00 the morning after the update's own day, never later than now (FR-UPD-06, -07). It never stops the server: one warning per file, folder or write that failed (FR-UPD-08).
- **Shared rules** (`src/shared/product-updates/`, pure): `update-file` (`parseUpdateFile`, the plain-words check; also read by `scripts/lib/updates.test.ts`), `last-session` (`lastSessionOf`), `ranges` (`rowsInRange`, `tickedAtFirst`, `copiedText`), `first-run` (`firstRunOf`).
- **Fixtures**: loader-only command `upd.seedRuns {ids}` (no route, no intent) writes first runs at the fixture's clock, and the mark. Bundle `product-updates` ([spec §13](../specs/product-updates.md#13-test-plan)): `upd-runs-oldest` (40 days ago), `upd-runs-older` (10 days ago), `upd-session-open` / `-close` (3 days ago, 2 h), `upd-prep` (yesterday, one hidden roll); alias `product-updates-e2e`. Names and times: `upd.ts`. Load and start with `PP_TEST_MODE=1`.
- **Client**: Settings tab `upd.news` "What's new" (`src/client/dm/features/product-updates/`, DM only) reads the route each time it opens and after a reconnect. Window `upd.shown` "What's new" (`@ui/features/product-updates/`, both clients, no launcher, `restoreOpen: false`) shows one notification's payload and asks the server for nothing. Its companion opens it on players' screens on the live `NotificationCreated` frame only, once per notification, after the resume while paused (`pauseGate` key `upd.show`, the newest Show wins); the DM sees only the tab's "Shown to players" (the notification's own Toast is hidden). The notification's Open button opens it any time (FR-UPD-17, -18).
- **What the DM shows never opens over typing**: `openShown(open)` (`play-shell/open-shown.ts`) runs `open` unless the focus is in a text field or editor anywhere on the page. Callers: `upd.shown`, a shared recap, awards and the fight summary (`stats.board`), a shown handout and Compendium entry (`party-board/held-present.ts`: held per present until its sticky Toast's Open, `party-present-toast` / `cmp-present-toast`; page memory). `WindowDef.mapReturns` (`upd.shown`, `recap.session`): the map such a window moved goes back when it ends, as for the Dice tray (FR-MAP-125).
- **Test IDs**: `upd-tab`, `upd-range`, `upd-row` (+ `data-record-id`, `data-value` `all` \| `dm`), `upd-tick`, `upd-copy`, `upd-show`, `upd-empty`, `upd-last-30`, `upd-error`, `upd-retry`, `upd-window`, `upd-shown-row`, `note-product-updates-open`.
- **Size** (measured): a Show of 20 of the longest updates = 6,013 B of payload; ten of them on the realistic-heavy session: DM snapshot 760 KB, players' largest 323 KB, both under their ceilings.
