// Shop: strictly for business. It sells Verde devices and holds nothing about devices the user already owns (those
// live in Profile > My devices). Until the first device exists it shows one clearly labelled example card.
// "Tell me when it is ready" only notes the wish on this phone for now: the app has no sign-in or server to send it to
// (SCRUM-42), so the screen says so instead of promising a message.

import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { BrandHeader } from '../components/BrandHeader';
import { Icon } from '../components/Icon';
import { Body, Button, Card, Screen } from '../components/ui';
import { useSettings } from '../state/settings';

export function ShopScreen() {
  const { palette } = useSettings();
  const [noted, setNoted] = useState(false);

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.scroll}>
        <BrandHeader title="Shop" subtitle="Verde devices" />

        <View style={[styles.note, { backgroundColor: palette.accentSoft, borderColor: palette.border }]}>
          <Text style={{ color: palette.text, fontSize: 13 }}>Example only. Nothing can be bought yet.</Text>
        </View>

        <Card>
          <View style={[styles.picture, { backgroundColor: palette.accentSoft }]}>
            <Icon name="shop" size={44} color={palette.accent} strokeWidth={1.6} />
          </View>
          <Text style={{ color: palette.textMuted, fontSize: 11, fontWeight: '700', marginTop: 12 }}>COMING SOON · EXAMPLE</Text>
          <Text style={[styles.title, { color: palette.text }]}>Verde smart bin</Text>
          <Body muted>The bin that helps you sort.</Body>
          <View style={{ marginTop: 14 }}>
            <Button
              label={noted ? 'Noted on this phone' : 'Tell me when it is ready'}
              onPress={() => setNoted(true)}
              disabled={noted}
            />
          </View>
          {noted ? (
            <Text accessibilityLiveRegion="polite" style={{ color: palette.textMuted, fontSize: 12, marginTop: 8 }}>
              This is an example button. Nothing is sent yet, because Verde has no sign-in.
            </Text>
          ) : null}
        </Card>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 20, gap: 14, paddingBottom: 40 },
  note: { borderRadius: 12, borderWidth: 1, padding: 10 },
  picture: { height: 120, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 20, fontWeight: '800', marginTop: 4 },
});
