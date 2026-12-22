// "Legal and privacy" and "About VERDE", opened from the Account page.
// The privacy text is a plain-words draft of what the app does today. It still needs a proper privacy notice
// before other people use VERDE.

import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import React from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { BrandHeader } from '../components/BrandHeader';
import { Body, Card, Screen } from '../components/ui';
import { useSettings } from '../state/settings';
import type { TabParams } from '../../App';
import pkg from '../../package.json';

export const APP_VERSION: string = pkg.version;

type Props = BottomTabScreenProps<TabParams, 'Info'>;

const LEGAL: { title: string; text: string }[] = [
  {
    title: 'What stays on this phone',
    text: 'Your settings, name, email, scan history, reports and feedback notes are saved on this phone only.',
  },
  {
    title: 'When a photo leaves the phone',
    text: 'With the phone camera and the phone model, a photo never leaves the phone. If you choose the Pi model or the Pi camera, the photo goes to your own Raspberry Pi over your Wi-Fi.',
  },
  {
    title: 'Questions to Verde',
    text: 'With Llama 3.2 1B on the phone, your question is answered on the phone. With Llama on the Pi, the question goes to your Raspberry Pi.',
  },
  {
    title: 'WhatsApp',
    text: 'WhatsApp messages travel through WhatsApp to the Pi. In Phone mode the Pi hands the question to this phone to answer.',
  },
  {
    title: 'Still to do',
    text: 'This is a draft in plain words. VERDE needs a proper privacy notice, and a clear consent step before any scan is uploaded to improve the model.',
  },
];

export function InfoScreen({ navigation, route }: Props) {
  const { palette } = useSettings();
  const kind = route.params?.kind ?? 'about';

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.scroll}>
        <BrandHeader
          title={kind === 'legal' ? 'Legal and privacy' : 'About VERDE'}
          onBack={() => navigation.navigate('Account')}
          backLabel="Back to Account"
        />
        {kind === 'legal' ? (
          LEGAL.map((b) => (
            <Card key={b.title}>
              <Text style={[styles.title, { color: palette.text }]}>{b.title}</Text>
              <Body muted>{b.text}</Body>
            </Card>
          ))
        ) : (
          <>
            <Card>
              <Text style={[styles.title, { color: palette.text }]}>VERDE</Text>
              <Body>Verified Edge Recycling Decision Engine</Body>
              <Body muted style={{ marginTop: 8 }}>
                Version {APP_VERSION}
              </Body>
            </Card>
            <Card>
              <Text style={[styles.title, { color: palette.text }]}>What runs where</Text>
              <Body muted>
                Scan model: EfficientNet-B0, on this phone or on the Raspberry Pi. Ask Verde: Llama 3.2 1B on this phone or Llama
                3.1 8B on the Pi, always with checked UK recycling facts.
              </Body>
            </Card>
            <Card>
              <Text style={[styles.title, { color: palette.text }]}>Where it came from</Text>
              <Body muted>An MSc Artificial Intelligence project at Anglia Ruskin University.</Body>
            </Card>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 20, gap: 14, paddingBottom: 40 },
  title: { fontSize: 16, fontWeight: '800', marginBottom: 6 },
});
