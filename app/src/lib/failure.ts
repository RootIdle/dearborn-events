/**
 * When something the person did doesn't go through: one plain message, never raw server text.
 * Messages our own database functions raise for people (blocked words, limits) are written to be read, so those
 * pass through; anything technical (codes, tokens, SQL, network internals) becomes "Check your connection".
 */
import { Alert } from 'react-native';

import { t } from '@/i18n';

const TECHNICAL = /jwt|token|pgrst|postgres|sql|relation|function|column|violates|duplicate key|permission denied|syntax|undefined|null|json|fetch|network request|timeout|timed out|status code|\b[45]\d\d\b|exception|stack/i;

/** Words for an error a person can act on. */
export function friendlyError(e: unknown): string {
  const raw = e instanceof Error ? e.message : typeof e === 'string' ? e : '';
  if (/expired|invalid.*(otp|token|code)|otp.*invalid/i.test(raw)) return t('signIn.codeInvalid');
  if (/rate limit|too many/i.test(raw)) return t('signIn.tooMany');
  const msg = raw.trim();
  if (msg && msg.length <= 160 && /\s/.test(msg) && !TECHNICAL.test(msg)) return msg;
  return t('states.saveFailed');
}

/** "That didn't go through" with what to do next. */
export function showFailure(e?: unknown) {
  Alert.alert(t('states.saveFailedTitle'), friendlyError(e));
}

/** Run an action; if it fails, say so (and pass the error on as handled). */
export function attempt<T>(p: Promise<T>): Promise<T | undefined> {
  return p.catch((e) => {
    showFailure(e);
    return undefined;
  });
}
