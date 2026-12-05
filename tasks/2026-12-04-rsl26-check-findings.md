# RSL26 check: findings (2026-12-04)

Plan: [2026-12-04-rsl26-check-plan.md](2026-12-04-rsl26-check-plan.md) · Review log: [2026-12-04-rsl26-check-review-log.md](2026-12-04-rsl26-check-review-log.md)

**Basis.**
- Week close 2026-11-27 for SPX/NDX and 2026-12-04 for HDAX/SXXP (run on Friday 21:30–22:00 CET).
- The check ran on an isolated copy of `data/`: own price and event cache, no notifications, no SEC contact.
- Book: your 5 SPX positions plus three test positions in the copy:
  - `SY1.DE` HDAX;
  - `NESN.SW` SXXP, buy price entered in CHF;
  - `PTC` SPX, bought 2026-12-02, after the cut-off.

## Summary

The core works, proven independently of the app code:
- data, RSL formula and all three rankings;
- buy-slot logic;
- trailing stop;
- RS exit;
- rank at entry;
- P&L of your real positions;
- alert and screen parity for SPX.

The defects sit in the edges between universes and in the book:

| # | Sev | Finding | Affects you today? |
|---|---|---|---|
| F1 | P1 | The screen shows other sell signals for positions outside the open universe tab | **Yes:** the HAS sell signal disappears when the HDAX or SXXP tab is open |
| F2 | P1 | Alerts for HDAX/SXXP use the global (SPX) settings instead of the universe preset | No (no EU positions yet); wrong as soon as there is one |
| F3 | P2 | One week-close cut-off (that of the open tab) is used for all universes | Friday 17:30–22:30 CET with an EU tab open |
| F4 | P2 | European positions: price series in EUR, a manually entered buy price in local currency → wrong P&L and stop | No |
| F5 | P2 | A missing rank stops the RANK exit after the switch week | No |
| F6 | P3 | A partial sale counts the buy fee twice | No (no partial sale in the book) |
| D1 | decision | Buy alerts propose stocks already held in another universe | — |
| D2 | decision | The screen proposes buys on live ranks, the alerts on Friday-close ranks | — |

**Note on your book:** HAS (SPX) currently has a real sell signal. It is rank 59 > 25 with RRG "Weakening" since 2026-11-13. Screen and alerts agree.

## Findings

### F1 · P1 · Positions outside the open tab get a wrong rank and other exit settings (screen only)

