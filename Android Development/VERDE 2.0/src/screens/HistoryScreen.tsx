// Scan history: every item scanned on this phone, newest first. Kept on the phone only.

import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import React, { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { BrandHeader } from '../components/BrandHeader';
import { Icon } from '../components/Icon';
import { Body, Button, Card, Screen } from '../components/ui';
import { formatWhen, type ScanRecord } from '../logic/history';
import { BINS } from '../logic/waste';
import { useHistory } from '../state/history';
import { useSettings } from '../state/settings';
import { binColour } from '../theme/colors';
import type { TabParams } from '../../App';

type Props = BottomTabScreenProps<TabParams, 'History'>;

function Row({ scan, now, onOpen }: { scan: ScanRecord; now: number; onOpen: () => void }) {
  const { palette } = useSettings();
  const [photoFailed, setPhotoFailed] = useState(false);
  const colour = binColour(scan.bin, palette);
  const sure = scan.confidence != null ? ` · ${Math.round(scan.confidence * 100)}% sure` : '';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${scan.label}, ${BINS[scan.bin].shortLabel}, ${formatWhen(scan.at, now)}. Open`}
      onPress={onOpen}
      style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
    >
    <Card style={styles.row}>
      {scan.photoUri && !photoFailed ? (
        <Image
          source={{ uri: scan.photoUri }}
          onError={() => setPhotoFailed(true)}
          style={styles.thumb}
          accessibilityLabel="Photo of the scanned item"
        />
      ) : (
        <View style={[styles.thumb, styles.thumbEmpty, { backgroundColor: palette.surfaceAlt }]}>
          <Icon name="img" size={22} color={palette.textMuted} />
        </View>
      )}
      <View style={{ flex: 1 }}>
        <Text style={[styles.label, { color: palette.text }]}>{scan.label}</Text>
        <View style={styles.binLine}>
          <View style={[styles.dot, { backgroundColor: colour }]} />
          <Text style={{ color: palette.text, fontSize: 13 }}>{BINS[scan.bin].shortLabel}</Text>
        </View>
        <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 2 }}>
          {formatWhen(scan.at, now)}
          {sure}
          {scan.uncertain ? ' · not sure' : ''}
          {scan.source === 'phone' ? ' · on phone' : ' · on the Pi'}
        </Text>
      </View>
      <Icon name="next" size={20} color={palette.textMuted} />
    </Card>
    </Pressable>
  );
}

export function HistoryScreen({ navigation }: Props) {
  const { scans, clearScans } = useHistory();
  const isFocused = useIsFocused();
  const [confirm, setConfirm] = useState(false);
  const now = Date.now();

  useEffect(() => {
    if (!isFocused) setConfirm(false);
  }, [isFocused]);

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.scroll}>
        <BrandHeader
          title="Scan history"
          subtitle={scans.length ? `${scans.length} scan${scans.length === 1 ? '' : 's'} saved on this phone` : undefined}
          onBack={() => navigation.navigate('Profile')}
          backLabel="Back to Profile"
        />
        {scans.length === 0 ? (
          <Card>
            <Body>No scans yet. Scan an item and it will show up here.</Body>
            <View style={{ marginTop: 12 }}>
              <Button label="Scan an item" onPress={() => navigation.navigate('Scan')} />
            </View>
          </Card>
        ) : (
          <>
            {scans.map((s) => (
              <Row key={s.id} scan={s} now={now} onOpen={() => navigation.navigate('ScanDetail', { id: s.id })} />
            ))}
            <Button
              kind="secondary"
              label={confirm ? 'Tap again to clear the history' : 'Clear scan history'}
              onPress={() => {
                if (confirm) {
                  clearScans();
                  setConfirm(false);
                } else {
                  setConfirm(true);
                }
              }}
            />
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 20, gap: 12, paddingBottom: 40 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  thumb: { width: 56, height: 56, borderRadius: 12 },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 16, fontWeight: '800' },
  binLine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
