# RSL26 check: signals and book (plan)

Status: final after review round 3, awaiting approval · Reviewer: fresh Claude agent (read-only), in place of Codex/Gemini · Log: [2026-12-04-rsl26-check-review-log.md](2026-12-04-rsl26-check-review-log.md)

## Core
- Check that RSL26 makes the right buy/sell decisions: data → RSL/ranking → buy slots → exits → book/P&L → RSL alerts.
- Two independent proofs:
  - **(a) formula:** own code on the app's cached bars, all members, exact.
  - **(b) data:** fresh Yahoo vs the cache for a sample, with a stated tolerance.
- Output: a findings report with P0–P3, file:line and the smallest fix. No fixes in this pass.
- Fully isolated copy:
  - data **and** price cache;
  - notifications stripped;
  - the real `data/` and the real sqlite verified unchanged by hash before and after.

## Deepened task
Check RSL26 the way a quant reviewer would before trusting it with money. Do the signals match the rules (Levy RSL over 26 weekly closes, rank window N, exits per universe)? Do they use the right price basis (Friday close vs live, per universe, holidays, EU FX)? Is the cached price history clean (splits, stale series)? Do book and P&L add up (partial sales, fees, currency)? Do screen and alerts raise the same signals where they are meant to? Every check is backed by numbers computed outside the app code.

## Deepening
1. **What a professional adds.**
   - *Depth:*
     - independent recompute;
     - every exit path with its boundaries (rank = rankTop, rank missing, RSL = benchmark, stop hit exactly, holiday Friday, buy after the cut-off);
     - cache integrity (splits, stale benchmarks);
     - currency on P&L;
     - per-universe settings and cut-off dates;
     - screen vs alerts.
   - *Scope, not taken:* survivorship of the universe lists, RSLBT backtest parity.
2. **Raw sources.**
   - The Yahoo chart API (`close` is already split-adjusted, used as delivered; `events=split` to confirm splits).
   - The copy's `ohlcv.sqlite` (read-only for proof a).
   - `rsl-watchlist.json`, `settings.json`.
   - The strategy docs `D:\daten\Grokki\strategies\RSL26_*.md`.
