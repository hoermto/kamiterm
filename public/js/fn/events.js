// Event scanners. DSCAN: buy-write candidates over the coming ex-dividend dates (US stocks): weekly options,
// an expiry a few days after the entry, the first call above the price, and the stock's past ex-dates at
// today's terms. The maths runs on the server (lib/fn/dscan.js, lib/buywrite.js, lib/event-moves.js).
import { api, esc, pct, num, cls } from "../api.js";
import { table, sect, tabs, html } from "../ui.js";
import { watchButtons } from "./workspace.js";
import { t } from "../i18n.js";

const finite = (v) => typeof v === "number" && Number.isFinite(v);
const p2 = (v) => pct(v, 2);
const perc0 = (v) => (finite(v) ? `${num(v, 0)}%` : "—");
// Verdict colours: promising green, mixed amber, not promising red, too little history dim.
export const VERDICT_CLS = { good: "up", mixed: "amber", poor: "down", na: "dim" };
export const verdictHtml = (level, label, reason) =>
  `<span class="${VERDICT_CLS[level] || ""}" title="${esc(reason || "")}">${esc(label || "—")}</span>`;
const DSCAN_DEFAULTS = { universe: "SPX", days: 14, entry: 2, dtemin: 2, dtemax: 10, weekly: 1, mdte: 45, liquid: 0, minoi: 50, maxspread: 30, period: "5Y" };
const UNIS = ["SPX", "NDX", "ALL"];
const PERIODS = ["1Y", "2Y", "3Y", "5Y", "ALL"];
const keys = (args) => Object.fromEntries(args.filter((a) => a.includes("=")).map((a) => { const [k, ...v] = a.split("="); return [k.toLowerCase(), v.join("=")]; }));
const dscanCmd = (v) =>
  `DSCAN ${v.universe} DAYS=${v.days} ENTRY=${v.entry} DTE=${v.dtemin}-${v.dtemax} WEEKLY=${v.weekly ? 1 : 0}${v.weekly ? "" : ` MDTE=${v.mdte}`} LIQUID=${v.liquid ? 1 : 0}${v.liquid ? ` MINOI=${v.minoi} MAXSPREAD=${v.maxspread}` : ""} PERIOD=${v.period}`;

async function loadSaved() {
  try { return (await api.get("/api/settings?tool=DSCAN"))?.settings || {}; } catch { return {}; }
}

