// Activity score: simple numbers worked out from the scans saved on this phone. It counts what you scan and how
// often. It can't know whether an answer was right, so it never says "sorted right".

import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { BrandHeader } from '../components/BrandHeader';
import { Body, Button, Card, Screen } from '../components/ui';
import { computeStats } from '../logic/history';
import { useHistory } from '../state/history';
import { useSettings } from '../state/settings';
import type { TabParams } from '../../App';

type Props = BottomTabScreenProps<TabParams, 'Score'>;

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function Stat({ value, label }: { value: string; label: string }) {
  const { palette } = useSettings();
  return (
    <Card style={{ flex: 1, minWidth: 140 }}>
      <Text style={{ color: palette.accent, fontSize: 30, fontWeight: '800' }}>{value}</Text>
      <Text style={{ color: palette.textMuted, fontSize: 13, marginTop: 2 }}>{label}</Text>
    </Card>
  );
}

export function ScoreScreen({ navigation }: Props) {
  const { palette } = useSettings();
  const { scans } = useHistory();
  const now = Date.now();
  const stats = computeStats(scans, now);
  const peak = Math.max(1, ...stats.last7);
  const today = new Date(now).getDay();

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.scroll}>
        <BrandHeader title="Activity score" onBack={() => navigation.navigate('Profile')} backLabel="Back to Profile" />
        {stats.total === 0 ? (
          <Card>
            <Body>Nothing to count yet. Scan an item and your streak starts here.</Body>
            <View style={{ marginTop: 12 }}>
              <Button label="Scan an item" onPress={() => navigation.navigate('Scan')} />
            </View>
          </Card>
        ) : (
          <>
            <View style={styles.pair}>
              <Stat value={String(stats.thisMonth)} label="scans this month" />
              <Stat value={String(stats.streak)} label="day streak" />
            </View>
            <View style={styles.pair}>
              <Stat value={String(stats.total)} label="scans saved on this phone" />
              <Stat
                value={stats.keptOutOfGeneral == null ? '–' : `${Math.round(stats.keptOutOfGeneral * 100)}%`}
                label="sent to recycling or reuse, not general waste"
              />
            </View>
            <Card>
              <Text style={{ color: palette.text, fontSize: 15, fontWeight: '800', marginBottom: 12 }}>Last 7 days</Text>
              <View style={styles.bars} accessible accessibilityLabel={`Scans in the last 7 days: ${stats.last7.join(', ')}`}>
                {stats.last7.map((n, i) => (
                  <View key={i} style={styles.barCol}>
                    <View style={styles.barTrack}>
                      <View
                        style={{
                          height: n === 0 ? 3 : Math.max(8, (n / peak) * 70),
                          borderRadius: 4,
                          backgroundColor: n === 0 ? palette.surfaceAlt : palette.accent,
                        }}
                      />
                    </View>
                    <Text style={{ color: palette.textMuted, fontSize: 11 }}>{DAY_LETTERS[(today - 6 + i + 7) % 7]}</Text>
                  </View>
                ))}
              </View>
            </Card>
            <Body muted style={{ fontSize: 13 }}>
              Worked out from the scans saved on this phone. It counts what you scan, it can't tell if an answer was right.
            </Body>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 20, gap: 12, paddingBottom: 40 },
  pair: { flexDirection: 'row', gap: 12, flexWrap: 'wrap' },
  bars: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 6 },
  barCol: { flex: 1, alignItems: 'center', gap: 6 },
  barTrack: { height: 74, justifyContent: 'flex-end', width: '100%' },
});
