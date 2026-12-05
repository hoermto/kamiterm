// Europäische Scan-Universen (HDAX, STOXX 600): Datenreparatur + EUR-Umrechnung wie scripts/research-engine.mjs.
import {EU_UNIVERSES, EU_FX, canonUniverse} from './grokki-universes.js';
import {history} from './grokki-data.js';
import {toEur, repairBars} from '../../scripts/lib/research-universes.mjs';
import { parseNum } from '../rsl-watchlist.js';
import { t as tr } from '../i18n.js';

const memberMaps = new Map();
function memberMap(key) {
  if (!memberMaps.has(key)) memberMaps.set(key, new Map((EU_UNIVERSES[key]?.members || []).map((m) => [m.t, m])));
  return memberMaps.get(key);
}
export const isEuUniverse = (key) => !!EU_UNIVERSES[canonUniverse(key)];
/** Währung laut Mitgliederliste (EUR, GBP mit pence, CHF …) oder null. */
export function memberOf(key, ticker) { return memberMap(canonUniverse(key)).get(ticker) || null; }

/** FX-Historie je Währung (Yahoo EURxxx=X), aus dem OHLCV-Cache. */
async function fxBarsFor(curs, years) {
  const out = {}, errors = [];
  await Promise.all([...curs].map(async (c) => {
    try { out[c] = (await history(EU_FX[c], years)).bars; }
    catch (e) { errors.push({ ticker: EU_FX[c], error: e.message }); }
  }));
  return { fx: out, errors };
}

/**
 * Serien eines EU-Universums nachbearbeiten: repairBars für alle, toEur für Nicht-EUR-Titel.
 * Gibt {results, repairs, fxErrors} zurück. Titel ohne FX-Daten fallen weg (Fehler in fxErrors).
 */
export async function adjustEuSeries(key, results, years = 2) {
  const k = canonUniverse(key);
  if (!EU_UNIVERSES[k]) return { results, repairs: [], fxErrors: [] };
  const mm = memberMap(k);
  const curs = new Set(results.map((s) => mm.get(s.ticker)?.cur).filter((c) => c && c !== 'EUR'));
  const { fx, errors } = await fxBarsFor(curs, Math.max(2, years));
  const repairs = [], out = [];
  for (const s0 of results) {
    const rp = repairBars(s0);
    if (rp.fixes.length) repairs.push({ ticker: s0.ticker, fixes: rp.fixes.length, types: [...new Set(rp.fixes.map((f) => f.type))] });
    let s = rp.series;
    const m = mm.get(s.ticker);
    if (m && m.cur !== 'EUR') {
      if (!fx[m.cur]) { errors.push({ ticker: s.ticker, error: `FX ${m.cur} fehlt` }); continue; }
      const local = s.bars.at(-1)?.close;
      s = toEur(s, m, fx[m.cur]);
      s.priceLocal = local; s.cur = m.pence ? 'GBp' : m.cur;
    } else s.cur = 'EUR';
    if (s.bars.length) out.push(s);
  }
  return { results: out, repairs, fxErrors: errors };
}

/** EUR je Einheit Landeswährung am Tag date (FX-Schluss am oder vor date, wie toEur); m = Mitglied mit cur/pence. */
async function eurPerLocal(m, date) {
  const t = Date.parse(`${date}T00:00:00Z`) / 1000;
  if (!Number.isFinite(t)) throw Object.assign(new Error(tr('Datum ungültig: {d}', { d: date })), { status: 400 });
  const years = Math.max(2, Math.ceil((Date.now() / 1000 - t) / (365.25 * 86400)) + 1);
  const fx = (await history(EU_FX[m.cur], years)).bars || [];
  let bar = null;
  for (const b of fx) { if (b.time <= t + 86399) bar = b; else break; }
  if (!(bar?.close > 0)) throw Object.assign(new Error(tr('Kein Devisenkurs {fx} bis {d}', { fx: EU_FX[m.cur], d: date })), { status: 400 });
  return { factor: 1 / (bar.close * (m.pence ? 100 : 1)), rate: bar.close, fxDate: new Date(bar.time * 1000).toISOString().slice(0, 10) };
}

/**
 * RSL-Buch, HDAX/SXXP: Kurse der Positionen sind EUR (wie die Kursreihen). Mit priceCur=LOCAL werden buyPrice/price/sellPrice
 * aus der Landeswährung des Titels (Pence bei GBp) zum FX-Schluss des Kauf- bzw. Verkaufstags in EUR umgerechnet.
 * Ändert body; gibt die Umrechnungen als Text zurück (leer ohne LOCAL oder bei EUR-Titeln).
 */
export async function localPricesToEur(body, book) {
  const pc = String(body?.priceCur || '').trim().toUpperCase();
  if (body) delete body.priceCur;
  if (pc !== 'LOCAL') return [];
  const pos = body.id ? (book?.positions || []).find((p) => p.id === body.id) : null;
  const uni = canonUniverse(body.newUniverse || body.universe || pos?.universe || 'SPX');
  if (!isEuUniverse(uni)) return [];
  const sym = String(pos?.symbol || body.symbol || body.ticker || '').trim().toUpperCase();
  const m = memberOf(uni, sym);
  if (!m) throw Object.assign(new Error(tr('{sym} ist nicht in {u}: Landeswährung unbekannt, Preis bitte in EUR eingeben', { sym, u: uni })), { status: 400 });
  if (m.cur === 'EUR') return [];
  const today = new Date().toISOString().slice(0, 10);
  const notes = [];
  for (const [k, dk] of [['buyPrice', 'buyDate'], ['price', 'buyDate'], ['sellPrice', 'sellDate']]) {
    if (body[k] == null || String(body[k]).trim() === '') continue;
    const v = parseNum(body[k]);
    if (!(v > 0)) continue; // Prüfung und Meldung macht das Buch
    const date = String(body[dk] || (k === 'sellPrice' ? body.closedDate : null) || body.date || pos?.[dk] || today).slice(0, 10);
    const fx = await eurPerLocal(m, date);
    body[k] = Math.round(v * fx.factor * 1e4) / 1e4;
    notes.push(tr('{v} {cur} = {eur} EUR (Kurs {fx} vom {d})', { v, cur: m.pence ? 'GBp' : m.cur, eur: body[k].toFixed(2), fx: fx.rate.toFixed(4), d: fx.fxDate }));
  }
  return notes;
}
