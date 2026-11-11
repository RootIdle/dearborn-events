/**
 * On an event that's on now, for someone with an RSVP: their check-in code (QR and 8 characters, for the door),
 * "Check in here" (within 300 m, location used once), and once checked in, a quick vibe report.
 */
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { Text } from '@/components/themed-text';
import { Button, Card } from '@/components/ui';
import { useAsync } from '@/hooks/use-async';
import { t } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { checkIn, reportVibe } from '@/lib/social';
import { useTheme } from '@/lib/theme';

export function CheckInCard({ eventId, checkedIn, onChange }: { eventId: string; checkedIn: boolean; onChange: () => void }) {
  const p = useTheme();
  const [busy, setBusy] = useState(false);
  const [vibe, setVibe] = useState<{ crowd: number; line: number; energy: number }>({ crowd: 3, line: 2, energy: 3 });
  const { data: code } = useAsync(async () => {
    const { data } = await supabase.rpc('my_checkin_code', { p_event: eventId });
    return (data as string | null) ?? null;
  }, [eventId]);

  const here = async () => {
    setBusy(true);
    try {
      const r = await checkIn(eventId);
      const msg = { ok: t('checkIn.done'), already: t('checkIn.done'), too_far: t('checkIn.tooFar'), not_live: t('checkIn.notNow'), no_location: t('checkIn.noLocation'), denied: t('checkIn.denied') }[r];
      if (r !== 'ok') Alert.alert(t('checkIn.title'), msg);
      onChange();
    } catch (e) {
      Alert.alert(t('states.loadError'), e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ gap: 14 }}>
      <Text variant="section">{checkedIn ? t('checkIn.done') : t('checkIn.title')}</Text>
      {!checkedIn ? (
        <>
          {code ? (
            <View style={styles.codeRow}>
              <View style={[styles.qr, { backgroundColor: '#FFFFFF' }]}>
                <QRCode value={`ED:${code}`} size={112} />
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <Text variant="caption" color="muted">
                  {t('checkIn.yourCode')}
                </Text>
                <Text variant="title" style={{ letterSpacing: 2 }} selectable maxFontSizeMultiplier={1.2}>
                  {code}
                </Text>
                <Text variant="caption" color="muted">
                  {t('checkIn.codeHint')}
                </Text>
              </View>
            </View>
          ) : null}
          <Button label={t('checkIn.here')} icon="location.fill" onPress={here} loading={busy} />
        </>
      ) : (
        <>
          {(['crowd', 'line', 'energy'] as const).map((k) => (
            <View key={k} style={{ gap: 6 }}>
              <Text variant="caption" color="muted">
                {t(k === 'line' ? 'ev.line' : `ev.${k}`)}
              </Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Pressable
                    key={n}
                    onPress={() => setVibe((v) => ({ ...v, [k]: n }))}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: vibe[k] === n }}
                    accessibilityLabel={t(`vibe.${k}${n}` as never)}
                    style={[styles.dot, { backgroundColor: vibe[k] >= n ? p.accent : p.chip }]}
                  />
                ))}
                <Text variant="caption" style={{ marginStart: 6, alignSelf: 'center' }}>
                  {t(`vibe.${k}${vibe[k]}` as never)}
                </Text>
              </View>
            </View>
          ))}
          <Button
            label={t('vibe.report')}
            variant="inverse"
            onPress={() => reportVibe(eventId, vibe.crowd, vibe.line, vibe.energy).then(() => Alert.alert(t('vibe.thanks')), (e) => Alert.alert(String(e.message ?? e)))}
          />
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  codeRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  qr: { padding: 8, borderRadius: 12 },
  dot: { width: 36, height: 36, borderRadius: 10 },
});
