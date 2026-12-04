// FV: fair value analysis of one stock. FVSCAN: the same numbers for a whole universe, with filters.
//   KO FV · KO FV FCF · SAP.DE FV PE=18 · FVSCAN SPX · FVSCAN NDX FILTER=QUALITY,CHAMP · FVSCAN W:TECH SORT=YIELD
// Fair value = earnings (or free cash flow, or owner earnings) per share x a fair P/E (default 15). The normal
// P/E is the stock's own median over up to 15 years. The expected return assumes 5 years of growth, the P/E
// back at normal (at most 30) and the dividends. Maths on the server: lib/valuation.js, lib/fn/fv.js, lib/fn/fvscan.js.
import { api, esc, num, px, big } from "../api.js";
import { table, sortRows, sect, tabs, html } from "../ui.js";
import { ohlcChart } from "../ohlc-chart.js";
import { watchButtons } from "./workspace.js";
import { yahooWords } from "../securities.js";
import { t } from "../i18n.js";

const finite = (v) => typeof v === "number" && Number.isFinite(v);
const FV_RANGES = ["1Y", "5Y", "10Y", "MAX"];
const BASES = ["EPS", "FCF", "OE"];
const BASIS_TIPS = { EPS: "Earnings per share (GAAP, diluted)", FCF: "Free cash flow per share", OE: "Owner earnings: free cash flow minus stock-based pay, per share" };
const sgn = (v, d = 1) => (finite(v) ? `${v > 0 ? "+" : ""}${num(v, d)}%` : "—");
const p1 = (v, d = 1) => (finite(v) ? `${num(v, d)}%` : "—");
const x1 = (v, d = 1) => (finite(v) ? `${num(v, d)}x` : "—");
// Price against a value: below is cheap (green), above dear (red).
const vsCls = (v) => (finite(v) ? (v <= -10 ? "up" : v > 10 ? "down" : "amber") : "");
const retCls = (v) => (finite(v) ? (v >= 10 ? "up" : v < 5 ? "down" : "amber") : "");
const keys = (args) => Object.fromEntries(args.filter((a) => a.includes("=")).map((a) => { const [k, ...v] = a.split("="); return [k.toLowerCase(), v.join("=")]; }));
const VALUE_CLS = { cheap: "up", fair: "amber", rich: "down", na: "dim" };

async function loadSaved(tool) {
  try { return (await api.get(`/api/settings?tool=${tool}`))?.settings || {}; } catch { return {}; }
}
const saveSettings = (tool, s) => api.put("/api/settings", { tool, settings: { ...s, updatedAt: new Date().toISOString() } }).catch(() => {});

/** A two-column block of label / value rows; values may carry a class and a tooltip. */
function grid(rows) {
  const el = document.createElement("div");
  el.className = "kv";
  el.innerHTML = rows
    .filter(Boolean)
    .map(([k, v, c = "", tip = ""]) => `<div class="k"${tip ? ` title="${esc(t(tip))}"` : ""}>${esc(t(k))}</div><div class="v ${c}"${tip ? ` title="${esc(t(tip))}"` : ""}>${v}</div>`)
    .join("");
  return el;
}
const money = (v, cur) => (finite(v) ? `${px(v)} ${esc(cur || "")}` : "—");
const vsTxt = (v) => (finite(v) ? ` <span class="${vsCls(v)}">(${t("price")} ${sgn(v)})</span>` : "");