**Evidence.** [rsl26.js:157-175](../lib/fn/rsl26.js#L157-L175):
- For every universe other than the scanned one, open positions are ranked **only among themselves** (rank 1…k).
- That rank feeds `evaluatePositionBook`, with `rrgExitDefaults` and RSL26 instead of the universe's own settings ([rsl26.js:140-142](../lib/fn/rsl26.js#L140-L142)).

**Reproduction.** Your real HAS position:
- SPX tab (`universe=SPX&basis=FRI`): rank 59, exit **true** ("RRG schwach & Rang > 25").
- HDAX tab (`universe=HDAX&basis=FRI`): rank 5, exit **false**.
- The other SPX positions also change rank: CRL 7 → 3, MCK 18 → 4.

The alerts are not affected: they scan each universe separately.

**Smallest fix.** In `evaluateOpenBook`, rank positions of other universes against their own universe (the same per-universe scan the alerts run, cached) with that universe's settings. Until then, show "rank n/a" for them and skip the rank exit.

### F2 · P1 · Alerts use SPX settings for HDAX/SXXP

**Evidence.** [status-alerts.js:296](../lib/status-alerts.js#L296) takes `cfg.byUniverse[u]`, else the global RSL26 settings. The server presets `UNIVERSE_PRESETS` ([tool-settings.js:29](../lib/tool-settings.js#L29)) are unused. Today `byUniverse` holds only SPX.

**Reproduction.** The status provider was run as a script on the copy (`s6-alerts.mjs`):
- **NESN.SW (SXXP):** the alert raises a **sell signal** ("RRG schwach & Rang > 25", rank 321 by RSL26). The screen with the SXXP preset (RRG exit OFF, ranking Mom 12-1) shows none.
- **Buy candidates:**

  | Universe | Alert | Screen |
  |---|---|---|
  | HDAX | DRW3, SRT3, FRE, QIA | DHER, JEN, OHB, BAYN |
  | SXXP | GMAB, BME, LPP, ALE | SOI, ATS, FRO, MOH |

  The alert ranks by RSL26, the screen by Mom 12-1.

**Smallest fix.** At `status-alerts.js:296`, use `...(cfg.byUniverse?.[u] || UNIVERSE_PRESETS[u] || {})`.

### F3 · P2 · One cut-off date for all universes

**Evidence.**
- The cut-off comes from the open tab's universe (`fridayBasis(u.key)`, [rsl26.js:309](../lib/fn/rsl26.js#L309)).
- It cuts every history, including other universes' positions (`withUntil`, [rsl26.js:320](../lib/fn/rsl26.js#L320)).

**Reproduction.** Friday 2026-12-04, about 21:40 CET, HDAX tab:
- The cut-off is 2026-12-04 (Xetra closed). The SPX positions are evaluated on the **unfinished US day**: HAS RSL 1.1622 instead of 1.1444 at the SPX cut-off of 2026-11-27.
- With the SPX tab open, the opposite applies: EU positions stay one week behind until 22:30.

The alerts are not affected (per-universe cut-off).

**Smallest fix.** Determine the cut-off per position universe (`weekCloseAsOf` per universe) and cut each history with its own date. This goes together with F1.

### F4 · P2 · Currency of European positions

**Evidence.**
- EU series are converted to EUR ([grokki-eu.js:29](../lib/fn/grokki-eu.js#L29)), and the P&L is labelled EUR ([rsl-pnl.js:2](../public/js/fn/rsl-pnl.js#L2)).
- The buy and sell prices are free input ([grokki.js:879](../public/js/fn/grokki.js#L879)).
- The trailing-stop peak includes the buy price ([grokki-math.js:984](../lib/fn/grokki-math.js#L984)).

**Reproduction.** NESN.SW bought at 85 (CHF, as on the broker statement). The last close is 88.34 CHF; the app's `lastClose` is 95.74 (EUR). The app shows **+12.6 %**; the true change is **+3.9 %**. Quick-buy from the ranking fills in the EUR price ([grokki.js:1107](../public/js/fn/grokki.js#L1107)) and is correct.

**Smallest fix.** Mark the buy/sell price field for HDAX/SXXP as "EUR" and convert a local-currency entry at that day's FX rate. Alternatively, store the currency with the position.

### F5 · P2 · A missing rank stops the RANK exit after the switch week

**Evidence.** In [evaluateRrgExit](../lib/fn/grokki-math.js#L104), a missing rank counts as "outside the rank protection" (exit in the switch week). The ongoing weakness phase needs `rank != null` ([grokki-math.js:910](../lib/fn/grokki-math.js#L910), [grokki-math.js:922](../lib/fn/grokki-math.js#L922)).

**Reproduction.** Crafted trail Leading → Weakening → Weakening, mode RANK:

| Week | Rank 26 | Rank missing |
|---|---|---|
| Switch week | exit | exit |
| 2nd week | exit | **no exit** |

**When it happens.** A held stock leaves the roster, or has fewer than 26 weekly closes (for example after a spin-off). The RS exit and the trailing stop still apply.

**Smallest fix.** At lines 910 and 922, use the same condition as line 104 (`rank==null` → outside). The backtest uses the same function (`grokki-math.js:310`), so backtest results can change slightly. Decide first.

### F6 · P3 · Partial sale counts the buy fee twice

**Evidence.** The closed part is a copy of the position ([rsl-watchlist.js:341](../lib/rsl-watchlist.js#L341)). Both parts get the buy fee: client [rsl-pnl.js:15](../public/js/fn/rsl-pnl.js#L15) and [rsl-pnl.js:18](../public/js/fn/rsl-pnl.js#L18), server [rslpnl.js:53](../lib/fn/rslpnl.js#L53).

**Reproduction.** Buy 10 @ 100, sell 4 @ 110, the rest valued at 110, fee 1 per order. The app shows 38 + 59 = **97**; the correct figure is **98**. Three fees counted instead of two.

**Smallest fix.** Charge no buy fee on the closed part when `partialOf` is set, in both places.

## Decisions for you

- **D1 · Stocks held elsewhere.** `buySlotCandidates` proposes a stock held in another universe again ([rsl-slots.js](../public/js/fn/rsl-slots.js)). The screen marks it ("held under …"); the buy-candidate alerts do not. The overlaps are large: SPX∩NDX 85 stocks, HDAX∩SXXP 68. Options:
  1. Leave it as is (a separate budget per universe).
  2. Skip such stocks for slots and alerts.
- **D2 · Live vs Friday ranks.** On the screen (`rankLive=1`) the buy candidates use live prices. The alerts use the Friday close, as the rule says. On weekdays they can differ. Options:
  1. Leave it, as a preview.
  2. Base the screen's candidates on the Friday close and show the live rank only as information.

## What passed (proofs independent of the app code)

| Check | Result |
|---|---|
| (a) RSL26 + rank, all 501 SPX members, Friday basis and live basis | 0 deviations (exact) |
| (a) RSL39 and Mom 12-1 scores + ranks, 500 members | 0 deviations |
| (b) Cache vs fresh Yahoo, 19 tickers × 276 days (incl. split stocks SNDK 8:1, NFLX 10:1, CVNA 5:1) | 0 differences > 1e-4, no gaps |
| Split scan, 504 series, 5.5 years | 35 large jumps, all real moves; no unadjusted split |
| Trailing stop of your 5 positions (peak incl. buy price, stop, close, hit) | identical |
| RS exit (RSL vs benchmark), boundary equal = no exit | as specified |
| Buy slots (N, held, locked, M&A skip, case, lots) vs backtest slot filling | as specified (except D1) |
| Rank at entry, 6 positions | identical |
| P&L of your 5 positions, by hand | identical to the cent |
| Buy after the cut-off (PTC) → signal pending, screen = alert | as specified |
| Alerts = screen for SPX (signals + candidates) | identical |
| Exit reason texts stay German (regexes match in DE and EN) | OK |
| Existing tests | green (110 RSL tests; full suite except the known one) |

## Notes

- **Isolation.**
  - All canaries in your real data are unchanged (no leak).
  - The only changed real file is `cache/events.sqlite-shm` (shared-memory index, no data) at the start of the check server, 21:37:40.
  - The check server pointed explicitly at the copy; the likely cause is your running terminal or a reader of that file.
  - Earlier in this session, the scratch servers of the language checks refreshed your real price cache (no mail).
- **NDX roster.** It contains EA (stale), WBD (no data) and ANSS (fewer than 26 weeks). They are excluded correctly; the list should be refreshed (survivorship was a non-goal).
- **Error texts.** Some excluded-stock reasons mix languages ("Fewer than 26 weekly closes" next to "Zu wenig Wochenschlüsse für RSL39"). This is display only and belongs to the language work.
- **Scripts.** `C:\Users\tho\AppData\Local\Temp\claude\d8f44ea4ef12c806\db67eeb9-bd68-4de3-8c11-df896dec8669\scratchpad\rslcheck\`: `recompute.mjs`, `recompute-rank.mjs`, `yahoo-diff.mjs`, `split-scan.mjs`, `s6-alerts.mjs`, `s0-setup.mjs`. They are temporary; good candidates for real tests with the fixes.

## Suggested order of fixes (each one commit after your OK)

1. **F2:** one line.
2. **F1 + F3** together: per-universe evaluation of positions.
3. **F6.**
4. **F4.**
5. **F5**, after your decision.
6. **D1, D2** as you decide.

## Status (2026-12-05)

All findings are fixed, and both decisions are implemented as you decided. Each fix was checked on an isolated data copy.

| # | Commit | Check |
|---|---|---|
| F2 | 6fed415 | NESN: no false sell signal; HDAX/SXXP alert candidates = screen (DHER/JEN/OHB/BAYN, SOI/ATS/FRO/MOH) |
| F1 + F3 | 505ddec | All 8 positions identical from the SPX, HDAX and SXXP tabs (rank, signal, mode, RSL); each universe uses its own cut-off |
| F6 | 2e008ab | Test: 10 @ 100, sell 4 @ 110 → 98 (table and equity curve) |
| F4 | d2e42d2 | NESN 85 CHF → 90.52 EUR (EURCHF 0.9390 on 2026-09-01); unknown ticker → clear error |
| F5 | bd70070 | Test for the crafted trail; 10-year backtests SPX/HDAX/SXXP unchanged (CAGR, MaxDD, trades) |
| D1, D2 | ec34efa | See below |

- **D1.** Held in another universe → not part of the buy window. The next rank moves up. The screen marks the stock, and the alert reports "übersprungen (schon im Depot …)" once. Check: DHER.DE held in SXXP and rank 1 in HDAX → HDAX candidates JEN/OHB/BAYN/NDX1, in the screen and in the alert.
- **D2.** The signal basis (`amberPrefs.rslBasis`) applies to buy candidates and alerts.
  - "Fr-Schluss": candidates use the rank at the Friday close. The list still shows current ranks.
  - "Aktuell": the alerts also use the running week.

