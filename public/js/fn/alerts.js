// ALERTS: gemeinsame Liste der Kursalarme (ALRT) und Status-Alarme (GSW-Swap fällig/gebucht/entfallen,
// RSL-Verkaufssignal, neuer RSL-Kauf-Kandidat) mit Quittieren (einzeln / alle). Daten: GET /api/status-alerts.
// Benachrichtigungs-Einstellungen (Glocke/Mail/Telegram): SETTINGS › Benachrichtigungen. Über die Glocke abgewählte
// Typen stehen hier mit 🔕, ohne Popup und ohne Zählen im 🔔.
import { api, esc } from '../api.js';
import { table, sect, html } from '../ui.js';
import { dateLocale, t } from '../i18n.js';

export const KIND_LABELS = { price: 'Kurs', gsw: 'GSW', rslSell: 'RSL Verkauf', rslBuy: 'RSL Kauf-Kand.' }; // shown with t()
const KIND_COLORS = { price: '#ffa028', gsw: '#f2d21b', rslSell: '#ff4a4a', rslBuy: '#2ecc71' };
const dt = (iso) => { if (!iso) return '—'; const d = new Date(iso); return Number.isNaN(+d) ? iso : d.toLocaleString(dateLocale(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); };
const btn = (label, onclick, title = '') => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; if (title) b.title = title; b.onclick = onclick; return b; };
/** Zustellstatus kurz: „Mail ✓ · Telegram ✗ (Grund)“. */
export function deliveryText(d) {
  if (!d) return '';
  const one = (n, v) => (!v || v === 'off' ? null : v === 'sent' ? `${n} ✓` : `${n} ✗`);
  return [one('Mail', d.mail), one('Telegram', d.telegram)].filter(Boolean).join(' · ') || t('nur Popup');
}

/**
 * Sprungziel einer Alarmzeile (AT-22), aus Typ, Titel und Text abgeleitet (gilt auch für ältere Einträge):
 *   RSL Verkauf/Kauf → RSL26 <Universum> HL=<Ticker> · GSW → GSW HL=<Symbol> (gebuchter Swap: GSW)
 *   Kursalarm → <Symbol> GP (Kurschart), ohne Symbol ALRT. -> { cmd, label } | null
 */
