// One settings group at a time, opened from the Account page: Theme, Scan (camera and model), Ask Verde,
// WhatsApp answers, Raspberry Pi. The phone comes first in every list, because it is the default.

import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { PiError } from '../api/http';
import { llamaHealth } from '../api/llama';
import { isPiOnline } from '../api/pi';
import { getRelayMode, setRelayMode } from '../api/relay';
import { BrandHeader } from '../components/BrandHeader';
import { Body, Button, Card, Chip, Screen } from '../components/ui';
import { cleanAddress } from '../logic/address';
import { describeLlm, usePhoneBrain } from '../phone/PhoneBrain';
import { describeLocalScan, useLocalScan } from '../scan/LocalScan';
import type { BackgroundState } from '../phone/background';
import type { WorkerState } from '../phone/worker';
import { SettingsSection, ThemeMode, useSettings, WhatsAppBrain } from '../state/settings';
import type { TabParams } from '../../App';

type Props = BottomTabScreenProps<TabParams, 'Settings'>;

const TITLES: Record<SettingsSection, string> = {
  theme: 'Theme',
  scan: 'Scan',
  ask: 'Ask Verde',
  whatsapp: 'WhatsApp answers',
  pi: 'Raspberry Pi',
};

const THEMES: { mode: ThemeMode; label: string }[] = [
  { mode: 'system', label: 'System' },
  { mode: 'light', label: 'Light' },
  { mode: 'dark', label: 'Dark' },
];

function backgroundLine(state: BackgroundState, reason?: string): string | null {
  switch (state) {
    case 'on':
      return '✓ Verde keeps running behind other apps (see the notification "Verde is answering WhatsApp").';
    case 'starting':
      return '… Starting the background service…';
    case 'unavailable':
      return `✗ Can't keep Verde running behind other apps. ${reason ?? ''}`.trim();
    default:
      return null;
  }
}

function workerLine(state: WorkerState, answered: number, error?: string): string {
  switch (state) {
    case 'waiting':
      return `✓ Connected to the Pi, waiting for WhatsApp questions (${answered} answered since you opened the app)`;
    case 'answering':
      return '… Answering a WhatsApp question on this phone';
    case 'offline':
      return `✗ ${error ?? "Can't reach the Pi"} Trying again…`;
    case 'auth_error':
      return '✗ The Pi did not accept the Llama token. Check it above.';
    default:
      return 'Not connected yet. Phone mode needs the model ready and the Pi address and token filled in.';
  }
}

