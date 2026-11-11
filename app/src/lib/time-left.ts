import { t } from '@/i18n';

/** "2 days", "5 hours", "12 min" until a moment (never negative). */
export function timeLeft(iso: string): string {
  const ms = Math.max(0, new Date(iso).getTime() - Date.now());
  const min = Math.round(ms / 60_000);
  if (min < 60) return t('time.minutes', { count: Math.max(1, min) });
  const h = Math.round(min / 60);
  if (h < 48) return t('time.hours', { count: h });
  return t('time.days', { count: Math.round(h / 24) });
}