3. **Methods/tools.**
   - Standalone Node scripts in `C:\Users\tho\AppData\Local\Temp\claude\d8f44ea4ef12c806\db67eeb9-bd68-4de3-8c11-df896dec8669\scratchpad\rslcheck\`, which import no app code:
     - `recompute.mjs`: weeks keyed Monday-based, Levy = last weekly close / mean of the last 26, ranks;
     - `yahoo-diff.mjs`: sample closes vs cache;
     - `split-scan.mjs`: one-day jumps that match a split ratio.
   - Crafted positions and bars to call the pure functions at the boundaries.
   - The existing tests.
4. **Proof besides the authors.**
   - Proof (a) shares no code with `lib/`.
   - Proof (b) uses another data path (Yahoo now vs cache).
   - Alerts vs screen are two code paths.
   - Spot checks on the Yahoo website for two tickers.

## Goal and non-goals
- **Goal:** findings list for decision-relevant correctness of RSL26 signals and book, with evidence and the smallest fix.
- **Non-goals:** fixing; UI texts and layout (reason texts only as far as signals depend on them); RSLBT/walk-forward parity; survivorship; performance.

## Decisions
| # | Decision | Chosen | Why |
|---|---|---|---|
| D1 | Scope | Signals + book (incl. alert parity) | User, 2026-12-04 |
| D2 | Proof | (a) formula on cached bars, exact; (b) data, fresh Yahoo vs cache, tolerance 1e-4 relative on closes | User; review #2 |
| D3 | Result | Report; fixes later after OK | User |
| D4 | Reviewer | Fresh Claude agent, read-only | User |
| D5 | Isolation | `QT_DATA_DIR` = copy; `QT_OHLCV_PATH` = the copy's sqlite; `tools.NOTIFY` **and `tools.SEC.contact`** removed in the copy. Hash of **all of `data/**`** before and after. The user's own terminal (PID 432272) keeps running on the real data, so changes there are expected: every changed real file is listed and attributed (user terminal / Seafile / check) instead of failing blindly. A write by the check process = check failed. | Review R1 #1, R2 #1, #2 |
| D6 | API basis for comparisons | `GET /api/fn/rsl26?universe=<U>&basis=FRI` **without** `rankLive` (the same basis as the alerts); the screen's live-rank buy proposals are assessed separately | Review #4 |

## Assumptions
- A1: The rules are those in the code comments and the strategy docs; there is no single spec. Disagreement is a finding.
- A2: Yahoo is reachable for the proof-(b) sample (~25 tickers incl. ≥1 recently split ticker). Proof (a) needs no network.
- A3: The real book has 5 open positions, all SPX. Leads L1, L2 and L4 have no current impact and are shown with **crafted positions in the copy**: one HDAX non-EUR stock, one SXXP stock, one SPX stock outside the active tab. All of them are without a `byUniverse` entry.

## Current state (evidence)
- **Levy RSL.** Last weekly close / mean of the last 26, including the latest (partial) week; Monday-keyed weeks ([grokki-math.js:3-15](../lib/fn/grokki-math.js#L3-L15)).
- **Ranking.** `rankingScore` covers RSL26/RSL39/MOM52_4 ([grokki-math.js:180-207](../lib/fn/grokki-math.js#L180-L207)).
- **Exit defaults** ([grokki-math.js:62-70](../lib/fn/grokki-math.js#L62-L70)):

  | Universe | Exit mode | rankTop |
  |---|---|---|
  | SPX | RANK | 25 |
  | NDX | CONFIRM | 50 |
  | DAX | OFF | 25 |
  | HDAX | RANK | 10 |
  | SXXP | OFF | 25 |

  Browser presets: `UNI_PRESETS` ([grokki.js:72-80](../public/js/fn/grokki.js#L72-L80)). Server: `UNIVERSE_PRESETS` ([tool-settings.js:29](../lib/tool-settings.js#L29)), unused by the alerts.
- **Exits.**
  - `evaluatePositionBook` combines the RRG/rank/RS exit with the trailing stop; the stop counts only without another hint ([grokki-math.js:1043-1103](../lib/fn/grokki-math.js#L1043-L1103)).
  - The trailing stop runs on **weekly** closes, including the partial week in LIVE ([grokki-math.js:976-990](../lib/fn/grokki-math.js#L976-L990)).
  - A missing rank is handled differently by situation: in the switch week it counts as outside the rank protection ([grokki-math.js:104](../lib/fn/grokki-math.js#L104)); in the ongoing weakness phase it needs `rank != null` ([grokki-math.js:910](../lib/fn/grokki-math.js#L910), [grokki-math.js:922](../lib/fn/grokki-math.js#L922)).
- **Basis.**
  - With `rankLive=1` (sent only by the screen, [grokki.js:680](../public/js/fn/grokki.js#L680)), the ranking and P&L are live and only the holdings' exit signals use the Friday cut-off.
  - Without `rankLive` (the API, the alerts), everything uses the cut-off ([rsl26.js:297-340](../lib/fn/rsl26.js#L297-L340)).
  - The cut-off comes from the **active tab's** universe (`fridayBasis(u.key)`, [rsl26.js:309](../lib/fn/rsl26.js#L309)) and is applied to all histories, including other universes' positions ([rsl26.js:320](../lib/fn/rsl26.js#L320)).
- **Lead L1 (real defect, screen only).** Other-universe positions are ranked among themselves; that rank feeds the RANK exit with rankTop 25 ([rsl26.js:157-175](../lib/fn/rsl26.js#L157-L175)). They also use `rrgExitDefaults`, RSL26, `confirmWeeks` 1 and the active tab's trail/rsExit instead of their own settings ([rsl26.js:140-175](../lib/fn/rsl26.js#L140-L175)). The alerts scan each universe separately and are not affected.
- **Lead L2 (EU currency).**
  - EU series are converted to EUR ([grokki-eu.js:29](../lib/fn/grokki-eu.js#L29)), and `UNI_CUR` labels HDAX/SXXP as EUR ([rsl-pnl.js:2](../public/js/fn/rsl-pnl.js#L2)).
  - Quick-buy from the ranking fills in the EUR price ([grokki.js:1107](../public/js/fn/grokki.js#L1107)), but manual buy/sell prices are free ([grokki.js:879](../public/js/fn/grokki.js#L879)).
  - The trailing-stop peak includes `buyPrice` ([grokki-math.js:984](../lib/fn/grokki-math.js#L984)).
- **Lead L4 (alerts settings).**
  - The alerts use `settings.byUniverse[u]`, else the global RSL26 settings ([status-alerts.js:296](../lib/status-alerts.js#L296)). Today `byUniverse` holds only SPX.
  - So a first HDAX/SXXP position would be alerted with SPX settings, not with the preset (HDAX MOM52_4/rsExit 0, SXXP OFF/trailLock 0).
  - The presets are defined on the server too (`UNIVERSE_PRESETS`, [tool-settings.js:29](../lib/tool-settings.js#L29)) but unused by the alerts. That points to the smallest fix later.
  - The form itself saves on every run ([grokki.js:722](../public/js/fn/grokki.js#L722)).
- **Lead L5 (partial sale fee).** The closed part copies the position (`{...target}`, [rsl-watchlist.js:341](../lib/rsl-watchlist.js#L341)). `pnlRow` charges the buy fee on the closed part (2 × fee) **and** again on the open remainder ([rsl-pnl.js:15](../public/js/fn/rsl-pnl.js#L15), [rsl-pnl.js:18](../public/js/fn/rsl-pnl.js#L18)).
- **P&L code.** Client [rsl-pnl.js](../public/js/fn/rsl-pnl.js), server [lib/fn/rslpnl.js](../lib/fn/rslpnl.js).
- **Price cache.**
  - The price cache [ohlcv-cache.js:9](../lib/ohlcv-cache.js#L9) ignores `QT_DATA_DIR` and refreshes incrementally (`mergeBars`/`needsRefresh`, [ohlcv-cache.js:111-118](../lib/ohlcv-cache.js#L111-L118), [ohlcv-cache.js:211-225](../lib/ohlcv-cache.js#L211-L225)). Bars stored before a split may stay unadjusted; to verify in S1.
  - The cached `^GDAXI` ends 2026-11-13.
- **Reason texts.** The exit reasons are hard-coded German on the server and never translated, so the regexes in [grokki.js:396-409](../public/js/fn/grokki.js#L396-L409) and [grokki-math.js:159-173](../lib/fn/grokki-math.js#L159-L173) still match. The alerts carry `exitShort` ([status-alerts.js:306](../lib/status-alerts.js#L306)). L3 is reduced to one grep.
- **Tests.** 11 files: `test/rsl-*.test.js`, `test/grokki*.test.js`, `test/status-alerts.test.js`. The RSL part has 110 tests, all passing. `npm test` runs `scripts/test.js`.
- **Isolation gap found.** The earlier scratch servers of this session ran without `QT_OHLCV_PATH` and so refreshed the real price cache. They had no notification settings, so no mail was sent.

## Steps (slices)
- **S0 Setup and isolation.**
  - Hash and mtime of all of `data/**`, including `cache/**`.
  - Copy `data/` to `…\scratchpad\rslcheck\data` **without `*.sqlite*`**.
  - Snapshot `ohlcv.sqlite` and `events.sqlite` with `VACUUM INTO` over a **read-only** `node:sqlite` connection (Node 24) into targets that don't exist yet, so the WAL content is included and the real DB is not written.
  - Assert there is no `-wal`/`-shm` next to the copies.
  - In the copy's `settings.json`, delete `tools.NOTIFY` and `tools.SEC.contact`. Without the contact, SEC requests go out under the generic name; M&A flags come from the 180-day cache or stay empty, which is acceptable.
  - Parse the file again and assert:
    - `tools.RSL26` with `byUniverse.SPX` is present;
    - `NOTIFY` and `SEC.contact` are gone.

    (`store.read` swallows parse errors, [store.js:12-19](../lib/store.js#L12-L19).)
  - **Canaries** (read-only, real files), recorded:
    - `meta.last_fetch` and the newest bar in the real sqlite for `^GDAXI`, the crafted HDAX/SXXP tickers, the split ticker and their FX pairs (`EURxxx=X`);
    - the crafted tickers' entries in the real `cache/ma-edgar.json`.
  - After the first API call, confirm the server's DB path from the process (the copy's sqlite mtime moves; `ohlcvCache.path` in the answer is a fixed string, [rsl26.js:467](../lib/fn/rsl26.js#L467)).
  - Do not stop the user's terminal; make sure no earlier scratch server of this session is running.
  - Add the crafted positions (A3) to the copy's book.
  - Start the server with `QT_DATA_DIR` and `QT_OHLCV_PATH` on the copy, port 4135, `AMBER_UPDATE_CHECK=0`, `QT_NO_OPEN=1`.
  - Fix the proof-(b) sample: 10 SPX tickers (5 top, 5 random) + open positions + benchmarks + ≥1 recently split ticker.
- **S1 Data and cache integrity.**
  - `split-scan.mjs` over all cached SPX, crafted and holding series: one-day jumps that match a split ratio, confirmed via Yahoo `events=split`.
  - Stale series: last bar older than 14 days, e.g. `^GDAXI`.
  - Proof (b) for the sample, listing every difference over 1e-4.
  - Week building in LIVE (partial week) vs FRI (cut at `asOf`); holiday Friday (`weekCloseAsOf`); EU repair/FX.
- **S2 RSL and ranking, proof (a).**
  - `recompute.mjs` reads the copy's sqlite read-only for **all** SPX members, cut at the API's `weekClose.asOf`. Like the app, it drops bars with `close` or `open` ≤ 0 ([grokki-data.js:65](../lib/fn/grokki-data.js#L65)). It ranks only the members the API ranked (`coverage`, `errors`; stale > 14 days and timeouts, [grokki-data.js:67](../lib/fn/grokki-data.js#L67), [grokki-data.js:88](../lib/fn/grokki-data.js#L88)) and lists the excluded ones separately.
  - Compare with `GET /api/fn/rsl26?universe=SPX&basis=FRI`: RSL to 1e-9 relative, ranks exactly.
  - Ties; members with fewer than 26 weeks; RSL39/MOM52_4 for 3 tickers.
- **S3 Buy slots.**
  - `buySlotCandidates` against the recomputed ranking: N, held per universe, held in another universe, M&A skip, trail-lock window.
  - Crafted boundary rows.
  - Assess separately that the screen proposes buys on live ranks while the alerts use Friday ranks: report as a decision question, not a defect.
- **S4 Exits.**
  - Each mode (OFF, DIRECT, DIRECT+RSL, CONFIRM, RANK) at the rankTop boundary; **rank missing** (switch week vs ongoing weakness); RS < benchmark; `confirmWeeks`.
  - Trailing stop on weekly closes: peak after the buy, `buyPrice` in the peak, exact hit.
  - FRI vs LIVE; buy after the cut-off.
  - **One cut-off for all universes:** the API has no `now` parameter, so show it in two steps.
    1. Call `weekCloseAsOf(dates, now, 'HDAX')` and `weekCloseAsOf(dates, now, 'SPX')` ([rsl-weekclose.js:52](../lib/fn/rsl-weekclose.js#L52)) with a fixed Friday 21:00 CET.
    2. Apply `cutHistory` ([rsl26.js:27](../lib/fn/rsl26.js#L27)) to crafted SPX bars that include an intraday Friday bar.

    If the run falls in the real window (Friday 18:00–22:30 CET), confirm it live as well.
  - L1: call `GET /api/fn/rsl26?universe=HDAX&basis=FRI` and read the crafted **SPX** position from that answer.
- **S5 Book and P&L.**
  - Buy, sell, **partial sale (L5 fee)**, fractional qty, fees, closed P&L, reopen.
  - Recompute by hand against `rsl-pnl.js` and `lib/fn/rslpnl.js`.
  - L2 with the crafted non-EUR HDAX stock (manual price vs EUR series; trailing peak).
  - Rank at entry (`entryWeekClose`).
- **S6 Alerts.**
  - Run the RSL status-provider snapshot as a **node script** on the copy (env as in S0, no server tick, no deliver).
  - Compare with `GET /api/fn/rsl26?universe=<U>&basis=FRI` per universe: signals and buy candidates.
  - L4 with the crafted HDAX/SXXP positions without `byUniverse`.
  - L3: one grep showing the reason texts are untranslated.
- **S7 Report and isolation check.**
  - Repeat the hashes of all of `data/**`; list every changed file and its probable writer (user terminal / Seafile).
  - Re-read the canaries from S0: **any change = leak = check failed**. This is the actual isolation test; the hash list is information.
  - Write `tasks/2026-12-04-rsl26-check-findings.md`: P0–P3, file:line, reproduction, smallest fix.
  - Clean up server, Chrome and scratch.

## Project rules touched
- Real `data/` and the real price cache untouched (D5, verified in S7).
- No mail/Telegram (NOTIFY removed in the copy; the alerts run as a script without deliver; status-alerts starts no timer on import, the tick is only started by [server.js:807](../server.js#L807)).
- No user email in requests (SEC contact removed in the copy).
- No push.
- Cleanup afterwards.
- No user email in requests.
- Plan, log and report as one local commit at the end.

## Tests and checks
- `npm test` (`scripts/test.js`): green except the known failure "the API still only answers to this computer".
- `node --test test/rsl-*.test.js test/grokki*.test.js test/status-alerts.test.js`
- The scripts in `…\scratchpad\rslcheck\` print one pass/fail line per item and an exit code ≠ 0 on any mismatch.
- Crafted cases as throwaway node scripts in the same folder; the later fixes add real tests.

## How we know it is right
| Claim | Proof | Independent of the app code? |
|---|---|---|
| RSL/ranks computed correctly | (a) `recompute.mjs` on cached bars, all SPX members: RSL 1e-9, ranks exact | yes |
| Cache matches the market | (b) fresh Yahoo vs cache, sample, 1e-4, every difference listed | yes (other data path) |
| No split damage | `split-scan.mjs` + Yahoo `events=split` | yes |
| Exits as specified | Crafted bars and positions per mode and boundary | partly (rules from docs) |
| P&L correct | Manual recompute from the book JSON, incl. a partial sale | yes |
| Alerts = screen where intended | Snapshot script vs API `basis=FRI`, per universe | yes (two code paths) |
| Real data untouched | Hash + mtime before/after | yes |

## Risks
- Yahoo rate limits: proof (b) only for the sample; proof (a) is offline.
- Market moves during the run: all comparisons on `basis=FRI`.
- A refresh of the copy's cache during the run changes proof (a): run S2 directly after one API call and take `weekClose.asOf` from that answer.

## Blockers and residual risks
none

## Open points
- Exact sample tickers and the split ticker: fixed in S0.
