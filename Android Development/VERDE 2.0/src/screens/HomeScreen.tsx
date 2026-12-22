// Home: the first page. A big Scan card (it shows which mode Scan is in), Ask Verde, and the cards from the design.
// Bin day, "sorted right", the streak and the map card are example content until there is real data behind them.

import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Card, Screen } from '../components/ui';
import { useSettings } from '../state/settings';
import type { TabParams } from '../../App';

type Props = BottomTabScreenProps<TabParams, 'Home'>;

function greeting(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

const ASK_NAME = { phone: 'Llama 3.2 1B on this phone', pi: 'Llama 3.1 8B on the Pi', builtin: 'built-in answers' } as const;

export function HomeScreen({ navigation }: Props) {
  const { settings, palette } = useSettings();
  const phone = settings.scanMode === 'phone';

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View>
          <Text style={{ color: palette.textMuted, fontSize: 13 }}>📍 Cambridge</Text>
          <Text accessibilityRole="header" style={[styles.hello, { color: palette.text }]}>
            {greeting(new Date().getHours())}
          </Text>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Scan an item. ${phone ? 'Phone mode' : 'Pi mode'}.`}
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
              <Text style={{ fontSize: 22 }}>📷</Text>
            </View>
          </View>
          <View style={[styles.modeChip, { backgroundColor: palette.accentSoft }]}>
            <Text style={{ color: palette.text, fontSize: 12, fontWeight: '700' }}>
              {phone ? '📱 Phone mode' : '🦙 Pi mode'}
            </Text>
          </View>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Ask Verde"
          onPress={() => navigation.navigate('Ask')}
        >
          <Card style={styles.rowCard}>
            <Text style={{ fontSize: 24 }}>💬</Text>
            <View style={{ flex: 1 }}>
              <Text style={[styles.cardTitle, { color: palette.text }]}>Ask Verde</Text>
              <Text style={{ color: palette.textMuted, fontSize: 13 }}>Where does a pizza box go? Answers with {ASK_NAME[settings.engine]}.</Text>
            </View>
            <Text style={{ color: palette.textMuted, fontSize: 20 }}>›</Text>
          </Card>
        </Pressable>

        <Pressable accessibilityRole="button" accessibilityLabel="Bin days" onPress={() => navigation.navigate('BinDays')}>
          <Card style={styles.rowCard}>
            <View style={[styles.bin, { backgroundColor: '#7DBBFF' }]}>
              <Text style={{ fontSize: 18 }}>🗑️</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: palette.textMuted, fontSize: 11, fontWeight: '700' }}>TOMORROW · EXAMPLE</Text>
              <Text style={[styles.cardTitle, { color: palette.text }]}>Blue bin goes out</Text>
              <Text style={{ color: palette.textMuted, fontSize: 13 }}>Black bin next week</Text>
            </View>
            <Text style={{ color: palette.textMuted, fontSize: 20 }}>›</Text>
          </Card>
        </Pressable>

        <View style={styles.pair}>
          <Card style={{ flex: 1 }}>
            <Text style={{ color: palette.text, fontSize: 26, fontWeight: '800' }}>92%</Text>
            <View style={[styles.track, { backgroundColor: palette.surfaceAlt }]}>
              <View style={[styles.trackFill, { backgroundColor: palette.accent, width: '92%' }]} />
            </View>
            <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 6 }}>Sorted right this month · example</Text>
          </Card>
          <Card style={{ flex: 1 }}>
            <Text style={{ color: palette.accent, fontSize: 26, fontWeight: '800' }}>
              12 <Text style={{ color: palette.text, fontSize: 13, fontWeight: '600' }}>day streak</Text>
            </Text>
            <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 10 }}>3.4 kg kept from landfill · example</Text>
          </Card>
        </View>

        <Pressable accessibilityRole="button" accessibilityLabel="Nearest recycling point" onPress={() => navigation.navigate('Map')}>
          <Card style={{ padding: 0, overflow: 'hidden' }}>
            <View style={[styles.map, { backgroundColor: palette.accentSoft }]}>
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <View
                  key={i}
                  style={[styles.pathDot, { backgroundColor: palette.accent, left: 16 + i * 24, top: 44 - Math.sin(i / 1.6) * 26 }]}
                />
              ))}
              <Text style={{ position: 'absolute', right: 14, top: 8, fontSize: 20 }}>📍</Text>
            </View>
            <View style={styles.mapFoot}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.cardTitle, { color: palette.text }]}>Nearest recycling point</Text>
                <Text style={{ color: palette.textMuted, fontSize: 13 }}>350 m · 4 min walk · example</Text>
              </View>
              <View style={[styles.go, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }]}>
                <Text style={{ color: palette.text, fontWeight: '700' }}>Go</Text>
              </View>
            </View>
          </Card>
        </Pressable>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 20, gap: 14, paddingBottom: 30 },
  hello: { fontSize: 30, fontWeight: '800', letterSpacing: -0.3 },
  scan: { borderRadius: 22, padding: 18, gap: 14 },
  scanTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  scanTitle: { fontSize: 22, fontWeight: '800' },
  camera: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  modeChip: { alignSelf: 'flex-start', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6 },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardTitle: { fontSize: 16, fontWeight: '800' },
  bin: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  pair: { flexDirection: 'row', gap: 12 },
  track: { height: 6, borderRadius: 3, marginTop: 8, overflow: 'hidden' },
  trackFill: { height: 6, borderRadius: 3 },
  map: { height: 92 },
  pathDot: { position: 'absolute', width: 7, height: 7, borderRadius: 4 },
  mapFoot: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14 },
  go: { borderRadius: 10, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 8 },
});
