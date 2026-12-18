// Settings: theme (Light / Dark / System), Pi address and Llama token, and which Llama answers.

import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { llamaHealth } from '../api/llama';
import { isPiOnline } from '../api/pi';
import { Body, Button, Card, Chip, H1, Screen } from '../components/ui';
import { cleanAddress } from '../logic/address';
import { ThemeMode, useSettings } from '../state/settings';

const THEMES: { mode: ThemeMode; label: string }[] = [
  { mode: 'system', label: 'System' },
  { mode: 'light', label: 'Light' },
  { mode: 'dark', label: 'Dark' },
];

export function SettingsScreen() {
  const { settings, update, palette } = useSettings();
  const [address, setAddress] = useState(settings.piAddress);
  const [token, setToken] = useState(settings.llamaToken);
  const [showToken, setShowToken] = useState(false);
  const [testing, setTesting] = useState(false);
  const [report, setReport] = useState<string | null>(null);

  // Settings load from storage after the first render, so copy them into the inputs once.
  useEffect(() => {
    setAddress(settings.piAddress);
    setToken(settings.llamaToken);
  }, [settings.piAddress, settings.llamaToken]);

  function save() {
    update({ piAddress: cleanAddress(address), llamaToken: token.trim() });
  }

  async function test() {
    const addr = cleanAddress(address);
    update({ piAddress: addr, llamaToken: token.trim() });
    setAddress(addr);
    setTesting(true);
    setReport(null);
    const [classifier, llama] = await Promise.all([isPiOnline(addr), llamaHealth(addr)]);
    setTesting(false);
    const lines = [
      classifier ? '✓ Classifier (port 5000) is online' : '✗ Classifier (port 5000) did not answer',
      llama
        ? `✓ Llama (port 5001) is online${llama.warm ? ' and warm' : ' (not warmed up yet, the first answer will be slow)'}`
        : '✗ Llama (port 5001) did not answer',
    ];
    setReport(lines.join('\n'));
  }

  const inputStyle = [
    styles.input,
    { backgroundColor: palette.surfaceAlt, color: palette.text, borderColor: palette.border },
  ];

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <H1>Settings</H1>

        <Card>
          <Text style={[styles.title, { color: palette.text }]}>Theme</Text>
          <View style={styles.row}>
            {THEMES.map((t) => (
              <Chip
                key={t.mode}
                label={t.label}
                selected={settings.themeMode === t.mode}
                accessibilityLabel={`${t.label} theme`}
                onPress={() => update({ themeMode: t.mode })}
              />
            ))}
          </View>
          <Body muted style={{ marginTop: 10 }}>
            System follows your phone. Your choice is remembered.
          </Body>
        </Card>

        <Card>
          <Text style={[styles.title, { color: palette.text }]}>Ask Verde answers with</Text>
          <View style={styles.row}>
            <Chip
              label="🦙 Llama on the Pi"
              selected={settings.engine === 'pi'}
              onPress={() => update({ engine: 'pi' })}
            />
            <Chip
              label="📱 Built-in on phone"
              selected={settings.engine === 'builtin'}
              onPress={() => update({ engine: 'builtin' })}
            />
          </View>
          <Body muted style={{ marginTop: 10 }}>
            Llama 3.1 8B on the Pi writes fuller answers but needs your Wi-Fi. Built-in answers work offline.
          </Body>
        </Card>

        <Card>
          <Text style={[styles.title, { color: palette.text }]}>Raspberry Pi</Text>
          <Text style={[styles.label, { color: palette.textMuted }]}>Address</Text>
          <TextInput
            accessibilityLabel="Pi address"
            value={address}
            onChangeText={setAddress}
            onBlur={save}
            placeholder="e.g. 10.230.101.96"
            placeholderTextColor={palette.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="numbers-and-punctuation"
            style={inputStyle}
          />
          <Text style={[styles.label, { color: palette.textMuted }]}>Llama token</Text>
          <View style={styles.tokenRow}>
            <TextInput
              accessibilityLabel="Llama token"
              value={token}
              onChangeText={setToken}
              onBlur={save}
              placeholder="from ~/.verde_llama_token on the Pi"
              placeholderTextColor={palette.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry={!showToken}
              style={[...inputStyle, { flex: 1 }]}
            />
            <Chip label={showToken ? 'Hide' : 'Show'} onPress={() => setShowToken((s) => !s)} />
          </View>
          <View style={{ marginTop: 14 }}>
            <Button label="Test connection" kind="secondary" loading={testing} onPress={test} />
          </View>
          {report && (
            <Text accessibilityLiveRegion="polite" style={[styles.report, { color: palette.text }]}>
              {report}
            </Text>
          )}
          <Body muted style={{ marginTop: 10 }}>
            The Pi's address changes when it joins a new Wi-Fi or hotspot. Run `hostname -I` on the Pi to see it.
          </Body>
        </Card>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 20, gap: 14, paddingBottom: 40 },
  title: { fontSize: 16, fontWeight: '800', marginBottom: 10 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  label: { fontSize: 13, fontWeight: '600', marginTop: 8, marginBottom: 6 },
  input: { minHeight: 48, borderRadius: 14, borderWidth: 1, paddingHorizontal: 14, fontSize: 16 },
  tokenRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  report: { marginTop: 12, fontSize: 14, lineHeight: 22 },
});