// ---------------- FV ----------------
async function fv(ctx) {
  const saved = await loadSaved("FV");
  const k = keys(ctx.args);
  const basis = ctx.args.map((a) => String(a).toUpperCase()).find((a) => BASES.includes(a)) || k.basis?.toUpperCase() || saved.basis || "EPS";
  const pe = Number(k.pe || saved.pe || 15);
  ctx.el.replaceChildren(html(`<p class="hint">${t("Loading annual figures, prices and dividends (the first time for a stock takes a few seconds)…")}</p>`));
  const d = await api.fn("fv", { symbol: ctx.sec.id, basis, pe });
  if (!ctx.live()) return;
  // SEC company facts only for US stocks (or when SEC was asked and failed)
  ctx.usesSec?.(d.dataSource === "sec" || d.notes?.some((n) => /^SEC (did not answer|antwortete nicht)/.test(n)) || !/\.[A-Z]{1,3}$/.test(d.symbol));
  // Chart range of the price chart (1Y, 5Y, 10Y, MAX), saved with basis and P/E.
  let chartRange = FV_RANGES.includes(saved.chartRange) ? saved.chartRange : "10Y";
  saveSettings("FV", { basis, pe, chartRange });
  const cur = d.currency;
  const go = (b, p) => ctx.go(`${ctx.sec.id} FV ${b}${p !== 15 ? ` PE=${p}` : ""}`);

  const head = html(`<p><b>${esc(d.name)}</b> · ${money(d.price, cur)} · <span class="${VALUE_CLS[d.value.level] || ""}">${esc(t(d.value.label || ""))}</span>
    <span class="dim">· ${d.dataSource === "sec" ? `SEC 10-K, ${t("{n} years", { n: d.years })}` : `Yahoo, ${t("{n} years", { n: d.years })}`}${d.profile?.sector ? ` · ${esc(d.profile.sector)}${d.profile.industry ? ` / ${esc(d.profile.industry)}` : ""}` : ""}${d.lastYear ? ` · ${t("last fiscal year {y}", { y: esc(d.lastYear) })}` : ""}</span></p>`);
  const bar = tabs(BASES, basis, (b) => go(b, pe));
  for (const b of bar.children) b.title = t(BASIS_TIPS[b.textContent]);
  const peForm = html(`<form class="wform" autocomplete="off" style="display:inline-flex;margin-left:12px"><label>${t("Fair P/E")} <input name="pe" type="number" min="5" max="40" step="0.5" style="width:56px" value="${esc(pe)}"></label><button type="submit">${t("Apply")}</button> <button type="button" data-gp>${t("Price chart (GP)")}</button></form>`);
  peForm.onsubmit = (e) => { e.preventDefault(); go(basis, Number(new FormData(peForm).get("pe")) || 15); };
  peForm.querySelector("[data-gp]").onclick = () => ctx.go(`${ctx.sec.id} GP`);
  const barRow = html(`<div style="display:flex;align-items:center;flex-wrap:wrap;gap:6px"></div>`);
  barRow.append(bar, peForm);
  ctx.el.replaceChildren(head, barRow);
  const notes = [...(d.notes || [])];
  if (d.erratic) notes.push(t("Erratic earnings: {n} loss years in the last 10. Fair values and the expected return say little here (FVSCAN leaves it out of the ranking)", { n: d.losses }));
  if (d.oneOff) notes.push(t("TTM EPS {ttm} is more than 1.3 times what analysts expect for next year: probably a one-off gain, so the valuation uses next year's {now}", { ttm: px(d.ttm), now: px(d.now) }));
  for (const n of notes) ctx.el.append(html(`<p class="hint amber">${esc(n)}</p>`));

  // --- valuation ---
  const tg = d.profile?.target;
  const unit = basis === "EPS" ? t("P/E") : basis === "FCF" ? t("P/FCF") : t("P/OE");
  ctx.el.append(sect(`${t("Valuation")} · ${t(d.basisLabel || "")}`), grid([
    [t("{b} now", { b: basis }), money(d.now, cur), "", d.oneOff ? "Analysts' EPS for next year (TTM looks like a one-off)" : basis === "EPS" && d.dataSource === "sec" ? "Trailing 12 months (Yahoo)" : "Last fiscal year"],
    [t("{b} now", { b: unit }), x1(d.currentPe), "", t("Price over {b} now", { b: basis })],
    [t("Fair value ({u} {pe})", { u: unit, pe: d.pe }), `${money(d.fairValue, cur)}${vsTxt(d.vsFairPct)}`, "", t("{b} now x {pe}", { b: basis, pe: d.pe })],
    [t("Normal {u}", { u: unit }), `${x1(d.normalPe)} <span class="dim">${t("median of {n} months since {d}", { n: d.normalMonths, d: esc(d.normalFrom || "—") })}</span>`, "", "Each month: price over the last annual value published by then"],
    ["Value at normal", `${money(d.normalValue, cur)}${vsTxt(d.vsNormalPct)}`, "", t("{b} now x normal {u}", { b: basis, u: unit })],
    d.fairValueForward != null && ["Forward fair value", `${money(d.fairValueForward, cur)}${vsTxt(d.vsForwardPct)}`, "", t("Analysts' EPS for next year x {pe}", { pe: d.pe })],
    d.yieldTheory && ["Yield theory", `${money(d.yieldTheory.fairValue, cur)}${vsTxt(d.yieldTheory.vsPct)} <span class="dim">${t("at the {p}% average yield of {n} years", { p: num(d.yieldTheory.avgYieldPct, 2), n: Math.round(d.yieldTheory.months / 12) })}</span>`, "", "Today's dividend over the stock's average dividend yield"],
    tg?.mean != null && ["Analysts' target", `${money(tg.mean, cur)} <span class="dim">(${px(tg.low)}-${px(tg.high)}, ${t("{n} analysts", { n: tg.analysts ?? "?" })}${tg.key ? `, ${esc(tg.key)}` : ""})</span>`, ""],
    d.earningsYield != null && ["Earnings yield", `${p1(d.earningsYield, 2)}${d.bondYield != null ? ` <span class="${d.yieldGap >= 0 ? "up" : "down"}">${t("vs 10-year Treasury {y} ({g})", { y: p1(d.bondYield, 2), g: sgn(d.yieldGap, 2) })}</span>` : ""}`, "", "Earnings over price. Below the bond yield, the stock pays for growth that has to come"],
  ]));

  // --- chart: the shared OHLC chart (ranges, candles/line, studies) with the value lines on top ---
  const host = html(`<div data-fv-chart></div>`);
  ctx.el.append(host, html(`<p class="hint">${t("Price")} · <span class="up">${t("Fair value ({u} {pe})", { u: unit, pe: d.pe })}</span> · <span style="color:#5aa9ff">${t("Value at the normal {u} ({pe})", { u: unit, pe: x1(d.normalPe) })}</span>. ${t("Value lines monthly, with the annual figures as published at the time")}${d.lines.length ? ` (${t("from {d}", { d: esc(d.lines[0].iso || new Date(d.lines[0].time * 1000).toISOString().slice(0, 10)) })})` : `, ${t("none for this stock")}`}.</p>`));
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  // Step lines over the visible bars: the value in force at the first bar, then each month, held to the last bar.
  const valueLine = (chart, f, color, title, vis) => {
    const t0 = vis[0].time, tN = vis.at(-1).time;
    const pts = d.lines.map((r) => ({ time: r.time, v: r[f] }));
    const before = pts.filter((r) => r.time <= t0).at(-1);
    const inView = pts.filter((r) => r.time > t0 && r.time <= tN);
    if (before) inView.unshift({ ...before, time: t0 });
    if (inView.length && inView.at(-1).time < tN) inView.push({ ...inView.at(-1), time: tN });
    if (!inView.some((r) => finite(r.v))) return;
    chart
      .addSeries(window.LightweightCharts.LineSeries, { color, lineWidth: 2, lineType: 1, title, priceLineVisible: false, crosshairMarkerVisible: false })
      .setData(inView.map((r) => (finite(r.v) ? { time: r.time, value: r.v } : { time: r.time })));
  };
  ohlcChart(ctx, host, {
    range: chartRange,
    ranges: FV_RANGES,
    studiesKey: "amberStudiesFV",
    defaultStudies: [],
    height: 340,
    tools: [],
    decorate: (chart, series, { vis }) => {
      if (!vis.length || !d.lines.length) return;
      valueLine(chart, "fair", css("--up"), t("Fair"), vis);
      valueLine(chart, "normal", "#5aa9ff", t("Normal"), vis);
    },
    onRange: (r) => {
      if (r === chartRange) return;
      chartRange = r;
      saveSettings("FV", { basis, pe, chartRange });
    },
  }).catch((e) => host.replaceChildren(html(`<p class="hint">${esc(t("Price chart not available: {msg}", { msg: e.message }))}</p>`)));

  // --- expected return ---
  const g = d.growth;
  ctx.el.append(sect(t("Expected return over 5 years")), grid([
    ["Growth used", `${p1(g.g)} <span class="dim">${esc(t(g.source || "no growth rate"))}${finite(g.raw) && Math.abs(g.raw - g.g) > 0.05 ? `, ${t("{p} capped", { p: p1(g.raw) })}` : ""}</span>`, "", "Capped at -10% and +25% a year"],
    ["At the normal P/E", `<span class="${retCls(d.expectedReturn)}">${t("{p} a year", { p: p1(d.expectedReturn) })}</span> <span class="dim">${t("exit {u} {pe}", { u: unit, pe: x1(d.exitPe) })}${d.shortHistory ? `, ${t("short history: no re-rating upward")}` : ""}</span>`, "", "Growth, the multiple moving to the normal one (at most 30), dividends growing with earnings"],
    ["At the fair P/E", `<span class="${retCls(d.expectedReturnAtFair)}">${t("{p} a year", { p: p1(d.expectedReturnAtFair) })}</span> <span class="dim">${t("exit {u} {pe}", { u: unit, pe: d.pe })}</span>`],
    d.expectedReturnAnalysts != null && ["With analysts' growth", `<span class="${retCls(d.expectedReturnAnalysts)}">${t("{p} a year", { p: p1(d.expectedReturnAnalysts) })}</span> <span class="dim">${t("next year {p}, then 6%", { p: p1(g.analysts) })}</span>`],
    ["PEG", finite(d.peg) ? num(d.peg, 2) : "—", d.peg != null && d.peg <= 1.5 ? "up" : "", t("{u} over the growth used", { u: unit })],
    [t("{b} growth", { b: basis }), t("fit {f} · 5 years {a} · 10 years {b}", { f: p1(g.regression), a: p1(g.cagr5), b: p1(g.cagr10) }), "", "Fit: median growth between every pair of the last 10 years, so one odd year does not tilt it"],
    ["Revenue growth", t("5 years {a} · 10 years {b}", { a: p1(d.quality.revGrowth5), b: p1(d.quality.revGrowth10) })],
  ]));

  // --- quality ---
  const q = d.quality;
  const pf = q.piotroski;
  ctx.el.append(sect(t("Quality · fiscal year to {d}", { d: q.fiscalYearEnd || "—" })), grid([
    ["Return on equity", p1(q.roePct), q.roePct >= 15 ? "up" : ""],
    ["Return on invested capital", p1(q.roicPct), q.roicPct >= 12 ? "up" : "", "Operating income after tax over equity plus debt minus cash"],
    ["Return on assets", p1(q.roaPct)],
    ["Margins", t("gross {g} · operating {o} · net {n}", { g: p1(q.grossMarginPct), o: p1(q.opMarginPct), n: p1(q.netMarginPct) })],
    ["Debt / capital", p1(q.debtToCapitalPct), q.debtToCapitalPct <= 50 ? "up" : q.debtToCapitalPct > 70 ? "down" : ""],
    ["Net debt / EBITDA", x1(q.netDebtEbitda), q.netDebtEbitda > 3 ? "down" : ""],
    ["Interest cover", x1(q.interestCover), q.interestCover != null && q.interestCover < 3 ? "down" : ""],
    ["Current ratio", finite(q.currentRatio) ? num(q.currentRatio, 2) : "—"],
    pf && ["Piotroski F-score", `${t("{n} of 9", { n: pf.score })} <span class="dim">${pf.criteria.map((c) => `${c.ok == null ? "?" : c.ok ? "✓" : "✗"} ${esc(t(c.name))}`).join(" · ")}</span>`, pf.score >= 7 ? "up" : pf.score <= 3 ? "down" : ""],
    d.altman && ["Altman Z", `${num(d.altman.z, 2)} <span class="dim">${esc(t(d.altman.zone))}</span>`, d.altman.zone === "safe" ? "up" : d.altman.zone === "distress" ? "down" : "amber", "Above 3 safe, below 1.8 distress (industrial companies)"],
  ]));

  // --- dividend ---
  const dv = d.dividend;
  if (dv.annual || dv.paidYears) {
    ctx.el.append(sect(t("Dividend")), grid([
      ["Annual dividend", `${money(dv.annual, cur)} <span class="dim">${t("{n} payments in 12 months", { n: dv.payments12 })}</span>`],
      ["Yield", p1(dv.yieldPct, 2)],
      ["Paid / raised", `${t("{p} years paid · {r} years raised", { p: dv.paidYears, r: dv.raisedYears })}${dv.category ? ` · <span class="up">${esc(dv.category)}</span>` : ""}`, "", "Raised: the highest regular payment of each calendar year above the year before. Champion 25+, Contender 10-24, Challenger 5-9"],
      ["Dividend growth", t("5 years {a} · 10 years {b}", { a: p1(dv.growth5), b: p1(dv.growth10) })],
      ["Payout", t("of earnings {e} · of free cash flow {f}", { e: p1(q.payoutPct), f: p1(q.fcfPayoutPct) }), q.fcfPayoutPct > 100 ? "down" : ""],
      ["FCF / dividends, 5 years", x1(q.fcfDivCover5, 2), q.fcfDivCover5 != null ? (q.fcfDivCover5 >= 1 ? "up" : "down") : "", "Free cash flow of the last 5 years over the dividends paid in them"],
    ]));
  }

  // --- momentum ---
  ctx.el.append(sect(t("Momentum")), grid([
    ["RSL26", finite(d.rsl) ? num(d.rsl, 3) : "—", d.rsl > 1 ? "up" : d.rsl != null ? "down" : "", "Price over its 26-week average (Levy). Above 1: the trend is up"],
    ["Below normal and RSL above 1", d.cheapMomentum ? `<span class="up">${t("yes")}</span>` : t("no"), "", "Cheap and already turning up: fewer falling knives"],
  ]));

  // --- backtest ---
  const bt = d.backtest;
  if (bt.all.n) {
    ctx.el.append(sect(t("Backtest: next 12 months by price vs the normal value · {n} months", { n: bt.all.n })),
      table(bt.buckets, [
        { key: "label", label: t("Price vs value at the normal P/E then"), left: true, fmt: (v) => t(v || "") },
        { key: "n", label: t("Months") },
        { key: "avgPct", label: t("Avg 12M return"), fmt: (v) => sgn(v), cls: (v) => (finite(v) ? (v > 0 ? "up" : "down") : "") },
        { key: "medianPct", label: "Median", fmt: (v) => sgn(v) },
        { key: "winPct", label: t("Positive"), fmt: (v) => p1(v, 0) },
      ]),
      html(`<p class="hint">${t("All months: average {a}, median {m}, {w} positive.", { a: sgn(bt.all.avgPct), m: sgn(bt.all.medianPct), w: p1(bt.all.winPct, 0) })} ${t("Each month from the fourth year on: the normal P/E from the months before only, the annual figures as published then; return with dividends, before costs and taxes. Overlapping 12-month windows, so the months are not independent.")}</p>`));
  }

  // --- annual figures ---
  const fc = d.financialCurrency || cur;
  ctx.el.append(sect(`${t("Annual figures")} (${esc(fc)}${fc !== cur ? `; ${t("per share in {c}", { c: esc(cur) })}` : ""})`), table([...d.annual].reverse(), [
    { key: "end", label: t("Year end"), left: true },
    { key: "filed", label: t("Known from"), left: true, title: t("First filing with the year (SEC) or 75 days after the year end (Yahoo)") },
    { key: "rev", label: t("Revenue"), fmt: big },
    { key: "ni", label: t("Net income"), fmt: big },
    { key: "eps", label: "EPS", fmt: (v) => num(v, 2) },
    { key: "fcfPs", label: t("FCF / share"), fmt: (v) => num(v, 2) },
    { key: "oePs", label: t("Owner earnings / share"), fmt: (v) => num(v, 2) },
    { key: "divPaid", label: t("Dividends paid"), fmt: big },
    { key: "roe", label: t("ROE"), fmt: (v) => p1(v) },
    { key: "margin", label: t("Net margin"), fmt: (v) => p1(v) },
    { key: "debt", label: t("Debt"), fmt: big },
  ]));
  ctx.el.append(html(`<p class="hint">${t("Fair value at a fixed P/E of {pe} ignores growth and interest rates: a P/E of 15 is a 6.7% earnings yield. The stock's own normal P/E is the better yardstick, unless the business has changed. Cyclicals look cheapest at the top of their cycle; banks and real estate need book value and FFO.", { pe: d.pe })}</p>`));
  ctx.setSource(d.source);
}

