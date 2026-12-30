// Home: the first page, and the only page with the VERDE icon top left. A big Scan card (it shows the camera and model Scan will use),
// Ask Verde, and the cards from the design. Bin day, "sorted right", the streak and the map card are example
// content until there is real data behind them.

import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { useIsFocused } from '@react-navigation/native';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { BrandHeader } from '../components/BrandHeader';
import { HomeMapCard } from '../components/HomeMapCard';
import { Icon } from '../components/Icon';
import { Card, Screen } from '../components/ui';
import { homeDeviceTarget } from '../logic/devices';
import { greeting } from '../logic/greeting';
import { computeStats } from '../logic/history';
import { scansTile, streakTile } from '../logic/homeCards';
import type { LatLon } from '../logic/geo';
import { loadLastSpot } from '../map/lastSpot';
import { useDevices } from '../state/devices';
import { useHistory } from '../state/history';
import { useSettings } from '../state/settings';
import type { TabParams } from '../../App';

type Props = BottomTabScreenProps<TabParams, 'Home'>;

const ASK_NAME = { phone: 'Llama 3.2 1B on this phone', pi: 'Llama 3.1 8B on the Pi', builtin: 'built-in answers' } as const;

// The Verde assistant (talk to the app) is not built yet (SCRUM-36 to 41). Its icon is here so the place in the design is
// taken; tapping it says so instead of pretending.
const ASSISTANT_SOON = 'Verde assistant is coming soon.';

