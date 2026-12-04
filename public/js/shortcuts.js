// Keyboard shortcuts of Amber Terminal (source of KEYS/TASTEN and the “?” overview), in English; German in
// public/i18n/de/shell.js (meta.js translates them). Keep in step with new shortcuts in app.js.
export const SHORTCUTS = [
  ['Command line', 'Enter', 'Run the command (GO), e.g. AAPL US EQUITY DES or RSL26 SPX'],
  ['Command line', '/', 'Focus the top command line (when not typing in an input field)'],
  ['Command line', '↑ / ↓', 'Pick in the suggestion list (security and function search)'],
  ['Command line', 'Tab', 'Take the marked or the first suggestion'],
  ['Command line', 'Enter (suggestion marked)', 'Take the marked suggestion'],
  ['Navigation', 'Esc', 'Close the suggestions; otherwise one view back in the active panel (also outside the command line)'],
  ['Navigation', '◂ (panel bar)', 'One view back (history up to 50 steps per panel), e.g. from the chart back to RSL26'],
  ['Panels', 'Ctrl/Cmd + 1 … 4', 'Activate panel 1–4 and focus its command line (visible panels only)'],
  ['Panels', 'Click into the panel', 'Activate the panel (the top command runs in the active panel)'],
  ['Panels', 'Double-click the panel title / max button', 'Maximise the panel, or back'],
  ['Panels', 'LAYOUT 1 · 2 · 4 (command) / buttons 1 2 4', 'Grid with 1, 2 or 4 panels'],
  ['Help', 'F1', 'HELP: all functions'],
  ['Help', '?', 'This shortcut overview (when not in an input field); also the command KEYS or TASTEN'],
  ['Yellow keys', 'F2', 'Add GOVT to the command line'],
  ['Yellow keys', 'F8', 'Add EQUITY'],
  ['Yellow keys', 'F9', 'Add CMDTY'],
  ['Yellow keys', 'F10', 'Add INDEX'],
  ['Yellow keys', 'F11', 'Add CRNCY'],
  ['RSL26', 'Click a row of the ranking', 'Opens TICKER GP (chart); back with Esc or ◂'],
  ['RSL26', 'Enter in the form', 'Refresh (like the “Refresh” button)'],
  ['GSW', 'GSW (command)', 'Gold/silver swap: signal, thresholds, holdings with swap button, charts; settings at the top (⚙)'],
  ['GSW', 'Enter in the form', 'Send buy, sell, swap or settings (swap and sell ask first)'],
  ['GSW', 'GSWBT (command)', 'GSW backtest: grid, robust ranking, walk-forward, OOS; clicking a grid row works out that cell in detail'],
  ['ALERTS', 'ALERTS (command) or 🔔 in the top bar', 'Price and status alerts (GSW, RSL) with acknowledge; mail/Telegram under SETTINGS › Notifications'],
];
/** True, wenn der Fokus in einem Feld liegt, in dem getippt wird (dann keine Einzeltasten-Kürzel). */
export function isTyping(el) {
  if (!el) return false;
  const t = String(el.tagName || '').toUpperCase();
  return t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT' || !!el.isContentEditable;
}
