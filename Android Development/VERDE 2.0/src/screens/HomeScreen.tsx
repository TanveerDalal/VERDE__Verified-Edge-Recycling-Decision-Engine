// Home: the first page, and the only page with the VERDE icon top left. A big Scan card (it shows the camera and model Scan will use),
// Ask Verde, and the cards from the design. Bin day, "sorted right", the streak and the map card are example
// content until there is real data behind them.

import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { BrandHeader } from '../components/BrandHeader';
import { Icon } from '../components/Icon';
import { Card, Screen } from '../components/ui';
import { greeting } from '../logic/greeting';
import { useSettings } from '../state/settings';
import type { TabParams } from '../../App';

type Props = BottomTabScreenProps<TabParams, 'Home'>;

const ASK_NAME = { phone: 'Llama 3.2 1B on this phone', pi: 'Llama 3.1 8B on the Pi', builtin: 'built-in answers' } as const;

const SORTED_RIGHT = 0.92; // example
const RING_R = 19;
const RING_LEN = 2 * Math.PI * RING_R;

export function HomeScreen({ navigation }: Props) {
  const { settings, palette } = useSettings();
  const cam = settings.cameraSource;
  const mod = settings.modelSource;
  const chipText = `${cam === 'phone' ? 'Phone camera' : 'Pi camera'}, ${mod === 'phone' ? 'phone model' : 'Pi model'}`;

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.scroll}>
        <BrandHeader logo eyebrow="VERDE" title={greeting(new Date().getHours())} />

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
          <Card style={[styles.stat, { flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
            <View accessible accessibilityLabel="92 percent sorted right this month, example">
              <Svg width={52} height={52} viewBox="0 0 48 48">
                <Circle cx={24} cy={24} r={RING_R} stroke={palette.surfaceAlt} strokeWidth={5} fill="none" />
                <Circle
                  cx={24}
                  cy={24}
                  r={RING_R}
                  stroke={palette.accent}
                  strokeWidth={5}
                  fill="none"
                  strokeLinecap="round"
                  strokeDasharray={`${RING_LEN * SORTED_RIGHT} ${RING_LEN}`}
                  transform="rotate(-90 24 24)"
                />
              </Svg>
              <Text style={[styles.ringText, { color: palette.text }]}>92%</Text>
            </View>
            <Text style={{ color: palette.textMuted, fontSize: 12, flex: 1 }}>Sorted right this month · example</Text>
          </Card>
          <Card style={styles.stat}>
            <Text style={{ color: palette.accent, fontSize: 26, fontWeight: '800' }}>
              12 <Text style={{ color: palette.text, fontSize: 13, fontWeight: '600' }}>day streak</Text>
            </Text>
            <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 6 }}>3.4 kg kept from landfill · example</Text>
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
              <View style={{ position: 'absolute', right: 14, top: 8 }}>
                <Icon name="pin" size={26} color={palette.accent} strokeWidth={2} />
              </View>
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
  ringText: { position: 'absolute', left: 0, right: 0, top: 18, textAlign: 'center', fontSize: 12, fontWeight: '800' },
  map: { height: 92 },
  pathDot: { position: 'absolute', width: 7, height: 7, borderRadius: 4 },
  mapFoot: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14 },
  go: { borderRadius: 10, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 8 },
});
