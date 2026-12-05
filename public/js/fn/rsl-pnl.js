// Pure P&L helpers for RSL26 holdings (open = unrealisiert, closed = realisiert). No DOM, no imports; shared with node --test.
export const UNI_CUR = { SPX: 'USD', NDX: 'USD', HDAX: 'EUR', SXXP: 'EUR', DAX: 'EUR' };
const DAY = 86400e3;
const dayNum = (s) => { const t = Date.parse(String(s || '').slice(0, 10) + 'T00:00:00Z'); return Number.isFinite(t) ? t : null; };

/**
 * P&L einer Position. fee = absolute Gebühr je Order (Kauf und Verkauf; offen: nur Kauf).
 * Teilverkauf (partialOf): der geschlossene Teil trägt nur die Verkaufsgebühr, die Kaufgebühr bleibt beim offenen Rest
 * (eine Kauforder). pnlPct = Kursrendite in % (ohne Gebühren), pnlAbs = (Kurs − Kaufkurs) × Stück − Gebühren (null ohne Stück/Kaufkurs).
 */
export function pnlRow(p, { fee = 1, today = new Date().toISOString().slice(0, 10) } = {}) {
  const closed = p.status === 'closed' || !!p.closedDate;
  const buy = Number(p.buyPrice), qty = p.qty == null || p.qty === '' ? null : Number(p.qty);
  const px = closed ? Number(p.sellPrice) : Number(p.lastClose ?? p.trailClose);
  const ok = buy > 0 && Number.isFinite(px) && px > 0;
  const buyFee = p.partialOf ? 0 : fee;
  const fees = (closed ? fee : 0) + buyFee;
  const pnlPct = ok ? (px / buy - 1) * 100 : null;
  const pnlAbs = ok && qty > 0 ? (px - buy) * qty - fees : null;
  const cost = buy > 0 && qty > 0 ? buy * qty + buyFee : null;
  const b = dayNum(p.buyDate), e = dayNum(closed ? p.closedDate : today);
  return { kind: closed ? 'closed' : 'open', cur: UNI_CUR[p.universe] || 'USD', price: ok ? px : null, pnlPct, pnlAbs, fees, cost,
    pnlAbsPct: pnlAbs != null && cost ? (pnlAbs / cost) * 100 : null, days: b != null && e != null ? Math.round((e - b) / DAY) : null };
}

/** Summen je Währung: realisiert, unrealisiert, gesamt, Trefferquote (geschlossene mit P&L > 0). */
export function pnlTotals(positions, opts = {}) {
  const by = {};
  let wins = 0, closedN = 0, openN = 0, missing = 0;
  for (const p of positions || []) {
    const r = pnlRow(p, opts);
    const t = by[r.cur] || (by[r.cur] = { cur: r.cur, realized: 0, unrealized: 0, total: 0, cost: 0 });
    if (r.kind === 'closed') { closedN++; if ((r.pnlAbs ?? (r.pnlPct != null ? r.pnlPct : null)) > 0) wins++; }
    else openN++;
    if (r.pnlAbs == null) { missing++; continue; }
    if (r.kind === 'closed') t.realized += r.pnlAbs; else t.unrealized += r.pnlAbs;
    t.total += r.pnlAbs;
  }
  for (const t of Object.values(by)) for (const k of ['realized', 'unrealized', 'total']) t[k] = Math.round(t[k] * 100) / 100;
  return { byCur: by, currencies: Object.keys(by), closed: closedN, open: openN, wins, winRate: closedN ? (wins / closedN) * 100 : null, missing };
}

/**
 * Konto eines Universums (echtes Depot, Zinseszins): Cash = Einlage − Σ (Kaufkurs × Stück + Kaufgebühr)
 * + Σ (Verkaufskurs × Stück − Verkaufsgebühr). Teilverkauf (partialOf): Kaufgebühr nur beim offenen Rest.
 * Equity = Cash + Σ offene Positionen × letzter Kurs (lastClose, sonst Kaufkurs).
 * positions: alle Positionen (offen + geschlossen); nur die des Universums zählen. Ohne Einlage → null.
 * -> { deposit, cash, openValue, equity, missing: [Symbole ohne Stück/Kurs] } | null
 */
export function rslAccount(positions, { deposit, fee = 1, universe } = {}) {
  const dep = Number(deposit);
  if (!(dep > 0)) return null;
  let cash = dep, openValue = 0;
  const missing = [];
  for (const p of positions || []) {
    if ((p.universe || 'SPX') !== universe) continue;
    const qty = Number(p.qty), buy = Number(p.buyPrice);
    if (!(qty > 0 && buy > 0)) { missing.push(p.symbol); continue; }
    cash -= buy * qty + (p.partialOf ? 0 : fee);
    if (p.status === 'closed' || p.closedDate) {
      const sp = Number(p.sellPrice);
      if (sp > 0) cash += sp * qty - fee; else missing.push(p.symbol);
    } else {
      const px = Number(p.lastClose);
      openValue += (px > 0 ? px : buy) * qty;
    }
  }
  return { deposit: dep, cash, openValue, equity: cash + openValue, missing };
}

/**
 * Käufe für freie Slots (wie der Backtest: Budget = min(Equity / N, Cash)), der Reihe nach in Rang-Reihenfolge.
 * cands: [{ ticker, rank, price }]; Gebühr je Kauf vom Budget abgezogen; fractional → 4 Nachkommastellen, sonst ganze Stück.
 * -> { cap, buys: [{ ...c, qty, amount, cost }], cashLeft }
 */
export function planBuys(cands, { cash, equity, n, fee = 1, fractional = true } = {}) {
  const N = Math.max(1, Math.floor(Number(n)) || 1);
  const cap = Number(equity) / N;
  let left = Number(cash);
  const buys = [];
  for (const c of cands || []) {
    const price = Number(c.price);
    const budget = Math.max(0, Math.min(cap, left));
    const invest = budget - fee;
    let qty = invest > 0 && price > 0 ? invest / price : 0;
    qty = fractional ? Math.floor(qty * 1e4) / 1e4 : Math.floor(qty);
    const amount = qty * price, cost = qty > 0 ? amount + fee : 0;
    left -= cost;
    buys.push({ ...c, qty, amount, cost });
  }
  return { cap, buys, cashLeft: left };
}
