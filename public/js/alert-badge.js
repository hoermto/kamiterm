// 🔔 in der Kopfzeile (AT-23): immer sichtbar. 0 bzw. unbekannt = Glocke ohne Zahl in Terminal-Farbe (quiet),
// > 0 = rote Alarm-Optik mit Zahl. Gezählt werden nur Typen, die über die Glocke gemeldet werden (🔕-Typen nicht).
import { t } from "./i18n.js";

export function alertBadgeState(n) {
  const k = Number(n);
  const open = n != null && Number.isFinite(k) && k > 0;
  return {
    quiet: !open,
    text: open ? `🔔 ${k}` : '🔔',
    title: open ? `${t(k === 1 ? '{n} unacknowledged alert (price + status)' : '{n} unacknowledged alerts (price + status)', { n: k })} · ${t('click opens ALERTS')}`
      : `${n == null ? t('Alert counter not available') : t('No open alerts')} · ${t('click opens ALERTS')}`,
  };
}
