// Map, Bin days, Discounts and Inbox are in the design but need real data (council collection dates, recycling points).
// Until then they show clearly labelled example content, so nobody mistakes it for the real thing.

import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { BrandHeader } from '../components/BrandHeader';
import { Body, Card, Screen } from '../components/ui';
import { useSettings } from '../state/settings';
import type { TabParams } from '../../App';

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
        <BrandHeader title="Map" subtitle="Recycling points near you" />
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
        <BrandHeader title="Bin days" subtitle="When each bin goes out" />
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

const EXAMPLES = {
  discounts: {
    title: 'Discounts',
    subtitle: 'Offers for recycling well',
    items: [
      { head: 'Refill shop', body: '10% off when you bring your own container.' },
      { head: 'Council reward', body: 'A thank-you for a 30 day streak.' },
    ],
  },
  inbox: {
    title: 'Inbox',
    subtitle: 'Tips and updates from VERDE',
    items: [
      { head: 'Welcome to VERDE', body: 'Scan an item to see which bin it goes in.' },
      { head: 'New collection days', body: 'Your council changed the Christmas bin days.' },
    ],
  },
} as const;

export function ExampleScreen({ navigation, route }: BottomTabScreenProps<TabParams, 'Example'>) {
  const { palette } = useSettings();
  const e = EXAMPLES[route.params?.kind ?? 'discounts'];
  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.scroll}>
        <BrandHeader title={e.title} subtitle={e.subtitle} onBack={() => navigation.navigate('Profile')} backLabel="Back to Profile" />
        <ExampleNote />
        {e.items.map((i) => (
          <Card key={i.head}>
            <Text style={{ color: palette.textMuted, fontSize: 11, fontWeight: '700' }}>EXAMPLE</Text>
            <Text style={[styles.title, { color: palette.text, marginTop: 4 }]}>{i.head}</Text>
            <Body muted>{i.body}</Body>
          </Card>
        ))}
      </ScrollView>
    </Screen>
  );
}
