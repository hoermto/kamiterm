# Review log: RSL26 check plan

Plan: [2026-12-04-rsl26-check-plan.md](2026-12-04-rsl26-check-plan.md)
Reviewer set: one fresh Claude agent (general-purpose, read-only by instruction), standing in for Codex/Gemini at the user's request.

## Round 1

- **Verdict:** sound with fixes.
- **Note:** the reviewer ran the RSL tests, 10 files and 110 tests, all passing.
- **Checked against the code before integrating:**
  - `ohlcv-cache.js:9`;
  - NOTIFY SMTP set in the real `settings.json`;
  - `rankLive` at `grokki.js:680`;
  - `UNI_PRESETS` at `grokki.js:72`;
  - `rsl-pnl.js` fees;
  - `grokki-math.js:104` vs `910`/`922`.

| # | Sev | Finding | Disposition | Change |
|---|---|---|---|---|
| 1 | P1 | Copy not isolated: price cache ignores `QT_DATA_DIR` (ohlcv-cache.js:9); copied NOTIFY would mail (server.js:202-205) | accepted | D5, S0, S6 as script, S7 hash check; isolation gap of earlier scratch servers recorded |
| 2 | P1 | Ranks need all SPX members; 1e-9 impossible vs fresh Yahoo | accepted | Proof split: (a) cache all members, exact; (b) Yahoo sample, 1e-4 |
| 3 | P1 | Yahoo `close` already split-adjusted; cache may keep pre-split bars; sample unlikely to contain a split | accepted | `split-scan.mjs`, `events=split`, forced split ticker |
| 4 | P1 | Basis: live ranking only with `rankLive` (screen); API/alerts rank on the cut-off | accepted | D6 exact calls; live-rank buys as decision question in S3 |
| 5 | P2 | L4 cause wrong; real gaps: presets client-only, `byUniverse` fallback to global; other-tab positions use defaults | accepted | L4 rewritten; crafted HDAX/SXXP positions |
| 6 | P2 | L1 real, screen only; no current impact (5 SPX positions) | accepted | A3 crafted positions; L1 marked real |
| 7 | P2 | Rank missing handled two ways (grokki-math.js:104 vs 910/922) | accepted | S4 "rank missing" |
| 8 | P2 | One cut-off for all universes (rsl26.js:309, 320) | accepted | S4 cut-off across universes |
| 9 | P2 | P&L lives in rsl-pnl.js / lib/fn/rslpnl.js; L2 partly mitigated; partial sale charges the buy fee twice | accepted | S5 paths, L2 refined, lead L5 |
| 10 | P3 | Trailing stop not unknown (weekly); `exitShort` line 306; L3 low value | accepted | Current state corrected, L3 reduced to one grep |
| 11 | P3 | Add status-alerts.test.js; `npm test` = scripts/test.js; full script path; `^GDAXI` stale | accepted | Tests/checks, paths, cache note |

**Scope ideas (not taken):**
- Evaluate other-universe positions via the per-universe scan.
- A cache-integrity check in `npm run doctor`.

## Round 2 (confirmation)

- **Verdict:** sound with fixes.
- **Confirmed by the reviewer:**
  - all 11 round-1 fixes are reflected;
  - the file:line references in "Current state" are correct;
  - the status provider can run as a standalone script without deliver (no timer on import).
- **Checked against the code before integrating:**
  - `tools.SEC.contact` is set in the real `settings.json` (value not read);
  - PID 432272 = the user's own `server.js` on the real data;
  - the price cache uses `node:sqlite` in WAL mode.

| # | Sev | Finding | Disposition | Change |
|---|---|---|---|---|
| 1 | P1 | Copy would send the user's email to SEC: M&A check uses `secHeaders()` with `tools.SEC.contact` (ma-edgar.js:7,102; sec-contact.js:23-26) | accepted | D5 / S0: contact removed in the copy |
| 2 | P1 | Plain file copy loses WAL bars; real `data/` changes anyway (user terminal, Seafile); hash scope too narrow | accepted | `VACUUM INTO` over a read-only connection; hash of `data/**`; changes listed and attributed, user terminal not stopped |
| 3 | P2 | Cut-off "via `now`" not runnable through the API | accepted | S4: `weekCloseAsOf` + `cutHistory` with fixed Friday 21:00 CET; live if in the window |
| 4 | P2 | Proof (a) ignores the app's bar filters and stale/timeout exclusions (grokki-data.js:65,67,88) | accepted | S2: same filters, only ranked members, excluded ones listed |
| 5 | P3 | L1 needs a stated tab | accepted | S4: HDAX call, read the SPX position |


## Round 3 (final confirmation, P1s from round 2 only)

- **Verdict:** sound with fixes. Both round-2 P1s are resolved.
- **SEC contact:** every request goes through `secHeaders()` → `getContact()` → `QT_DATA_DIR/settings.json`; there is no env fallback.
- **`VACUUM INTO`:** feasible read-only on Node 24 and consistent with the WAL.
- **Checked against the code before integrating:** `UNIVERSE_PRESETS` at `tool-settings.js:29` (no other use); fixed path string at `rsl26.js:467`.

| # | Sev | Finding | Disposition | Change |
|---|---|---|---|---|
| 1 | P2 | File copy of `data/` brings stale `-wal`/`-shm` next to the vacuumed DB | accepted | S0: copy without `*.sqlite*`, fresh targets, assert no `-wal`/`-shm` |
| 2 | P2 | "Change only the check could cause" not testable: same files as the user terminal; `ohlcvCache.path` is a fixed string (rsl26.js:467) | accepted | Canaries (`meta.last_fetch`/newest bar of check-only tickers, ma-edgar entries); DB path confirmed from the process |
| 3 | P3 | A broken settings.json edit fails silently (store.js:12-19) | accepted | S0: re-parse and assert |
| — | fact | Presets also exist on the server (`UNIVERSE_PRESETS`, tool-settings.js:29), unused by the alerts | accepted | L4 / Current state corrected |

**Result:** after three rounds (the ceiling), no P0/P1 is open; there are no blockers. Open P2/P3: none.