// ---------------- FVSCAN ----------------
const UNIS = ["SPX", "NDX", "DAX", "SXXP"];
const CAT_SHORT = { Champion: "Champ", Contender: "Cont", Challenger: "Chall" };
const fair = (r) => finite(r.vsNormalPct) && r.vsNormalPct <= 10;
/** The presets (as in ValueLens' list view), plus cheap with momentum. */
export const FILTERS = {
  ALL: ["All", () => true],
  UNDER: ["Below fair value", (r) => r.vsFairPct < 0],
  NORMAL: ["Below normal P/E", (r) => r.vsNormalPct < 0],
  RET10: ["Return 10%+", (r) => r.expectedReturnLow >= 10],
  DIV10: ["Dividend raised 10y+", (r) => r.raisedYears >= 10],
  ROE15: ["ROE 15%+", (r) => r.roe >= 15],
  DEBT50: ["Debt/capital 50%-", (r) => finite(r.debtToCapital) && r.debtToCapital <= 50],
  FCFDIV: ["FCF covers dividend", (r) => r.fcfDivCover5 >= 1],
  QUALITY: ["Quality", (r) => r.roe >= 15 && finite(r.debtToCapital) && r.debtToCapital <= 50 && (r.fcfDivCover5 == null || r.fcfDivCover5 >= 1) && r.vsNormalPct < 0],
  CHAMP: ["Champions", (r) => r.raisedYears >= 25 && fair(r)],
  CONTENDER: ["Contenders", (r) => r.raisedYears >= 10 && r.raisedYears < 25 && fair(r)],
  CHALLENGER: ["Challengers", (r) => r.raisedYears >= 5 && r.raisedYears < 10 && fair(r)],
  GROWTH: ["Growth", (r) => r.growth >= 10 && fair(r) && r.expectedReturnLow >= 10 && finite(r.peg) && r.peg <= 1.5],
  GROWTHRET: ["Growth 15%+", (r) => r.growth >= 15 && fair(r)],
  CHEAPMOM: ["Cheap + RSL>1", (r) => r.cheapMomentum],
};
export const SORTS = {
  RET: ["Expected return (lower)", (r) => r.expectedReturnLow],
  RETHIST: ["Expected return (history)", (r) => r.expectedReturn],
  NORMAL: ["Cheapest vs normal", (r) => (finite(r.vsNormalPct) ? -r.vsNormalPct : null)],
  FAIR: ["Cheapest vs fair value", (r) => (finite(r.vsFairPct) ? -r.vsFairPct : null)],
  YIELD: ["Dividend yield", (r) => r.yieldPct],
  RAISED: ["Years raised", (r) => r.raisedYears],
  ROE: ["ROE", (r) => r.roe],
  RSL: ["RSL26", (r) => r.rsl],
  F: ["Piotroski", (r) => r.piotroski],
};
/**
 * "More filters": thresholds on top of the preset, all that are set must hold (a stock without the value fails).
 * [key, label, kind (min | max | bool), value]. Also on the command line: FVSCAN SPX MINRAISED=10 PAYER=1.
 */