async function dscan(ctx) {
  const saved = await loadSaved();
  const k = keys(ctx.args);
  const pick = (name) => k[name] ?? saved[name] ?? DSCAN_DEFAULTS[name];
  const v = {
    universe: ctx.args.map((a) => String(a).toUpperCase()).find((a) => UNIS.includes(a)) || saved.universe || DSCAN_DEFAULTS.universe,
    days: pick("days"), entry: pick("entry"), dtemin: pick("dtemin"), dtemax: pick("dtemax"),
    minoi: pick("minoi"), maxspread: pick("maxspread"), weekly: Number(pick("weekly")) ? 1 : 0,
    mdte: pick("mdte"), liquid: Number(pick("liquid")) ? 1 : 0,
    period: String(pick("period")).toUpperCase(),
  };
  const dte = /^(\d+)-(\d+)$/.exec(k.dte || "");
  if (dte) [v.dtemin, v.dtemax] = [dte[1], dte[2]];
  ctx.el.replaceChildren(html(`<p class="hint">${t("Looking up ex-dates and option chains (the first run can take a minute)…")}</p>`));
  const d = await api.fn("dscan", v);
  if (!ctx.live()) return;
  ctx.follow?.(d.live); // newer bars in the background rebuild the screen quietly
  api.put("/api/settings", { tool: "DSCAN", settings: { ...v, updatedAt: new Date().toISOString() } }).catch(() => {});

  ctx.el.replaceChildren(
    sect(`${t("Buy-write over the ex-date")} · ${d.universeLabel} · ${t("ex-dates in the next {n} days", { n: d.days })}`),
    tabs(UNIS, d.universe, (u) => ctx.go(dscanCmd({ ...v, universe: u }))),
  );
  const form = html(`<form class="wform" autocomplete="off">
    <label>${t("Days ahead")} <input name="days" type="number" min="1" max="30" style="width:52px" value="${esc(v.days)}"></label>
    <label>${t("Entry, days before")} <input name="entry" type="number" min="1" max="10" style="width:46px" value="${esc(v.entry)}"></label>
    <label>DTE <input name="dtemin" type="number" min="0" max="30" style="width:46px" value="${esc(v.dtemin)}"> ${t("to")} <input name="dtemax" type="number" min="1" max="45" style="width:46px" value="${esc(v.dtemax)}"></label>
    <label><input name="weekly" type="checkbox"${v.weekly ? " checked" : ""}> ${t("weekly options only")}</label>
    <label title="${esc(t("Without weekly options only: stocks with monthly options get the first expiry after the ex-date up to this many days after the entry"))}">${t("else monthly up to")} <input name="mdte" type="number" min="5" max="90" style="width:52px" value="${esc(v.mdte)}"> ${t("days")}</label>
    <label><input name="liquid" type="checkbox"${v.liquid ? " checked" : ""}> ${t("liquidity filter:")}</label>
    <label>${t("open interest ≥")} <input name="minoi" type="number" min="0" style="width:64px" value="${esc(v.minoi)}"></label>
    <label>spread ≤ <input name="maxspread" type="number" min="1" max="200" style="width:52px" value="${esc(v.maxspread)}">%</label>
    <label>${t("History")} <select name="period">${PERIODS.map((p) => `<option${p === v.period ? " selected" : ""}>${p}</option>`).join("")}</select></label>
    <button type="submit">${t("Scan")}</button>
  </form>`);
  form.onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(form);
    ctx.go(dscanCmd({ ...v, days: f.get("days"), entry: f.get("entry"), dtemin: f.get("dtemin"), dtemax: f.get("dtemax"), minoi: f.get("minoi"), maxspread: f.get("maxspread"), weekly: f.get("weekly") ? 1 : 0, mdte: f.get("mdte"), liquid: f.get("liquid") ? 1 : 0, period: f.get("period") }));
  };
  const c = d.coverage;
  const sk = c.skipped;
  const out = [
    sk.noOptions && t("{n} without US options", { n: sk.noOptions }),
    sk.tooLate && t("{n} too late to buy before the ex-date", { n: sk.tooLate }),
    sk.noWeekly && t("{n} without weeklies", { n: sk.noWeekly }),
    sk.noExpiry && t("{n} without an expiry {a}-{b} days after the entry", { n: sk.noExpiry, a: d.dteMin, b: d.weeklyOnly ? d.dteMax : d.monthlyMaxDte }),
    sk.noPremium && t("{n} without a usable premium", { n: sk.noPremium }),
    sk.illiquid && t("{n} below {oi} open interest or above {s}% spread", { n: sk.illiquid, oi: d.minOi, s: d.maxSpread }),
    sk.error && t("{n} where the option data did not load (CBOE limits requests: run again in a minute)", { n: sk.error }),
  ].filter(Boolean);
  // Watchlist: W column (✓ / +), list picker and "Add all" (workspace.js); the symbols are US stocks.
  const host = document.createElement("div");
  const wb = watchButtons(ctx, { item: (r) => ({ words: [r.symbol] }), key: (r) => r.symbol, redraw: () => drawTable() });
  if (d.rows.length) await wb.load();
  if (!ctx.live()) return;
  const info = html(`<p class="hint">${t("{n} stocks with an ex-date · {k} listed", { n: c.exDates, k: c.listed })}${out.length ? ` · ${t("left out: {list}", { list: out.join(", ") })}` : ""}${c.partial ? ` · ${t("not all checked in time, run again")}` : ""}</p>`);
  ctx.el.append(form, info, host);
  wb.bind(host, (sym) => d.rows.find((r) => r.symbol === sym));
  function drawTable() {
    info.querySelector("[data-wbar]")?.remove();
    host.replaceChildren();
    if (!d.rows.length) {
      host.append(html(`<p class="hint">${t("No candidates with these filters. More days ahead, a wider DTE or looser liquidity filters find more.")}</p>`));
    } else {
      info.append(wb.bar(d.rows));
      const tb = table(d.rows, [
          wb.col(),
          { key: "symbol", label: "Ticker", left: true, lbl: true, title: t("Click a row for DMOV, the Chart button for the price chart") },
          { key: "symbol", label: "", left: true, html: true, fmt: (x) => `<button class="tab" data-chart="${esc(x)}" title="${esc(t("Price chart (GP) for {sym}", { sym: x }))}">${t("Chart")}</button>`, title: t("Open the price chart") },
          { key: "verdictLabel", label: t("Verdict"), left: true, html: true, fmt: (x, r) => verdictHtml(r.verdict, x, r.verdictReason), title: t("From the past ex-dates at today's terms; hover for the reason") },
          { key: "exDate", label: t("Ex-date"), left: true },
          { key: "dividendPct", label: t("Dividend"), fmt: (x) => (finite(x) ? `${num(x, 2)}%` : "—") },
          { key: "entryDate", label: t("Entry"), left: true },
          { key: "expiry", label: t("Expiry"), left: true, fmt: (x, r) => `${x}${r.monthly ? " M" : ""}`, title: t("M = monthly expiry (no weekly one in the DTE range)") },
          { key: "dte", label: "DTE" },
          { key: "strike", label: "Strike", fmt: (x, r) => `${num(x, 2)} (${p2(r.strikePct)})` },
          { key: "premiumPct", label: t("Premium"), fmt: (x, r) => (finite(x) ? `${num(x, 2)}%${r.premiumEstimated ? "*" : ""}` : "—"), title: t("Call bid over the price; * = estimated for the entry day") },
          { key: "flatPct", label: t("Premium +\ndividend"), fmt: (x) => (finite(x) ? `${num(x, 2)}%` : "—"), title: t("What the trade makes if the stock ends where it started") },
          { key: "oi", label: t("Open\ninterest") },
          { key: "spreadPct", label: "Spread", fmt: perc0 },
          { key: "n", label: t("Past\nex-dates") },
          { key: "avgPct", label: t("Avg per\ntrade"), fmt: p2, cls, title: t("Today's terms on the past ex-dates: average return per trade") },
          { key: "medianPct", label: "Median", fmt: p2, cls },
          { key: "worstPct", label: t("Worst"), fmt: p2, cls },
          { key: "winPct", label: t("Win"), fmt: perc0 },
          { key: "assignedPct", label: t("Called\naway"), fmt: perc0 },
          { key: "perYearPct", label: t("Per year"), fmt: p2, cls, title: t("Average per trade x 365 / DTE (simple, before costs)") },
          { key: (r) => (r.earlyRisk ? t("early assignment") : ""), label: t("Warning"), left: true },
        ], { onRow: (r) => ctx.go(`${r.symbol} DMOV ${d.period} ENTRY=${d.entryDays} DTE=${d.dteMin}-${d.dteMax}`) });
      // The Chart button opens GP; the rest of the row opens DMOV.
      tb.addEventListener("click", (e) => {
        const sym = e.target.closest("[data-chart]")?.dataset.chart;
        if (!sym) return;
        e.stopImmediatePropagation();
        ctx.go(`${sym} GP`);
      }, true);
      host.append(tb);
    }
  }
  drawTable();
  ctx.el.append(
    html(`<p class="hint">${esc(t(d.entryDays > 1 ? "Buy {n} trading days before the ex-date, sell the first call above the price on the first expiry {a} to {b} days after the entry, keep the dividend, hold to expiry." : "Buy {n} trading day before the ex-date, sell the first call above the price on the first expiry {a} to {b} days after the entry, keep the dividend, hold to expiry.", { n: d.entryDays, a: d.dteMin, b: d.dteMax }))} ${t('Verdict: <span class="up">promising</span> = at least 8 past ex-dates, average above zero, at least 65% won and the average clearly above chance (t ≥ 1.5); <span class="down">not promising</span> = average at or below zero or under half won; <span class="amber">mixed</span> = in between.')} ${esc(t('"Avg per trade" applies today\'s strike distance, premium and dividend to the stock\'s past ex-dates since {since}: the move to expiry capped at the strike, plus premium and dividend. Quotes are about 15 minutes behind; outside market hours the spreads are those of the close and often wide.', { since: d.since || t("the start of the data") }))}</p>`),
  );
  ctx.setSource(d.source);
}

export default [
  {
    id: "DSCAN",
    name: "Buy-write scanner over ex-dividend dates",
    group: "Kamikaze",
    needs: false,
    source: "Nasdaq dividend calendar, CBOE delayed option quotes, Yahoo dividends and prices",
    render: dscan,
  },
];
