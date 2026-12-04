import { locale, t, lang } from "../i18n.js";
// GSW-Holdings: Signal/Aktion je offenem Lot aus Regelzustand (aktives Profil) und aktuellem sig. Rein rechnerisch.
// „fällig“ = das Metall des Lots weicht vom Zielmetall der Regel ab (Ziel = heutiges Signal für den nächsten Schluss,
// sonst die aktuelle Regelposition).
const de = (v, d = 1) => (Number.isFinite(v) ? v.toLocaleString(locale(), { minimumFractionDigits: d, maximumFractionDigits: d }) : '—');
const lv = (v) => (Number.isFinite(v) ? v.toLocaleString(locale(), { maximumFractionDigits: 2 }) : '—');
const dd = (x) => (x ? (lang() === 'en' ? x.slice(0, 10) : `${x.slice(8, 10)}.${x.slice(5, 7)}.${x.slice(0, 4)}`) : '—');
const MN = { gold: 'Gold', get silver() { return t('Silber'); } };

/**
 * lot: { metal, inHold?, taxFreeFrom? }
 * st:  { pos: 'gold'|'silver' (Regelposition), spike, sig, due: { due: 'gold'|'silver'|null, rule }, P: { U1, L1, S, L2 }, since? (ISO, letzter Regelwechsel) }
 * -> { level: 'due'|'hold'|'spike'|'ok'|'info', target, text, dist, reason }
 *    due = Swap fällig (rot), hold = fällig aber Haltefrist läuft (orange), spike = Spike-Modus halten (violett), ok = halten (grün)
 */
export function lotAction(lot, st) {
  const P = st.P || {}, sig = st.sig;
  const target = st.due?.due || st.pos;
  if (lot.metal !== 'gold' && lot.metal !== 'silver') return { level: 'info', target, text: '—', dist: null, reason: null };
  if (lot.metal !== target) {
    let reason;
    if (st.due?.due) {
      const lvlName = target === 'silver' ? 'U1' : st.spike ? 'L2' : 'L1';
      reason = `sig ${de(sig)} ${target === 'silver' ? '>' : '<'} ${lv(P[lvlName])}`;
    } else reason = st.since ? t('Regel seit {date} in {metal}', { date: dd(st.since), metal: MN[target] }) : t('Regel in {metal}', { metal: MN[target] });
    if (lot.inHold) return { level: 'hold', target, text: t('Swap fällig – Haltefrist bis {date}', { date: dd(lot.taxFreeFrom) }), dist: `→ ${MN[target]} (${reason})`, reason };
    return { level: 'due', target, text: t('Swap fällig → {metal} ({reason})', { metal: MN[target], reason }), dist: st.due?.due ? t('Ausführung zum nächsten Schluss') : null, reason };
  }
  // Lot passt zum Ziel
  if (st.due?.due && st.due.due !== st.pos) return { level: 'ok', target, text: t('Halten ({metal}) – Regel wechselt zum nächsten Schluss ebenfalls', { metal: MN[target] }), dist: null, reason: null };
  if (target === 'silver' && st.spike) return { level: 'spike', target, text: t('Spike aktiv: halten bis sig < {l2}', { l2: lv(P.L2) }), dist: t('noch {d} bis {l}', { d: de(sig - P.L2), l: lv(P.L2) }), reason: null };
  if (target === 'silver') return { level: 'ok', target, text: t('Halten (Silber)'), dist: t('noch {d} bis L1 {l1} (→ Gold) · {s} bis S {sv} (Spike)', { d: de(sig - P.L1), l1: lv(P.L1), s: de(P.S - sig), sv: lv(P.S) }), reason: null };
  return { level: 'ok', target, text: t('Halten (Gold)'), dist: t('noch {d} bis U1 {u1} (→ Silber)', { d: de(P.U1 - sig), u1: lv(P.U1) }), reason: null };
}