export const CUSTOM = [
  ["payer", "Pays a dividend", "bool", (r) => r.yieldPct > 0, "Dividend"],
  ["minPaid", "Paid at least (years)", "min", (r) => r.paidYears, "Dividend"],
  ["minRaised", "Raised at least (years in a row)", "min", (r) => r.raisedYears, "Dividend"],
  ["minYield", "Yield at least (%)", "min", (r) => r.yieldPct, "Dividend"],
  ["maxYield", "Yield at most (%)", "max", (r) => r.yieldPct, "Dividend"],
  ["minDivGrowth", "Dividend growth 5y at least (%)", "min", (r) => r.divGrowth5, "Dividend"],
  ["maxPayout", "Payout of earnings at most (%)", "max", (r) => r.payoutPct, "Dividend"],
  ["maxFcfPayout", "Payout of FCF at most (%)", "max", (r) => r.fcfPayoutPct, "Dividend"],
  ["minFcfCover", "FCF / dividends 5y at least (x)", "min", (r) => r.fcfDivCover5, "Dividend"],
  ["maxPe", "P/E at most", "max", (r) => r.pe, "Valuation"],
  ["maxVsNormal", "vs normal at most (%)", "max", (r) => r.vsNormalPct, "Valuation"],
  ["maxVsFair", "vs fair value at most (%)", "max", (r) => r.vsFairPct, "Valuation"],
  ["minRet", "Exp. return at least (%)", "min", (r) => r.expectedReturnLow, "Valuation"],
  ["minGrowth", "Growth at least (%)", "min", (r) => r.growth, "Valuation"],
  ["maxPeg", "PEG at most", "max", (r) => r.peg, "Valuation"],
  ["minRoe", "ROE at least (%)", "min", (r) => r.roe, "Quality"],
  ["minRoic", "ROIC at least (%)", "min", (r) => r.roic, "Quality"],
  ["minMargin", "Net margin at least (%)", "min", (r) => r.margin, "Quality"],
  ["maxDebt", "Debt / capital at most (%)", "max", (r) => r.debtToCapital, "Quality"],
  ["minF", "Piotroski at least (0-9)", "min", (r) => r.piotroski, "Quality"],
  ["minRsl", "RSL26 at least", "min", (r) => r.rsl, "Momentum"],
  ["maxRsl", "RSL26 at most", "max", (r) => r.rsl, "Momentum"],
  ["noFin", "No banks, insurers, real estate", "bool", (r) => !r.financial, "Exclude"],
  ["noErratic", "No erratic earnings", "bool", (r) => !r.erratic, "Exclude"],
  ["noShort", "No short history (Yahoo, 4 years)", "bool", (r) => !r.shortHistory, "Exclude"],
];
/** Only the set entries of a custom filter object (numbers as numbers, flags as true). */
export function cleanCustom(c = {}) {
  const out = {};
  for (const [key, , kind] of CUSTOM) {
    const v = c[key];
    if (kind === "bool") { if (v === true || v === 1 || v === "1" || v === "on" || v === "true") out[key] = true; }
    else if (v !== "" && v != null && Number.isFinite(Number(v))) out[key] = Number(v);
  }
  return out;
}
export function customTest(r, c = {}) {
  for (const [key, , kind, get] of CUSTOM) {
    if (c[key] == null) continue;
    const v = get(r);
    if (kind === "bool" ? !v : !finite(v) || (kind === "min" ? v < c[key] : v > c[key])) return false;
  }
  return true;
}
export const customText = (c = {}) =>
  CUSTOM.filter(([key]) => c[key] != null).map(([key, label, kind]) => (kind === "bool" ? t(label).toLowerCase() : `${t(label).replace(/ \(.*\)$/, "").toLowerCase()} ${c[key]}`)).join(", ");

/**
 * Strategies: a whole screen in one click (More filters + sort; the preset tabs go to All). The user can change
 * any filter afterwards; then it is "own filters". Thresholds checked against an S&P 500 scan (Nov 2026).
 */
