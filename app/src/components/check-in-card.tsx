/**
 * On an event that's on now, for someone with an RSVP: their check-in code (QR and 8 characters, for the door),
 * "Check in here" (within 300 m, location used once), and once checked in, Share a tip for Dearborn Pulse.
 */
import { useState } from 'react';
import { router } from 'expo-router';
import { Alert, StyleSheet, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { Text } from '@/components/themed-text';
import { Button, Card } from '@/components/ui';
import { useAsync } from '@/hooks/use-async';
import { t } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { checkIn } from '@/lib/social';
import { showFailure } from '@/lib/failure';

export function CheckInCard({ eventId, checkedIn, onChange }: { eventId: string; checkedIn: boolean; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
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
      showFailure(e);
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
        <Button label={t('cir.shareTip')} icon="plus.bubble.fill" variant="inverse" onPress={() => router.push({ pathname: '/tip', params: { event: eventId } })} />
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  codeRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  qr: { padding: 8, borderRadius: 12 },
});