export function HomeScreen({ navigation }: Props) {
  const { settings, palette } = useSettings();
  const cam = settings.cameraSource;
  const mod = settings.modelSource;
  const { devices } = useDevices();
  const { scans } = useHistory();
  const isFocused = useIsFocused();
  const [spot, setSpot] = useState<LatLon | null>(null);
  const stats = useMemo(() => computeStats(scans, Date.now()), [scans, isFocused]);
  const scansT = scansTile(stats);
  const streakT = streakTile(scans, stats, Date.now());

  // The spot you last set on the Map tab, read again each time Home comes back into view.
  useEffect(() => {
    if (!isFocused) return;
    let alive = true;
    loadLastSpot().then((p) => alive && setSpot(p));
    return () => {
      alive = false;
    };
  }, [isFocused]);
  const deviceTarget = homeDeviceTarget(devices);
  const [assistantNote, setAssistantNote] = useState(false);
  const chipText = `${cam === 'phone' ? 'Phone camera' : 'Pi camera'}, ${mod === 'phone' ? 'phone model' : 'Pi model'}`;

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.scroll}>
        <BrandHeader
          logo
          eyebrow="VERDE"
          title={greeting(new Date().getHours())}
          right={
            <View style={styles.topButtons}>
              {deviceTarget ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={deviceTarget.screen === 'Device' ? `My device, ${devices[0].name}` : 'My devices'}
                  onPress={() =>
                    deviceTarget.screen === 'Device'
                      ? navigation.navigate('Device', { id: deviceTarget.id })
                      : navigation.navigate('MyDevices')
                  }
                  style={({ pressed }) => [
                    styles.topButton,
                    { backgroundColor: palette.surface, borderColor: palette.border, opacity: pressed ? 0.85 : 1 },
                  ]}
                >
                  <Icon name="plug" size={22} color={palette.text} />
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Verde assistant, coming soon"
                onPress={() => setAssistantNote(true)}
                style={({ pressed }) => [
                  styles.topButton,
                  { backgroundColor: palette.surface, borderColor: palette.border, opacity: pressed ? 0.85 : 1 },
                ]}
              >
                <Icon name="mic" size={22} color={palette.text} />
              </Pressable>
            </View>
          }
        />
        {assistantNote ? (
          <Text accessibilityLiveRegion="polite" style={{ color: palette.textMuted, fontSize: 13, marginTop: -6 }}>
            {ASSISTANT_SOON}
          </Text>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Scan an item. ${chipText}.`}
          onPress={() => navigation.navigate('Scan')}
          style={({ pressed }) => [styles.scan, { backgroundColor: palette.accent, opacity: pressed ? 0.9 : 1 }]}
        >
          <View style={styles.scanTop}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.scanTitle, { color: palette.onAccent }]}>Scan an item</Text>
              <Text style={{ color: palette.onAccent, fontSize: 14, marginTop: 4 }}>
                Point your camera at anything you want to throw away.
              </Text>
            </View>
            <View style={[styles.camera, { backgroundColor: palette.accentSoft }]}>
              <Icon name="cam" size={26} color={palette.accent} />
            </View>
          </View>
          <View style={[styles.modeChip, { backgroundColor: palette.accentSoft }]}>
            <Icon name={cam === 'phone' ? 'phone' : 'chip'} size={15} color={palette.text} />
            <Icon name="arrow" size={15} color={palette.textMuted} />
            <Icon name={mod === 'phone' ? 'phone' : 'chip'} size={15} color={palette.text} />
            <Text style={{ color: palette.text, fontSize: 12, fontWeight: '700' }}>{chipText}</Text>
          </View>
        </Pressable>

        <Pressable accessibilityRole="button" accessibilityLabel="Ask Verde" onPress={() => navigation.navigate('Ask')}>
          <Card style={styles.rowCard}>
            <View style={[styles.tile, { backgroundColor: palette.surfaceAlt }]}>
              <Text accessible={false} style={styles.emoji}>
                💬
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.cardTitle, { color: palette.text }]}>Ask Verde</Text>
              <Text style={{ color: palette.textMuted, fontSize: 13 }}>Where does a pizza box go? Answers with {ASK_NAME[settings.engine]}.</Text>
            </View>
            <Icon name="next" size={20} color={palette.textMuted} />
          </Card>
        </Pressable>

        <Pressable accessibilityRole="button" accessibilityLabel="Bin days" onPress={() => navigation.navigate('BinDays')}>
          <Card style={styles.rowCard}>
            <View style={[styles.tile, { backgroundColor: '#7DBBFF' }]}>
              <Text accessible={false} style={styles.emoji}>
                🗑️
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: palette.textMuted, fontSize: 11, fontWeight: '700' }}>TOMORROW · EXAMPLE</Text>
              <Text style={[styles.cardTitle, { color: palette.text }]}>Blue bin goes out</Text>
              <Text style={{ color: palette.textMuted, fontSize: 13 }}>Black bin next week</Text>
            </View>
            <Icon name="next" size={20} color={palette.textMuted} />
          </Card>
        </Pressable>

        <View style={styles.pair}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${scansT.big} ${scansT.unit}. ${scansT.small}`}
            onPress={() => navigation.navigate('History')}
            style={styles.stat}
          >
            <Card>
              <Text style={{ color: palette.accent, fontSize: 28, fontWeight: '800' }}>{scansT.big}</Text>
              <Text style={{ color: palette.text, fontSize: 13, fontWeight: '600' }}>{scansT.unit}</Text>
              <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 6 }}>{scansT.small}</Text>
            </Card>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${streakT.big} ${streakT.unit}. ${streakT.small}`}
            onPress={() => navigation.navigate('Score')}
            style={styles.stat}
          >
            <Card>
              <Text style={{ color: palette.accent, fontSize: 28, fontWeight: '800' }}>{streakT.big}</Text>
              <Text style={{ color: palette.text, fontSize: 13, fontWeight: '600' }}>{streakT.unit}</Text>
              <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 6 }}>{streakT.small}</Text>
            </Card>
          </Pressable>
        </View>

        <HomeMapCard spot={spot} onOpen={(go) => navigation.navigate('Map', go ? { chip: 'recycling', go: true } : { chip: 'recycling' })} />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 20, gap: 14, paddingBottom: 30 },
  topButtons: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  topButton: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  scan: { borderRadius: 22, padding: 18, gap: 14 },
  scanTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  scanTitle: { fontSize: 22, fontWeight: '800' },
  camera: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  modeChip: { alignSelf: 'flex-start', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  tile: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 22 },
  cardTitle: { fontSize: 16, fontWeight: '800' },
  pair: { flexDirection: 'row', gap: 12 },
  stat: { flex: 1 },
});