const QUALITY_DIV = { payer: true, minRaised: 10, minYield: 2, minFcfCover: 1.2, maxFcfPayout: 80, minRoe: 12, maxDebt: 65, minF: 5, noErratic: true };
export const STRATEGIES = {
  DIVBUY: {
    label: "Dividend quality, buy now",
    tip: "Raised the dividend 10+ years, yield 2%+, covered 1.2x by free cash flow (payout up to 80%), ROE 12%+, debt/capital up to 65%, Piotroski 5+, steady earnings; at least 10% below its normal value AND the trend has turned up (RSL26 1+).",
    custom: { ...QUALITY_DIV, maxVsNormal: -10, minRsl: 1 },
    sort: "RET",
  },
  DIVWATCH: {
    label: "Dividend quality, cheap, still falling",
    tip: "Same quality as 'buy now' and at least 10% below the normal value, but still in a downtrend (RSL26 below 1): a watchlist, buy when the trend turns or in steps.",
    custom: { ...QUALITY_DIV, maxVsNormal: -10, maxRsl: 0.9999 },
    sort: "NORMAL",
  },
  DIVGROW: {
    label: "Dividend growers",
    tip: "Yield 1%+, raised 5+ years, dividend up 7%+ a year over 5 years, payout up to 60% of earnings, FCF covers it 1.3x, ROE 15%+, at most 10% above the normal value.",
    custom: { payer: true, minYield: 1, minRaised: 5, minDivGrowth: 7, maxPayout: 60, minFcfCover: 1.3, minRoe: 15, maxVsNormal: 10, noErratic: true },
    sort: "RET",
  },
  HIGHYIELD: {
    label: "High yield, covered",
    tip: "Yield 4%+, raised 5+ years, FCF covers it 1.2x (payout up to 80%), debt/capital up to 65%, steady earnings. High yields are often a warning: check the FV page.",
    custom: { payer: true, minYield: 4, minRaised: 5, minFcfCover: 1.2, maxFcfPayout: 80, maxDebt: 65, noErratic: true },
    sort: "YIELD",
  },
  QUALFAIR: {
    label: "Quality at a fair price",
    tip: "ROE 15%+, ROIC 12%+, net margin 10%+, debt/capital up to 50%, Piotroski 6+, steady earnings, at or below the normal value, expected return 8%+. With or without a dividend.",
    custom: { minRoe: 15, minRoic: 12, minMargin: 10, maxDebt: 50, minF: 6, maxVsNormal: 0, minRet: 8, noErratic: true },
    sort: "RET",
  },
  GARP: {
    label: "Growth at a reasonable price",
    tip: "Earnings growth 10%+, PEG up to 1.5, ROE 15%+, Piotroski 6+, at most 10% above the normal value, expected return 12%+, steady earnings.",
    custom: { minGrowth: 10, maxPeg: 1.5, minRoe: 15, minF: 6, maxVsNormal: 10, minRet: 12, noErratic: true },
    sort: "RET",
  },
  DEEPVALUE: {
    label: "Deep value, sound balance",
    tip: "P/E at or below the fair 15, at least 25% below the normal value, expected return 8%+, Piotroski 6+, debt/capital up to 60%, steady earnings, no banks. Cheap for a reason more often than not: read the FV page.",
    custom: { maxVsFair: 0, maxVsNormal: -25, minRet: 8, minF: 6, maxDebt: 60, noErratic: true, noFin: true },
    sort: "NORMAL",
  },
  TURN: {
    label: "Turnaround: cheap and turning",
    tip: "At least 20% below the normal value, RSL26 between 1.00 and 1.10 (just turned up), expected return 8%+, Piotroski 5+, steady earnings.",
    custom: { maxVsNormal: -20, minRsl: 1, maxRsl: 1.1, minRet: 8, minF: 5, noErratic: true },
    sort: "NORMAL",
  },
  TREND: {
    label: "Quality in an uptrend",
    tip: "ROE 15%+, Piotroski 6+, steady earnings, RSL26 1.05+ (rising), at most 20% above the normal value, expected return 8%+.",
    custom: { minRoe: 15, minF: 6, minRsl: 1.05, maxVsNormal: 20, minRet: 8, noErratic: true },
    sort: "RSL",
  },
};

/** What each preset tab checks (tooltip and Guide). */
const FILTER_TIPS = {
  ALL: "No preset: every stock (More filters and strategies still apply). Clears the other tabs.",
  UNDER: "Price below the basis x fair P/E (default 15).",
  NORMAL: "Price below the value at the stock's own normal P/E (median of 15 years).",
  RET10: "Expected return 10%+ a year over 5 years (the lower of own and analysts' growth).",
  DIV10: "Dividend raised 10 or more years in a row.",
  ROE15: "Return on equity 15%+.",
  DEBT50: "Debt at most 50% of capital (debt + equity).",
  FCFDIV: "Free cash flow of the last 5 years at least as large as the dividends paid.",
  QUALITY: "ROE 15%+, debt/capital up to 50%, FCF covers the dividend (if any) and below the normal value.",
  CHAMP: "Dividend raised 25+ years, at most 10% above the normal value.",
  CONTENDER: "Dividend raised 10-24 years, at most 10% above the normal value.",
  CHALLENGER: "Dividend raised 5-9 years, at most 10% above the normal value.",
  GROWTH: "Growth 10%+, PEG up to 1.5, expected return 10%+, at most 10% above the normal value.",
  GROWTHRET: "Growth 15%+, at most 10% above the normal value.",
  CHEAPMOM: "Below the normal value and RSL26 above 1 (the price is above its 26-week average).",
};

/** The terms the screen uses, for the Guide. */
const TERMS = [
  ["Fair value", "Basis (EPS, FCF or owner earnings per share) x the fair P/E, 15 by default. A fixed yardstick, the same for every stock."],
  ["Normal P/E / normal value", "Median of the stock's own monthly P/E over up to 15 years, as known at the time; normal value = basis x normal P/E. * = short history (Yahoo, 4 years): treat with care."],
  ["vs normal / vs fair", "How far the price is above (+) or below (-) that value. -20% = 20% cheaper than usual."],
  ["Exp. return", "Return a year over 5 years: earnings grow at the stock's own past rate or the analysts' rate (whichever is lower), the P/E moves to its normal level (at most 30), plus dividends. Empty for erratic earnings."],
  ["Growth / PEG", "Earnings growth fitted over up to 10 years (else analysts', faded to 6%), capped -10..25%. PEG = P/E / growth; below 1.5 is reasonable."],
  ["Years raised", "Dividend raised every calendar year in a row (specials ignored). Champ 25+, Cont 10-24, Chall 5-9."],
  ["Payout / FCF/div 5y", "Share of earnings or free cash flow paid out; FCF/div = free cash flow of 5 years over dividends of 5 years (1.2x+ = safely covered)."],
  ["ROE, ROIC, Debt/capital", "Return on equity and on invested capital (15%+ is strong); debt as a share of debt + equity (above 70% is red)."],
  ["F (Piotroski)", "0-9 points for profit, cash flow, falling debt, liquidity, no dilution, margin and turnover improving. 7+ strong, 3- weak."],
  ["RSL26", "Price over its 26-week average (Levy). Above 1 = uptrend, below 1 = still falling. Cheap and RSL above 1 = the turn may be in."],
  ["Note column", "fin = bank/insurer/real estate (P/E and FCF say less); one-off = TTM EPS far above next year's estimate, valued on the estimate; erratic = 2+ loss years in 10."],
];