export function alertTarget(r) {
  if (!r) return null;
  const title = String(r.title || ''), text = String(r.text || '');
  if (r.kind === 'rslSell' || r.kind === 'rslBuy') {
    const m = /^(\S+) \(([A-Z0-9]+)[,)]/.exec(text);
    const sym = r.ref?.symbol || m?.[1] || (/(?:Verkaufssignal|Kauf-Kandidat|sell signal|buy candidate)\s+(\S+)/.exec(title) || [])[1] || null;
    const uni = r.ref?.universe || m?.[2] || null;
    const base = `RSL26${uni ? ` ${uni}` : ''}`;
    return { cmd: `${base}${sym ? ` HL=${sym}` : ''}`, label: `${base}${sym ? ` (${sym})` : ''}` };
  }
  if (r.kind === 'gsw') {
    const sym = /^(Swap gebucht|swap booked)/i.test(title.replace(/^GSW:\s*/, '')) ? null : (/^(\S+) \(/.exec(text) || [])[1] || null;
    return { cmd: `GSW${sym ? ` HL=${sym}` : ''}`, label: `GSW${sym ? ` (${sym})` : ''}` };
  }
  if (r.kind === 'price') {
    const sym = r.symbol || (/^(?:Kursalarm|Price alert)\s+(\S+)/.exec(title) || [])[1] || null;
    return sym ? { cmd: `${sym} GP`, label: `${sym} GP (${t('Kurschart')})` } : { cmd: 'ALRT', label: 'ALRT' };
  }
  return null;
}

async function render(ctx) {
  const head = html('<div class="wform"></div>');
  const info = html('<p class="hint"></p>');
  const body = document.createElement('div');
  ctx.el.replaceChildren(head, info, body);
  let filter = 'all';
  let data = null;
  const load = async () => {
    try { data = await api.get('/api/status-alerts'); } catch (e) { body.replaceChildren(html(`<p class="para dim">${esc(t('Nicht verfügbar: {msg}', { msg: e.message }))}</p>`)); return; }
    if (!ctx.live()) return;
    paint();
  };
  const ack = async (payload) => {
    try { await api.post('/api/status-alerts/ack', payload); } catch (e) { ctx.toast(t('Nicht quittiert: {msg}', { msg: e.message }), true); }
    load();
  };
  const paint = () => {
    const rows = data.rows.filter((r) => filter === 'all' || (filter === 'open' ? !r.ackedAt : r.kind === filter));
    const ch = data.channels || {};
    const errs = Object.entries(data.errors || {});
    const chText = [ch.mail && 'Mail', ch.telegram && 'Telegram'].filter(Boolean).join(' + ') || t('nur Popup');
    info.innerHTML = `${t('{n} unquittiert', { n: data.unacked })}${data.muted ? ` (+${data.muted} 🔕 ${t('ohne Glocke')})` : ''} · ${t('letzte Status-Prüfung {time}', { time: esc(dt(data.lastRun)) })} · ${t('Versand auf diesem Rechner:')} <b data-channels>${esc(chText)}</b>${ch.mail || ch.telegram ? '' : ` (${t('Mail/Telegram unter SETTINGS › Benachrichtigungen eintragen')})`}${errs.length ? ` · <span class="dn">${t('Fehler')}: ${errs.map(([k, v]) => `${esc(k)}: ${esc(v)}`).join('; ')}</span>` : ''}`;
    body.replaceChildren(sect(t('Alarme ({n})', { n: rows.length })));
    if (!rows.length) { body.append(html(`<p class="hint">${t('Keine Alarme in dieser Auswahl. Status-Alarme entstehen, wenn zu einem Ereignis noch kein oder ein anderer Stand gespeichert ist.')}</p>`)); return; }
    body.append(table(rows, [
      { key: 'at', label: t('Zeit'), left: true, fmt: (v) => dt(v) },
      { key: 'kind', label: t('Typ'), left: true, html: true, fmt: (v, r) => `<span data-kind="${esc(v)}" style="color:${KIND_COLORS[v] || '#ccc'};font-weight:600">${esc(t(KIND_LABELS[v] || v))}</span>${r.bell === false ? ` <span data-muted title="${esc(t('Über die Glocke abgewählt (SETTINGS › Benachrichtigungen): kein Popup, zählt nicht im 🔔'))}">🔕</span>` : ''}` },
      { key: 'title', label: t('Alarm'), left: true, lbl: true },
      { key: 'text', label: 'Details', left: true, html: true, fmt: (v) => `<span style="white-space:pre-line">${esc(v || '')}</span>` }, // RSL-Meldungen mehrzeilig
      { key: 'delivery', label: t('Zustellung'), left: true, fmt: (v) => deliveryText(v) },
      { key: 'ackedAt', label: 'Status', left: true, html: true, sort: false, fmt: (v, r) => (v ? `<span class="dim" title="${esc(t('quittiert {time}', { time: dt(v) }))}">✓ ${t('quittiert')}</span>` : `<button type="button" data-ack="${esc(r.id)}" title="${esc(t('Als gesehen markieren'))}">${t('Quittieren')}</button>`) },
    ], { max: 1000, onRow: (r) => { const tg = alertTarget(r); if (tg) ctx.go(tg.cmd); } }));
    // Klick auf die Zeile öffnet die passende App (Quittieren-Knopf nicht: der Klick wird vorher abgefangen)
    for (const tr of body.querySelectorAll('tr[data-i]')) {
      const tg = alertTarget(rows[+tr.dataset.i]);
      if (tg) { tr.title = t('Öffnen in {app}', { app: tg.label }); tr.style.cursor = 'pointer'; tr.dataset.jump = tg.cmd; }
    }
  };
  body.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ack]');
    if (b) { e.stopPropagation(); ack({ id: b.dataset.ack }); return; }
    if (e.target.closest('button, a, input, select')) e.stopPropagation(); // andere Bedienelemente: kein Sprung
  }, true);
  const sel = document.createElement('select');
  sel.name = 'filter';
  for (const [v, l] of [['all', 'Alle'], ['open', 'Unquittiert'], ['price', 'Kurs'], ['gsw', 'GSW'], ['rslSell', 'RSL Verkauf'], ['rslBuy', 'RSL Kauf-Kandidat']]) { const o = document.createElement('option'); o.value = v; o.textContent = t(l); sel.append(o); }
  sel.onchange = () => { filter = sel.value; if (data) paint(); };
  const check = btn(t('Jetzt prüfen'), async () => {
    check.disabled = true; check.textContent = t('Prüfe …');
    try { const r = await api.post('/api/status-alerts/check'); ctx.toast(r.new ? t('{n} neue Status-Alarme', { n: r.new }) : t('Keine neuen Status-Alarme')); }
    catch (e) { ctx.toast(t('Prüfung fehlgeschlagen: {msg}', { msg: e.message }), true); }
    check.disabled = false; check.textContent = t('Jetzt prüfen');
    if (ctx.live()) load();
  }, t('GSW und RSL jetzt auswerten (sonst stündlich und nach EU-/US-Schluss)'));
  const reset = btn(t('Reset all alerts'), async () => {
    if (!window.confirm(t('Alle Alarme zurücksetzen?\n\nLöscht alle Status-Alarme (GSW, RSL) samt gespeicherter letzter Stände und blendet bisherige Kursalarm-Meldungen hier aus. Ausgelöste „einmalig“-Kursalarme (ALRT) werden wieder aktiv, sonst bleiben die Definitionen unverändert. Danach werden alle Quellen sofort geprüft; der aktuelle Zustand (fällige Swaps, aktive Verkaufssignale, aktuelle Kauf-Kandidaten, erfüllte Kursalarme) wird neu gemeldet – über Glocke, Mail und Telegram je Auswahl in SETTINGS › Benachrichtigungen.'))) return;
    reset.disabled = check.disabled = true; reset.textContent = t('Setze zurück …');
    try { const r = await api.post('/api/status-alerts/reset'); const errs = Object.keys(r.errors || {}); ctx.toast(`${t('Zurückgesetzt: {n} Status-Alarme neu gemeldet', { n: r.new })}${r.rearmed ? ` · ${t('{n} Kursalarm(e) wieder aktiv', { n: r.rearmed })}` : ''}${errs.length ? ` · ${t('Fehler bei {list}', { list: errs.join(', ') })}` : ''}`, !!errs.length); }
    catch (e) { ctx.toast(t('Reset fehlgeschlagen: {msg}', { msg: e.message }), true); }
    reset.disabled = check.disabled = false; reset.textContent = t('Reset all alerts');
    if (ctx.live()) load();
  }, t('Alle Status-Alarme und gespeicherten Stände löschen und sofort neu prüfen: der aktuelle Zustand wird neu gemeldet'));
  head.append(html(`<label>${t('Anzeigen')}</label>`), sel, btn(t('Alle quittieren'), () => ack({ all: true })), check, reset);
  const onAlert = () => ctx.live() && load();
  window.addEventListener('amber:alert', onAlert);
  window.addEventListener('amber:alerts-count', onAlert);
  ctx.onCleanup?.(() => { window.removeEventListener('amber:alert', onAlert); window.removeEventListener('amber:alerts-count', onAlert); });
  await load();
}

export default [
  {
    id: 'ALERTS', name: 'Alerts · price and status alerts with acknowledge', group: 'Workspace', needs: false,
    help: 'One list: price alerts (ALRT) and status alerts – GSW: swap due, swap booked, postponed swap dropped; RSL26: sell signal of an open position (rank/RRG exit, RS < benchmark, trailing stop), new buy candidate for a free slot. Clicking a row opens the app for it (RSL26 with the ticker highlighted, GSW with the lot symbol highlighted, a price alert as price chart GP). Acknowledge one or all; the red counter at the top shows the unacknowledged ones. Checked hourly, after the EU (17:45) and US close (22:20, Berlin) and after new prices, or “Check now”. “Reset all alerts” deletes all status alerts and saved states, turns triggered “once” price alerts back on and then reports the current state again. Rule: no or a different state → new message (also on the very first run). The bell (popup + 🔔) can be turned off per type; those turned off are listed with 🔕. Mail/Telegram: SETTINGS › Notifications.',
    source: 'data/alert-log.json (price alerts), data/status-alerts.json (status alerts); GSW book, RSL book, prices from the cache',
    render,
  },
];
