// One settings group at a time, opened from the Account page: Theme, Scan (camera and model), Ask Verde,
// WhatsApp answers, Raspberry Pi. The phone comes first in every list, because it is the default.

import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { PiError } from '../api/http';
import { llamaHealth } from '../api/llama';
import { isPiOnline } from '../api/pi';
import { getStatus, setMode } from '../api/switchboard';
import { BrandHeader } from '../components/BrandHeader';
import { Body, Button, Card, Chip, Screen } from '../components/ui';
import { cleanAddress } from '../logic/address';
import { cleanWhatsAppNumber, showNumber } from '../logic/handoff';
import { cleanSwitchboardAddress, describeWhatsApp, type ServerStatus } from '../logic/switchboard';
import { describeLlm, usePhoneBrain } from '../phone/PhoneBrain';
import { describeLocalScan, useLocalScan } from '../scan/LocalScan';
import type { BackgroundState } from '../phone/background';
import { SettingsSection, ThemeMode, useSettings, WhatsAppBrain } from '../state/settings';
import type { TabParams } from '../../App';

type Props = BottomTabScreenProps<TabParams, 'Settings'>;

const TITLES: Record<SettingsSection, string> = {
  theme: 'Theme',
  scan: 'Scan',
  ask: 'Ask Verde',
  whatsapp: 'WhatsApp answers',
  switchboard: 'Switchboard',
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
  const [verdeNumber, setVerdeNumber] = useState(settings.verdeWhatsApp ? showNumber(settings.verdeWhatsApp) : '');
  const [numberNote, setNumberNote] = useState<string | null>(null);

  // Settings load from storage after the first render, so copy them into the inputs once.
  useEffect(() => {
    setAddress(settings.piAddress);
    setToken(settings.llamaToken);
  }, [settings.piAddress, settings.llamaToken]);
  useEffect(() => {
    setVerdeNumber(settings.verdeWhatsApp ? showNumber(settings.verdeWhatsApp) : '');
  }, [settings.verdeWhatsApp]);

  // The switchboard remembers which side answers WhatsApp, so ask it and follow what it says.
  const [server, setServer] = useState<ServerStatus | 'unreachable' | 'auth' | null>(null);
  const [tick, setTick] = useState(0);
  const [changing, setChanging] = useState(false);
  const changingRef = useRef(false);
  const brainRef = useRef(settings.whatsappBrain);
  brainRef.current = settings.whatsappBrain;
  const [sbAddress, setSbAddress] = useState(settings.switchboardAddress);
  const [sbKey, setSbKey] = useState(settings.switchboardKey);
  const [showKey, setShowKey] = useState(false);
  const [sbNote, setSbNote] = useState<string | null>(null);
  const [sbTesting, setSbTesting] = useState(false);
  const configured = !!settings.switchboardAddress && !!settings.switchboardKey;

  useEffect(() => {
    setSbAddress(settings.switchboardAddress);
    setSbKey(settings.switchboardKey);
  }, [settings.switchboardAddress, settings.switchboardKey]);

  useEffect(() => {
    if (section !== 'whatsapp' || !configured) {
      setServer(null);
      return;
    }
    let stale = false;
    const load = async () => {
      try {
        const s = await getStatus(settings.switchboardAddress, settings.switchboardKey);
        if (stale) return;
        setServer(s);
        if (!changingRef.current && s.mode !== brainRef.current) update({ whatsappBrain: s.mode });
      } catch (e) {
        if (!stale) setServer(e instanceof PiError && e.kind === 'auth' ? 'auth' : 'unreachable');
      }
    };
    void load();
    const id = setInterval(load, 8000);
    return () => {
      stale = true;
      clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section, configured, settings.switchboardAddress, settings.switchboardKey, tick]);

  function saveVerdeNumber() {
    if (!verdeNumber.trim()) {
      update({ verdeWhatsApp: '' });
      setNumberNote('Number removed.');
      return;
    }
    const clean = cleanWhatsAppNumber(verdeNumber);
    if (!clean) {
      setNumberNote('That does not look like a phone number. Include the country code, e.g. +44 7700 900123.');
      return;
    }
    update({ verdeWhatsApp: clean });
    setNumberNote(`Saved: ${showNumber(clean)}`);
  }

  async function chooseBrain(mode: WhatsAppBrain) {
    setBrainNote(null);
    if (!configured) {
      setBrainNote('Add the switchboard address and key first (Account → Switchboard).');
      return;
    }
    changingRef.current = true;
    setChanging(true);
    try {
      await setMode(settings.switchboardAddress, settings.switchboardKey, mode);
      // Choosing Phone again also lifts a Stop that was pressed on the notification.
      update({ whatsappBrain: mode, ...(mode === 'phone' ? { phoneStopped: false } : {}) });
      setBrainNote(mode === 'phone' ? 'WhatsApp now goes to this phone.' : 'WhatsApp now goes to the Raspberry Pi.');
    } catch (e) {
      setBrainNote(`${e instanceof PiError ? e.message : 'Could not reach the switchboard.'} WhatsApp keeps its current choice.`);
    } finally {
      changingRef.current = false;
      setChanging(false);
      setTick((t) => t + 1);
    }
  }

  function saveSwitchboard() {
    const addr = sbAddress.trim() ? cleanSwitchboardAddress(sbAddress) : '';
    if (addr === null) {
      setSbNote("That doesn't look like a web address. It should look like verde-switchboard.yourname.workers.dev");
      return;
    }
    update({ switchboardAddress: addr, switchboardKey: sbKey.trim() });
    setSbAddress(addr);
    setSbNote(null);
  }

  async function testSwitchboard() {
    saveSwitchboard();
    const addr = cleanSwitchboardAddress(sbAddress);
    if (!addr || !sbKey.trim()) {
      setSbNote('Fill in both the address and the key first.');
      return;
    }
    setSbTesting(true);
    setSbNote(null);
    try {
      const st = await getStatus(addr, sbKey.trim());
      setSbNote(`✓ Connected. WhatsApp answers go to ${st.mode === 'phone' ? 'this phone' : 'the Raspberry Pi'}.`);
    } catch (e) {
      setSbNote(`✗ ${e instanceof PiError ? e.message : 'Could not connect.'}`);
    } finally {
      setSbTesting(false);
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
                label="This phone"
                selected={settings.whatsappBrain === 'phone'}
                accessibilityLabel="This phone, Llama 3.2 1B"
                onPress={() => !changing && chooseBrain('phone')}
              />
              <Chip
                label="Raspberry Pi"
                selected={settings.whatsappBrain === 'pi'}
                accessibilityLabel="Raspberry Pi, Llama 3.1 8B"
                onPress={() => !changing && chooseBrain('pi')}
              />
            </View>
            {brainNote && (
              <Text accessibilityLiveRegion="polite" style={[styles.report, { color: palette.text }]}>
                {brainNote}
              </Text>
            )}
            {(() => {
              const view = describeWhatsApp({
                brain: settings.whatsappBrain,
                configured,
                server,
                llmReady: brain.llm.status === 'ready',
                llmMessage: describeLlm(brain.llm),
                phoneStopped: settings.phoneStopped,
                link: brain.worker.state,
              });
              const mark = view.tone === 'good' ? '✓' : view.tone === 'warn' ? '!' : '…';
              return (
                <View
                  accessibilityLiveRegion="polite"
                  style={[
                    styles.status,
                    {
                      backgroundColor: view.tone === 'good' ? palette.accentSoft : palette.surfaceAlt,
                      borderColor: view.tone === 'warn' ? palette.warning : palette.border,
                    },
                  ]}
                >
                  <Text style={[styles.statusTitle, { color: palette.text }]}>
                    {mark} {view.title}
                  </Text>
                  <Text style={[styles.statusText, { color: palette.textMuted }]}>{view.text}</Text>
                  {view.retry && (
                    <View style={{ marginTop: 10 }}>
                      <Button label="Try again" kind="secondary" onPress={() => setTick((t) => t + 1)} />
                    </View>
                  )}
                </View>
              );
            })()}
            {settings.whatsappBrain === 'phone' && backgroundLine(brain.background.state, brain.background.reason) && (
              <Text accessibilityLiveRegion="polite" style={[styles.report, { color: palette.text }]}>
                {backgroundLine(brain.background.state, brain.background.reason)}
              </Text>
            )}
            <Body muted style={{ marginTop: 10 }}>
              Messages pass through Verde's switchboard, which checks safety and the recycling facts first. Nothing is stored there.
            </Body>
          </Card>
        )}

        {section === 'whatsapp' && (
          <Card>
            <Text style={[styles.title, { color: palette.text }]}>Continue on WhatsApp</Text>
            <Text style={[styles.label, { color: palette.textMuted }]}>Verde's WhatsApp number</Text>
            <TextInput
              accessibilityLabel="Verde's WhatsApp number"
              value={verdeNumber}
              onChangeText={(t) => {
                setVerdeNumber(t);
                setNumberNote(null);
              }}
              onBlur={saveVerdeNumber}
              placeholder="+44 7700 900123"
              placeholderTextColor={palette.textMuted}
              keyboardType="phone-pad"
              autoCorrect={false}
              style={inputStyle}
            />
            {numberNote && (
              <Text accessibilityLiveRegion="polite" style={[styles.report, { color: palette.text }]}>
                {numberNote}
              </Text>
            )}
            <Body muted style={{ marginTop: 10 }}>
              "Continue on WhatsApp" on a scan result or in Ask Verde sends your photo and answer to whichever side answers
              WhatsApp (Verde's switchboard in phone mode, the Pi in Pi mode), then opens WhatsApp on this number with "My
              scan: CODE" ready to send. The switchboard keeps it for 30 minutes at most and deletes it the moment the code
              is used. The number is typed here and stays on this phone.
            </Body>
          </Card>
        )}

        {section === 'switchboard' && (
          <Card>
            <Text style={[styles.title, { color: palette.text }]}>Switchboard</Text>
            <Text style={[styles.label, { color: palette.textMuted }]}>Address</Text>
            <TextInput
              accessibilityLabel="Switchboard address"
              value={sbAddress}
              onChangeText={setSbAddress}
              onBlur={saveSwitchboard}
              placeholder="verde-switchboard.….workers.dev"
              placeholderTextColor={palette.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              style={inputStyle}
            />
            <Text style={[styles.label, { color: palette.textMuted }]}>Phone key</Text>
            <View style={styles.tokenRow}>
              <TextInput
                accessibilityLabel="Switchboard phone key"
                value={sbKey}
                onChangeText={setSbKey}
                onBlur={saveSwitchboard}
                placeholder="the key you set for this phone"
                placeholderTextColor={palette.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry={!showKey}
                style={[...inputStyle, { flex: 1 }]}
              />
              <Chip label={showKey ? 'Hide' : 'Show'} onPress={() => setShowKey((v) => !v)} />
            </View>
            <View style={{ marginTop: 14 }}>
              <Button label="Test connection" kind="secondary" loading={sbTesting} onPress={testSwitchboard} />
            </View>
            {sbNote && (
              <Text accessibilityLiveRegion="polite" style={[styles.report, { color: palette.text }]}>
                {sbNote}
              </Text>
            )}
            <Body muted style={{ marginTop: 10 }}>
              The switchboard is Verde's front door for WhatsApp. Typed on this phone only. It is never saved in the code.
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
  status: { marginTop: 12, borderRadius: 14, borderWidth: 1, padding: 12 },
  statusTitle: { fontSize: 15, fontWeight: '800' },
  statusText: { marginTop: 4, fontSize: 13, lineHeight: 20 },
});