/** Collapsible guide: how to use the screen, strategies (with a Use button), presets and terms. Open state kept per browser. */
function guideBlock(onStrategy) {
  const KEY = "amber.fvscan.guide";
  const row = (k, v, extra = "") => `<tr><th style="text-align:left;vertical-align:top;padding:3px 10px 3px 0;white-space:nowrap">${esc(k)}${extra}</th><td style="padding:3px 0">${esc(v)}</td></tr>`;
  const h = (s) => `<div style="margin:10px 0 4px;color:var(--amber);font-weight:600">${esc(t(s))}</div>`;
  const el = html(`<details class="fv-guide" style="margin:4px 0"><summary style="cursor:pointer">${t("Guide: strategies, presets, terms")}</summary>
    <div style="margin:4px 0 8px;padding:6px 10px;border:1px solid var(--line);max-width:1000px;font-size:13px">
      ${h("How to use")}
      <p style="margin:2px 0">${t('1. Pick a universe (S&amp;P 500, Nasdaq-100, DAX, STOXX 600 or a watchlist). 2. Pick a strategy, or combine preset tabs and More filters yourself. 3. Click a row for the FV page: check the notes, the chart and the backtest before buying. A strategy sets More filters and the sort; changing anything afterwards makes it "own filters". Preset tabs combine: every one chosen must hold.')}</p>
      ${h("Strategies")}
      <table style="border-collapse:collapse">${Object.entries(STRATEGIES).map(([key, s]) => row(t(s.label), t(s.tip), ` <button type="button" data-use="${key}" title="${esc(t("Apply this strategy"))}">${t("Use")}</button>`)).join("")}</table>
      ${h("Presets (tabs)")}
      <table style="border-collapse:collapse">${Object.keys(FILTERS).map((k) => row(t(FILTERS[k][0]), t(FILTER_TIPS[k] || ""))).join("")}</table>
      ${h("Columns and terms")}
      <table style="border-collapse:collapse">${TERMS.map(([k, v]) => row(t(k), t(v))).join("")}</table>
      ${h("Keep in mind")}
      <p style="margin:2px 0">${t("The numbers are a screen, not a verdict: a stock far below its normal P/E is often cheap for a reason (falling earnings, debt, a changed business). US figures come from SEC 10-K filings (up to 20 years); European ones from Yahoo (4 years), so their normal P/E and growth rest on little history. Strategy results change with prices, especially the trend condition.")}</p>
    </div></details>`);
  try { el.open = localStorage.getItem(KEY) === "1"; } catch {}
  el.addEventListener("toggle", () => { try { localStorage.setItem(KEY, el.open ? "1" : "0"); } catch {} });
  for (const b of el.querySelectorAll("[data-use]")) b.onclick = () => onStrategy(b.dataset.use);
  return el;
}

/** Presets to combine: "QUALITY,CHAMP" or an array -> the valid keys (none = ALL). */
export const parseFilters = (f) =>
  [...new Set((Array.isArray(f) ? f : String(f || "").split(/[,+]/)).map((x) => String(x).trim().toUpperCase()))].filter((x) => FILTERS[x] && x !== "ALL");
const filterLabel = (f) => parseFilters(f).map((k) => t(FILTERS[k][0])).join(" + ") || t("All");

export function filterRows(rows, filter, sort, custom = {}) {
  const fs = parseFilters(filter).map((k) => FILTERS[k][1]);
  const f = (r) => fs.every((test) => test(r));
  const s = (SORTS[sort] || SORTS.RET)[1];
  return rows.filter((r) => f(r) && customTest(r, custom)).sort((a, b) => (s(b) ?? -1e9) - (s(a) ?? -1e9));
}

