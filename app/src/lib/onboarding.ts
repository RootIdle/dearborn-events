/**
 * Onboarding progress, kept on the device so a language switch (which re-mounts the app) resumes on the same
 * step, and guests' interests and neighborhoods carry over when they sign in later.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export const ONBOARDED_KEY = 'onboarding.v2.done';
const STEP_KEY = 'onboarding.v2.step';
const PICKS_KEY = 'onboarding.v2.picks';

export type OnboardingPicks = { interests: string[]; hoods: string[] };

export async function isOnboarded(): Promise<boolean> {
  return !!(await AsyncStorage.getItem(ONBOARDED_KEY).catch(() => null));
}
export async function getStep(): Promise<number> {
  return Number((await AsyncStorage.getItem(STEP_KEY).catch(() => null)) ?? 1) || 1;
}
export function setStep(n: number) {
  return AsyncStorage.setItem(STEP_KEY, String(n)).catch(() => {});
}
export async function getPicks(): Promise<OnboardingPicks> {
  const raw = await AsyncStorage.getItem(PICKS_KEY).catch(() => null);
  return raw ? (JSON.parse(raw) as OnboardingPicks) : { interests: [], hoods: [] };
}
export function setPicks(p: OnboardingPicks) {
  return AsyncStorage.setItem(PICKS_KEY, JSON.stringify(p)).catch(() => {});
}
export async function finishOnboarding() {
  await AsyncStorage.multiSet([
    [ONBOARDED_KEY, new Date().toISOString()],
    [STEP_KEY, '1'],
  ]).catch(() => {});
}
