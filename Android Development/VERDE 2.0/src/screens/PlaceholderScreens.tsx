// Map and Bin days are in the design but need real data (council collection dates, recycling points).
// Until then they show clearly labelled example content, so nobody mistakes it for the real thing.

import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Body, Card, H1, Screen } from '../components/ui';
import { useSettings } from '../state/settings';

function ExampleNote() {
  const { palette } = useSettings();
  return (
    <View style={[styles.note, { backgroundColor: palette.accentSoft, borderColor: palette.border }]}>
      <Text style={{ color: palette.text, fontSize: 13 }}>Example data only. The real thing comes in a later update.</Text>
    </View>
  );
}

export function MapScreen() {
  const { palette } = useSettings();
  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.scroll}>
        <H1>Map</H1>
        <ExampleNote />
        <Card>
          <Text style={[styles.title, { color: palette.text }]}>Nearest recycling point</Text>
          <Body muted>350 m, 4 minute walk</Body>
        </Card>
        <Card>
          <Text style={[styles.title, { color: palette.text }]}>Hazardous items</Text>
          <Body muted>Batteries, paint and bulbs will point to the nearest drop-off here.</Body>
        </Card>
      </ScrollView>
    </Screen>
  );
}

const DAYS = [
  { when: 'Tomorrow', what: 'Blue bin (recycling)' },
  { when: 'Next week', what: 'Black bin (general waste)' },
  { when: 'In two weeks', what: 'Green bin (garden and food)' },
];

export function BinDaysScreen() {
  const { palette } = useSettings();
  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.scroll}>
        <H1>Bin days</H1>
        <ExampleNote />
        {DAYS.map((d) => (
          <Card key={d.when}>
            <Text style={{ color: palette.textMuted, fontSize: 12, fontWeight: '700' }}>{d.when.toUpperCase()}</Text>
            <Text style={[styles.title, { color: palette.text, marginTop: 4 }]}>{d.what}</Text>
          </Card>
        ))}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 20, gap: 14, paddingBottom: 40 },
  title: { fontSize: 16, fontWeight: '800' },
  note: { borderRadius: 12, borderWidth: 1, padding: 10 },
});