/** The "More filters" panel: one field per CUSTOM entry, grouped; Apply and Clear filter without a new scan. */
function moreFilters(v, onChange) {
  const groups = [...new Set(CUSTOM.map((c) => c[4]))];
  const field = ([key, label, kind]) =>
    kind === "bool"
      ? `<label><input type="checkbox" name="${key}"${v.custom[key] ? " checked" : ""}> ${esc(t(label))}</label>`
      : `<label>${esc(t(label))} <input name="${key}" type="number" step="any" style="width:64px" value="${v.custom[key] ?? ""}"></label>`;
  const el = html(`<details class="fv-more" style="margin:4px 0"${Object.keys(v.custom).length ? " open" : ""}><summary style="cursor:pointer">${t("More filters")}</summary>
    <form class="wform" autocomplete="off" style="flex-direction:column;align-items:flex-start;gap:4px">
      ${groups.map((g) => `<div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center"><b style="min-width:80px">${esc(t(g))}</b>${CUSTOM.filter((c) => c[4] === g).map(field).join("")}</div>`).join("")}
      <div><button type="submit">${t("Apply")}</button> <button type="button" data-clear>${t("Clear")}</button></div>
    </form></details>`);
  const f = el.querySelector("form");
  f.onsubmit = (e) => {
    e.preventDefault();
    const raw = {};
    for (const [key, , kind] of CUSTOM) raw[key] = kind === "bool" ? f[key].checked : f[key].value;
    v.custom = cleanCustom(raw);
    onChange();
  };
  el.querySelector("[data-clear]").onclick = () => {
    f.reset();
    for (const [key, , kind] of CUSTOM) if (kind === "bool") f[key].checked = false; else f[key].value = "";
    v.custom = {};
    onChange();
  };
  return el;
}

let scanMemo = null;
let forceFresh = false; // Rescan button: next run skips both caches without putting FRESH into the command
async function fvscan(ctx) {
  const saved = await loadSaved("FVSCAN");
  const k = keys(ctx.args);
  const word = ctx.args.map((a) => String(a).toUpperCase()).find((a) => UNIS.includes(a) || /^W:/.test(a));
  const v = {
    universe: word || saved.universe || "SPX",
    basis: (k.basis || saved.basis || "EPS").toUpperCase(),
    pe: Number(k.pe || saved.pe || 15),
    filter: (k.filter || saved.filter || "ALL").toUpperCase(),
    sort: (k.sort || saved.sort || "RET").toUpperCase(),
  };
  // more filters: saved ones, overridden by the command line (MINRAISED=10 PAYER=1, CLEAR=1 drops them)
  const cli = Object.fromEntries(CUSTOM.filter(([key]) => k[key.toLowerCase()] != null).map(([key]) => [key, k[key.toLowerCase()]]));
  v.custom = cleanCustom(k.clear === "1" ? cli : { ...(saved.custom || {}), ...cli });
  v.filter = parseFilters(v.filter).join(",") || "ALL";
  if (!SORTS[v.sort]) v.sort = "RET";
  // a table column clicked as sort (header), kept like the rest; SORT= on the command line goes back to the menu
  v.colSort = !k.sort && saved.colSort?.id && /^(asc|desc)$/.test(saved.colSort.dir) ? saved.colSort : null;
  // STRATEGY=DIVBUY on the command line sets the whole screen; a saved strategy name is shown until changed.
  const applyStrategy = (key) => {
    const s = STRATEGIES[key];
    if (!s) return false;
    Object.assign(v, { strategy: key, filter: "ALL", custom: cleanCustom(s.custom), sort: s.sort, colSort: null });
    return true;
  };
  v.strategy = STRATEGIES[saved.strategy] ? saved.strategy : "";
  if (k.strategy) applyStrategy(k.strategy.toUpperCase());
  // Filters, sort and strategy live in the saved settings, not in the command: the panel history (ESC back from FV,
  // restore at start) then shows the screen as last left, not as first typed.
  const cmd = (o) => { const x = { ...v, ...o }; return `FVSCAN ${x.universe} BASIS=${x.basis} PE=${x.pe}`; };
  saveSettings("FVSCAN", v);
  ctx.el.replaceChildren(html(`<p class="hint">${esc(t("Scanning {u}: annual figures, prices and dividends per stock. The first scan of a universe can take a few minutes; what is not done keeps loading in the background.", { u: v.universe }))}</p>`));
  // The server keeps a finished scan 15 minutes; the page keeps the last one too, so ESC back from FV is instant.
  const memoKey = `${v.universe}|${v.basis}|${v.pe}`;
  // quiet rebuild (newer bars in the background): a fresh scan, not the kept one
  const fresh = k.fresh === "1" || forceFresh || !!ctx.quiet;
  forceFresh = false;
  const d = !fresh && scanMemo?.key === memoKey && Date.now() - scanMemo.at < 15 * 60e3
    ? scanMemo.d
    : await api.fn("fvscan", { universe: v.universe, basis: v.basis, pe: v.pe, fresh: fresh ? 1 : undefined });
  if (!d.coverage.loading && !d.coverage.partial && scanMemo?.d !== d) scanMemo = { key: memoKey, at: d.cachedAt || Date.now(), d };
  if (!ctx.live()) return;
  v.universe = d.universe;
  saveSettings("FVSCAN", v);
  ctx.setCmd(cmd({}));
  ctx.follow?.(d.live);
  ctx.usesSec?.(!["DAX", "SXXP"].includes(d.universe)); // European universes: Yahoo figures only

  const uniTabs = tabs([...UNIS, ...(d.lists || []).map((l) => `W:${l}`)], d.universe, (u) => ctx.go(cmd({ universe: u })));
  for (const b of uniTabs.children) b.title = t(d.universes?.[b.textContent] || "") || `Watchlist ${b.textContent.slice(2)}`;
  // Presets combine: a click adds or removes one (all chosen must hold), All clears them.
  const filterTabs = tabs(Object.keys(FILTERS), null, (f) => {
    const on = parseFilters(v.filter);
    v.filter = f === "ALL" ? "ALL" : (on.includes(f) ? on.filter((x) => x !== f) : [...on, f]).join(",") || "ALL";
    ownFilters();
    saveSettings("FVSCAN", v);
    draw();
    markTabs();
  });
  for (const b of filterTabs.children) { b.title = t(FILTER_TIPS[b.textContent] || FILTERS[b.textContent][0]); b.textContent = t(FILTERS[b.textContent][0]); }
  const filterKeys = Object.keys(FILTERS);
  const markTabs = () => {
    const on = parseFilters(v.filter);
    [...filterTabs.children].forEach((b, i) => b.classList.toggle("on", filterKeys[i] === "ALL" ? !on.length : on.includes(filterKeys[i])));
  };
  markTabs();
  const form = html(`<form class="wform" autocomplete="off">
    <label>${t("Basis")} <select name="basis">${BASES.map((b) => `<option value="${b}"${b === v.basis ? " selected" : ""} title="${esc(t(BASIS_TIPS[b]))}">${b}</option>`).join("")}</select></label>
    <label>${t("Fair P/E")} <input name="pe" type="number" min="5" max="40" step="0.5" style="width:56px" value="${esc(v.pe)}"></label>
    <button type="submit">${t("Scan")}</button>
    <label>${t("Sort")} <select name="sort">${Object.entries(SORTS).map(([key, [lab]]) => `<option value="${key}"${key === v.sort ? " selected" : ""}>${esc(t(lab))}</option>`).join("")}</select></label>
  </form>`);
  form.onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const o = { basis: f.get("basis"), pe: Number(f.get("pe")) || 15 };
    if (o.basis === v.basis && o.pe === v.pe) forceFresh = true; // Scan with the same settings = scan again
    ctx.go(cmd(o));
  };
  form.sort.onchange = () => { v.sort = form.sort.value; v.colSort = null; ownFilters(); saveSettings("FVSCAN", v); draw(); };
  // Strategy picker: sets More filters and sort, clears the preset tabs; any manual change makes it "own filters".
  const strat = html(`<form class="wform" autocomplete="off"><label>${t("Strategy")} <select name="s"><option value="">— ${t("own filters")} —</option>${Object.entries(STRATEGIES).map(([key, s]) => `<option value="${key}"${key === v.strategy ? " selected" : ""}>${esc(t(s.label))}</option>`).join("")}</select></label> <span class="hint" data-tip></span></form>`);
  const showTip = () => { strat.querySelector("[data-tip]").textContent = t(STRATEGIES[v.strategy]?.tip || ""); strat.s.value = v.strategy || ""; };
  function ownFilters() { if (v.strategy) { v.strategy = ""; showTip(); } }
  strat.s.onchange = () => {
    if (!applyStrategy(strat.s.value)) { v.strategy = ""; showTip(); saveSettings("FVSCAN", v); return; }
    const fresh = moreFilters(v, onMore);
    more.replaceWith(fresh);
    more = fresh;
    form.sort.value = v.sort;
    markTabs();
    showTip();
    saveSettings("FVSCAN", v);
    draw();
  };
  showTip();
  const c = d.coverage;
  const info = html(`<p class="hint">${esc(t(d.label || ""))} · ${t("{k} of {n} stocks", { k: c.loaded, n: c.stocks })}${c.loading ? ` · <span class="amber">${t("{n} still loading in the background: scan again in a few minutes", { n: c.loading })}</span>` : ""}${d.errors.length ? ` · ${t("{n} without data", { n: d.errors.length })}` : ""} · ${t("basis {b}, fair P/E {pe}", { b: esc(d.basis), pe: d.pe })} · ${t("as of {time}", { time: new Date(scanMemo?.d === d ? scanMemo.at : d.cachedAt || Date.now()).toTimeString().slice(0, 5) })} <button type="button" data-rescan title="${esc(t("Scan again with fresh prices (results are kept 15 minutes)"))}">${t("Rescan")}</button></p>`);
  if (d.errors.length) info.title = d.errors.map((e) => `${e.ticker}: ${e.error}`).join("\n");
  info.querySelector("[data-rescan]").onclick = () => { forceFresh = true; scanMemo = null; ctx.go(cmd({})); };
  const out = document.createElement("div");
  const onMore = () => { ownFilters(); saveSettings("FVSCAN", v); draw(); };
  let more = moreFilters(v, onMore);
  const guide = guideBlock((key) => { strat.s.value = key; strat.s.onchange(); strat.scrollIntoView({ block: "nearest" }); });
  ctx.el.replaceChildren(sect(`${t("FV scanner")} · ${t(d.label || "")}`), uniTabs, strat, filterTabs, form, more, guide, info, out);

  // Watchlist: W column (✓ / +) and the bar with the list picker and "Add all" (lists in workspace.js).
  const wb = watchButtons(ctx, { item: (r) => ({ words: yahooWords(r.t), name: r.name }), key: (r) => r.t, redraw: () => draw() });
  await wb.load();
  if (!ctx.live()) return;
  wb.bind(out, (tk) => d.rows.find((x) => x.t === tk));
  // Header click sorts by that column (again: the other way); the Sort menu or a strategy goes back to it.
  // Default stays the Sort menu (expected return).

  function draw() {
    let rows = filterRows(d.rows, v.filter, v.sort, v.custom);
    const extra = customText(v.custom);
    const what = v.strategy ? t("strategy “{s}”", { s: esc(t(STRATEGIES[v.strategy].label)) }) : `${esc(filterLabel(v.filter))}${extra ? ` + ${esc(extra)}` : ""}`;
    more.querySelector("summary").textContent = `${t("More filters")}${Object.keys(v.custom).length ? ` (${t("{n} on", { n: Object.keys(v.custom).length })})` : ""}`;
    out.replaceChildren();
    if (!rows.length) { out.append(html(`<p class="hint">${t("No stock passes {what}.", { what })}</p>`)); return; }
    const cols = columns();
    const ci = v.colSort ? cols.findIndex((c) => c.id === v.colSort.id) : -1;
    if (ci >= 0) rows = sortRows(rows, cols[ci], v.colSort.dir);
    const sortedBy = ci >= 0 ? `${String(cols[ci].label).replace(/\n/g, " ").toLowerCase()} ${v.colSort.dir === "asc" ? "▲" : "▼"}` : esc(t(SORTS[v.sort][0]).toLowerCase());
    const head = html(`<p class="hint">${t("{n} stocks · {what} · sorted by {by}", { n: rows.length, what, by: sortedBy })}</p>`);
    head.append(wb.bar(rows));
    out.append(head, table(rows, cols, {
      sorted: ci >= 0 ? { col: ci, dir: v.colSort.dir } : null,
      onSort: (i) => {
        const c = cols[i];
        const first = c.left ? "asc" : "desc";
        v.colSort = v.colSort?.id === c.id ? { id: c.id, dir: v.colSort.dir === "asc" ? "desc" : "asc" } : { id: c.id, dir: first };
        saveSettings("FVSCAN", v);
        draw();
      },
      onRow: (r) => ctx.go(`${r.t} FV${d.basis !== "EPS" ? ` ${d.basis}` : ""}${d.pe !== 15 ? ` PE=${d.pe}` : ""}`),
    }));
  }
  function columns() {
    return [
      wb.col(),
      { key: "t", label: "Ticker", left: true, lbl: true },
      { key: "name", label: t("Name"), left: true, fmt: (x) => String(x || "").slice(0, 26) },
      { key: "price", label: t("Price"), fmt: (x, r) => `${px(x)} ${r.currency || ""}` },
      { key: "pe", label: t("P/E"), fmt: (x) => x1(x), title: t("Price over the basis now") },
      { key: "normalPe", label: t("Normal\nP/E"), fmt: (x, r) => `${x1(x)}${r.shortHistory ? "*" : ""}`, title: t("Median monthly P/E over up to 15 years; * = short history (Yahoo, 4 years)") },
      { key: "vsNormalPct", label: t("vs\nnormal"), fmt: (x) => sgn(x, 0), cls: vsCls, title: t("Price against the value at the normal P/E") },
      { key: "vsFairPct", label: t("vs fair\nvalue"), fmt: (x) => sgn(x, 0), cls: vsCls, title: t("Price against the basis x {pe}", { pe: d.pe }) },
      { key: "expectedReturnLow", label: t("Exp.\nreturn"), fmt: (x) => p1(x), cls: retCls, title: t("5-year return a year: the lower of own growth and analysts' growth") },
      { key: "expectedReturn", label: t("Exp. ret.\nhistory"), fmt: (x) => p1(x), title: t("With the growth of the stock's own history") },
      { key: "growth", label: t("Growth"), fmt: (x) => p1(x), title: t("Growth used (fit over up to 10 years, capped -10..25%)") },
      { key: "peg", label: "PEG", fmt: (x) => (finite(x) ? num(x, 2) : "—") },
      { key: "yieldPct", label: t("Yield"), fmt: (x) => p1(x, 2) },
      { key: "raisedYears", label: t("Years\nraised"), fmt: (x, r) => (x ? `${x}${r.category ? ` ${CAT_SHORT[r.category]}` : ""}` : "—"), title: t("Years of dividend raises in a row: Champ 25+, Cont 10-24, Chall 5-9") },
      { key: "roe", label: t("ROE"), fmt: (x) => p1(x, 0), cls: (x) => (x >= 15 ? "up" : "") },
      { key: "debtToCapital", label: t("Debt/\ncapital"), fmt: (x) => p1(x, 0), cls: (x) => (x > 70 ? "down" : "") },
      { key: "fcfDivCover5", label: t("FCF/div\n5y"), fmt: (x) => x1(x), cls: (x) => (finite(x) ? (x >= 1 ? "up" : "down") : "") },
      { key: "piotroski", label: "F", title: t("Piotroski F-score (0-9)") },
      { key: "rsl", label: "RSL26", fmt: (x) => (finite(x) ? num(x, 2) : "—"), cls: (x) => (finite(x) ? (x > 1 ? "up" : "down") : "") },
      { id: "note", key: (r) => [r.financial && "fin", r.oneOff && "one-off", r.erratic && "erratic", r.cheapMomentum && "cheap+mom"].filter(Boolean).join(" "), label: t("Note"), left: true, title: t("fin = bank/insurer/real estate (P/E says less); one-off = TTM EPS well above next year's estimate, valued on the estimate; erratic = 2+ loss years in 10, no expected return; cheap+mom = below normal and RSL above 1") },
    ].map((c) => ({ id: c.key, ...c }));
  }
  draw();
  ctx.el.append(html(`<p class="hint">${esc(t('Click a row for the FV analysis. "Exp. return": earnings grow at the stock\'s past rate (or analysts\', whichever is lower), the P/E moves to its normal level (at most 30) over 5 years, plus dividends. Fairly valued (Champions, Contenders, Challengers, Growth) = at most 10% above the normal value. US stocks: SEC 10-K figures up to 20 years; Europe: Yahoo, 4 years (* normal P/E).'))}</p>`));
  ctx.setSource(d.source);
}

export default [
  { id: "FV", name: "Fair value: P/E 15, normal P/E, expected return, quality, dividends, backtest", group: "Kamikaze", needs: true, sec: true, source: "SEC company facts (US), Yahoo annual figures, prices, dividends and estimates", render: fv },
  { id: "FVSCAN", name: "Fair value scanner: S&P 500, Nasdaq-100, DAX, STOXX 600, watchlists", group: "Kamikaze", needs: false, sec: true, source: "SEC company facts (US), Yahoo annual figures, prices, dividends and estimates", render: fvscan },
];
