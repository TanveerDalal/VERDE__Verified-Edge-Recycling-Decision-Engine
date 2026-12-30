// One scan from the history, looked at again: the photo, the bin, when and how sure, Verde's advice for that kind of
// item, and questions to ask Verde about it (they open Ask and send straight away). Kept on the phone only.

import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import React, { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { BrandHeader } from '../components/BrandHeader';
import { Icon } from '../components/Icon';
import { Body, Button, Card, Screen } from '../components/ui';
import { findScan, formatWhen, historyQuestions } from '../logic/history';
import { BINS, CLASSES } from '../logic/waste';
import { useHistory } from '../state/history';
import { useSettings } from '../state/settings';
import { binColour } from '../theme/colors';
import type { TabParams } from '../../App';

export function ScanDetailScreen({ navigation, route }: BottomTabScreenProps<TabParams, 'ScanDetail'>) {
  const { palette } = useSettings();
  const { scans, deleteScan } = useHistory();
  const isFocused = useIsFocused();
  const [photoFailed, setPhotoFailed] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const scan = findScan(scans, route.params?.id);

  useEffect(() => {
    if (!isFocused) setConfirm(false);
  }, [isFocused]);
  useEffect(() => setPhotoFailed(false), [scan?.id]);

  const back = () => navigation.navigate('History');

  if (!scan) {
    return (
      <Screen>
        <ScrollView contentContainerStyle={styles.scroll}>
          <BrandHeader title="Scan details" onBack={back} backLabel="Back to Scan history" />
          <Card>
            <Text style={[styles.title, { color: palette.text }]}>This scan is not on this phone</Text>
            <Body muted>It may have been deleted.</Body>
            <View style={{ marginTop: 12 }}>
              <Button label="Back to Scan history" onPress={back} />
            </View>
          </Card>
        </ScrollView>
      </Screen>
    );
  }

  const colour = binColour(scan.bin, palette);
  const advice = CLASSES[scan.classId]?.advice;
  const sure = scan.confidence != null ? ` · ${Math.round(scan.confidence * 100)}% sure` : '';
  const when = `Scanned ${formatWhen(scan.at, Date.now())}${sure}${scan.uncertain ? ' · not sure' : ''}${
    scan.source === 'phone' ? ' · on phone' : ' · on the Pi'
  }`;

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.scroll}>
        <BrandHeader title="Scan details" onBack={back} backLabel="Back to Scan history" />

        {scan.photoUri && !photoFailed ? (
          <Image
            source={{ uri: scan.photoUri }}
            onError={() => setPhotoFailed(true)}
            style={styles.photo}
            accessibilityLabel="Photo of the scanned item"
          />
        ) : (
          <View style={[styles.photo, styles.photoEmpty, { backgroundColor: palette.surfaceAlt }]}>
            <Icon name="img" size={40} color={palette.textMuted} />
          </View>
        )}

        <Card>
          <Text accessibilityRole="header" style={[styles.item, { color: palette.text }]}>
            {scan.label}
          </Text>
          <View style={styles.binLine}>
            <View style={[styles.dot, { backgroundColor: colour }]} />
            <Text style={{ color: palette.text, fontSize: 15, fontWeight: '700' }}>{BINS[scan.bin].label}</Text>
          </View>
          <Text style={{ color: palette.textMuted, fontSize: 13, marginTop: 6 }}>{when}</Text>
          {advice ? <Body>{advice}</Body> : null}
        </Card>

        <Text style={[styles.section, { color: palette.textMuted }]}>ASK VERDE ABOUT IT</Text>
        {historyQuestions(scan).map((q) => (
          <Pressable
            key={q}
            accessibilityRole="button"
            accessibilityLabel={`Ask Verde: ${q}`}
            onPress={() => navigation.navigate('Ask', { prefill: q })}
            style={({ pressed }) => [
              styles.question,
              { backgroundColor: palette.surface, borderColor: palette.border, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Icon name="chat" size={22} color={palette.accent} />
            <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600', flex: 1 }}>{q}</Text>
            <Icon name="next" size={20} color={palette.textMuted} />
          </Pressable>
        ))}

        <Button label="Scan it again" onPress={() => navigation.navigate('Scan')} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={confirm ? 'Tap again to delete this scan' : 'Delete this scan'}
          onPress={() => {
            if (confirm) {
              deleteScan(scan.id);
              setConfirm(false);
              back();
            } else {
              setConfirm(true);
            }
          }}
          style={styles.delete}
        >
          <Text style={{ color: palette.danger, fontSize: 14, fontWeight: '700' }}>
            {confirm ? 'Tap again to delete this scan' : 'Delete this scan'}
          </Text>
        </Pressable>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 20, gap: 12, paddingBottom: 40 },
  title: { fontSize: 18, fontWeight: '800' },
  photo: { width: '100%', height: 220, borderRadius: 18 },
  photoEmpty: { alignItems: 'center', justifyContent: 'center' },
  item: { fontSize: 24, fontWeight: '800' },
  binLine: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  section: { fontSize: 12, fontWeight: '700', marginTop: 6, letterSpacing: 0.5 },
  question: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, borderWidth: 1, padding: 14 },
  delete: { alignItems: 'center', paddingVertical: 12 },
});