export function SettingsScreen({ navigation, route }: Props) {
  const section: SettingsSection = route.params?.section ?? 'theme';
  const { settings, update, palette } = useSettings();
  const brain = usePhoneBrain();
  const localScan = useLocalScan();
  const [brainNote, setBrainNote] = useState<string | null>(null);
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

  // The Pi remembers which brain answers WhatsApp, so ask it and follow what it says.
  // Until the app has told the Pi about its Phone-mode default (see useRelayDefault), the app leads and the Pi follows.
  useEffect(() => {
    if (!settings.relaySynced) return;
    let stale = false;
    getRelayMode(settings.piAddress, settings.llamaToken).then((r) => {
      if (!stale && r && r.mode !== settings.whatsappBrain) update({ whatsappBrain: r.mode });
    });
    return () => {
      stale = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.piAddress, settings.llamaToken, settings.relaySynced]);

  async function chooseBrain(mode: WhatsAppBrain) {
    setBrainNote(null);
    try {
      await setRelayMode(cleanAddress(address), token.trim(), mode);
      // Choosing Phone again also lifts a Stop that was pressed on the notification.
      update({ whatsappBrain: mode, piAddress: cleanAddress(address), llamaToken: token.trim(), ...(mode === 'phone' ? { phoneStopped: false } : {}) });
      setBrainNote(mode === 'phone' ? 'WhatsApp now sends its questions to this phone.' : 'WhatsApp now uses Llama 3.1 8B on the Pi.');
    } catch (e) {
      setBrainNote(`${e instanceof PiError ? e.message : 'Could not tell the Pi.'} WhatsApp keeps its current brain.`);
    }
  }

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
        <BrandHeader title={TITLES[section]} onBack={() => navigation.navigate('Account')} backLabel="Back to Account" />

        {section === 'theme' && (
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
        )}

        {section === 'ask' && (
          <Card>
            <Text style={[styles.title, { color: palette.text }]}>Ask Verde answers with</Text>
            <View style={styles.row}>
              <Chip
                label="Llama 3.2 1B on phone"
                selected={settings.engine === 'phone'}
                onPress={() => update({ engine: 'phone' })}
              />
              <Chip
                label="Llama on the Pi"
                selected={settings.engine === 'pi'}
                onPress={() => update({ engine: 'pi' })}
              />
              <Chip
                label="Built-in answers"
                selected={settings.engine === 'builtin'}
                onPress={() => update({ engine: 'builtin' })}
              />
            </View>
            <Body muted style={{ marginTop: 10 }}>
              Llama 3.1 8B on the Pi writes fuller answers but needs your Wi-Fi. Llama 3.2 1B runs on this phone, offline.
              Built-in answers are the checked facts as they are.
            </Body>
            {settings.engine === 'phone' && (
              <Text accessibilityLiveRegion="polite" style={[styles.report, { color: palette.text }]}>
                {describeLlm(brain.llm)}
              </Text>
            )}
          </Card>
        )}

        {section === 'scan' && (
          <Card>
            <Text style={[styles.title, { color: palette.text }]}>Scan: photo from</Text>
            <View style={styles.row}>
              <Chip label="Phone camera" selected={settings.cameraSource === 'phone'} onPress={() => update({ cameraSource: 'phone' })} />
              <Chip label="Pi camera" selected={settings.cameraSource === 'pi'} onPress={() => update({ cameraSource: 'pi' })} />
            </View>
            <Text style={[styles.title, { color: palette.text, marginTop: 16 }]}>Scan: checked by</Text>
            <View style={styles.row}>
              <Chip label="Phone model" selected={settings.modelSource === 'phone'} onPress={() => update({ modelSource: 'phone' })} />
              <Chip label="Pi model" selected={settings.modelSource === 'pi'} onPress={() => update({ modelSource: 'pi' })} />
            </View>
            <Body muted style={{ marginTop: 10 }}>
              Any pair works: the phone camera or the Raspberry Pi camera takes the photo, and the scan model on this phone or
              the one on the Pi checks it. Phone camera with phone model needs no Wi-Fi. On the Scan screen, hold either button
              to switch it.
            </Body>
            {settings.modelSource === 'phone' && (
              <Text accessibilityLiveRegion="polite" style={[styles.report, { color: palette.text }]}>
                {describeLocalScan(localScan)}
              </Text>
            )}
          </Card>
        )}

        {section === 'whatsapp' && (
          <Card>
            <Text style={[styles.title, { color: palette.text }]}>WhatsApp answers with</Text>
            <View style={styles.row}>
              <Chip
                label="Phone · Llama 3.2 1B"
                selected={settings.whatsappBrain === 'phone'}
                onPress={() => chooseBrain('phone')}
              />
              <Chip
                label="Pi · Llama 3.1 8B"
                selected={settings.whatsappBrain === 'pi'}
                onPress={() => chooseBrain('pi')}
              />
            </View>
            {brainNote && (
              <Text accessibilityLiveRegion="polite" style={[styles.report, { color: palette.text }]}>
                {brainNote}
              </Text>
            )}
            {settings.whatsappBrain === 'phone' && (
              <>
                <Text style={[styles.report, { color: palette.text }]}>{describeLlm(brain.llm)}</Text>
                <Text accessibilityLiveRegion="polite" style={[styles.report, { color: palette.text }]}>
                  {workerLine(brain.worker.state, brain.worker.answered, brain.worker.error)}
                </Text>
                {backgroundLine(brain.background.state, brain.background.reason) && (
                  <Text accessibilityLiveRegion="polite" style={[styles.report, { color: palette.text }]}>
                    {backgroundLine(brain.background.state, brain.background.reason)}
                  </Text>
                )}
              </>
            )}
            <Body muted style={{ marginTop: 10 }}>
              The Pi always receives the WhatsApp message and checks it is safe. In Phone mode it hands the question to this
              app, which answers with Llama 3.2 1B even while you are in WhatsApp. If the phone is off or the app was closed,
              WhatsApp gets the checked answer instead.
            </Body>
          </Card>
        )}

        {section === 'pi' && (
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
        )}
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
