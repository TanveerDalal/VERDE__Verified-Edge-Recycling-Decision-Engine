// Scan: two modes, switched by holding the mode button.
//   Phone mode (default): the phone camera or gallery takes the photo, the scan model on this phone checks it.
//   Pi mode: the Pi camera takes the photo (or a gallery photo is sent to the Pi) and the Pi model checks it.
// Home opens this screen from the green "Scan an item" card.

import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { useIsFocused } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { classifyPhoto, ScanOutcome, scanWithPiCamera } from '../api/pi';
import { PiError } from '../api/http';
import { ModeSwitch } from '../components/ModeSwitch';
import { PiPreview } from '../components/PiPreview';
import { type PickedPhoto } from '../scan/photo';
import { describeLocalScan, useLocalScan } from '../scan/LocalScan';
import { Body, Button, Card, Screen, StatusPill } from '../components/ui';
import { piLabel, usePiStatus } from '../components/usePiStatus';
import { useSettings } from '../state/settings';
import type { TabParams } from '../../App';
import { ResultScreen } from './ResultScreen';

type Props = BottomTabScreenProps<TabParams, 'Scan'>;

export function ScanScreen({ navigation }: Props) {
  const { settings, update, palette } = useSettings();
  const { state, refresh } = usePiStatus();
  const isFocused = useIsFocused();
  const local = useLocalScan();
  const mode = settings.scanMode;
  const [busy, setBusy] = useState<null | 'scan' | 'gallery'>(null);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null);

  // Leaving the screen clears an old result, so Home -> Scan always starts fresh.
  useEffect(() => {
    if (!isFocused) {
      setOutcome(null);
      setError(null);
    }
  }, [isFocused]);

  function switchMode() {
    setError(null);
    update({ scanMode: mode === 'phone' ? 'pi' : 'phone' });
  }

  async function run(kind: 'scan' | 'gallery') {
    setError(null);
    setBusy(kind);
    try {
      if (mode === 'pi' && kind === 'scan') {
        setOutcome(await scanWithPiCamera(settings.piAddress));
      } else {
        const photo = await takeOrPick(kind === 'scan' ? 'phone' : 'gallery');
        if (!photo) return; // person cancelled
        setOutcome(mode === 'phone' ? await local.classifyPhoto(photo) : await classifyPhoto(settings.piAddress, photo.uri));
      }
    } catch (e) {
      setError(e instanceof PiError || e instanceof Error ? e.message : 'Something went wrong.');
      if (mode === 'pi') refresh();
    } finally {
      setBusy(null);
    }
  }

  if (outcome) {
    return (
      <Screen>
        <ResultScreen
          outcome={outcome}
          onScanAgain={() => setOutcome(null)}
          onAsk={(question) => {
            setOutcome(null);
            navigation.navigate('Ask', { prefill: question });
          }}
        />
      </Screen>
    );
  }

  const piDown = mode === 'pi' && (state === 'offline' || state === 'unset');
  const modelReady = local.status === 'ready';

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to Home"
            onPress={() => navigation.navigate('Home')}
            style={styles.back}
          >
            <Text style={{ color: palette.text, fontSize: 28, fontWeight: '700' }}>‹</Text>
            <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
              Scan
            </Text>
          </Pressable>
          {mode === 'pi' ? (
            <StatusPill state={state} label={piLabel(state)} />
          ) : (
            <StatusPill
              state={modelReady ? 'online' : local.status === 'error' || local.status === 'unavailable' ? 'offline' : 'checking'}
              label={modelReady ? 'Works offline' : 'Getting ready…'}
            />
          )}
        </View>

        {mode === 'pi' ? (
          // What the Pi camera sees right now (only while this screen is open and the Pi is online)
          <PiPreview address={settings.piAddress} active={isFocused && state === 'online'} />
        ) : (
          <Card style={styles.phoneView}>
            <Text style={{ fontSize: 40 }}>📱</Text>
            <Text style={{ color: palette.text, fontSize: 16, fontWeight: '700', marginTop: 8 }}>Phone camera</Text>
            <Body muted style={{ textAlign: 'center', marginTop: 4 }}>
              Tap Scan and your phone camera opens. Keep the item in the middle of the picture.
            </Body>
          </Card>
        )}

        <ModeSwitch mode={mode} onSwitch={switchMode} disabled={busy !== null} />

        <Text accessibilityLiveRegion="polite" style={[styles.summary, { color: palette.textMuted }]}>
          {mode === 'phone'
            ? `${modelReady ? 'Your phone takes the photo and the phone model checks it. No Wi-Fi needed.' : describeLocalScan(local)}`
            : 'The Pi camera takes the photo and the Pi model checks it.'}
        </Text>

        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Choose a photo from gallery"
            disabled={busy !== null}
            onPress={() => run('gallery')}
            style={[styles.gallery, { backgroundColor: palette.surfaceAlt, borderColor: palette.border, opacity: busy ? 0.55 : 1 }]}
          >
            {busy === 'gallery' ? <ActivityIndicator color={palette.text} /> : <Text style={{ fontSize: 22 }}>🖼️</Text>}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={mode === 'pi' ? 'Scan with the Pi camera' : 'Scan with this phone'}
            disabled={busy !== null}
            onPress={() => run('scan')}
            style={[styles.shutterRing, { borderColor: palette.accent, opacity: busy ? 0.7 : 1 }]}
          >
            <View style={[styles.shutter, { backgroundColor: palette.accent }]}>
              {busy === 'scan' ? (
                <ActivityIndicator color={palette.onAccent} />
              ) : (
                <Text style={{ color: palette.onAccent, fontSize: 15, fontWeight: '800' }}>Scan</Text>
              )}
            </View>
          </Pressable>
          <View style={styles.spacer} />
        </View>

        {busy && (
          <Text style={[styles.hint, { color: palette.textMuted }]}>
            {mode === 'pi' && busy === 'scan'
              ? 'The Pi is taking a photo… about 4 seconds.'
              : mode === 'pi'
                ? 'Sending the photo to the Pi…'
                : 'Checking the photo on this phone…'}
          </Text>
        )}

        {piDown && !error && (
          <Card style={{ borderColor: palette.warning }}>
            <Text style={{ color: palette.text, fontWeight: '700', marginBottom: 4 }}>The Pi isn't reachable</Text>
            <Body>Pi mode needs the Raspberry Pi. Hold the mode button above to switch to Phone mode, which works without it.</Body>
          </Card>
        )}

        {error && (
          <Card style={{ borderColor: palette.danger }}>
            <Text accessibilityRole="alert" style={{ color: palette.danger, fontWeight: '700', marginBottom: 4 }}>
              Couldn't scan
            </Text>
            <Body>{error}</Body>
            <View style={{ marginTop: 12, gap: 8 }}>
              {mode === 'pi' && (
                <Button kind="secondary" label="Switch to Phone mode" onPress={switchMode} />
              )}
              {mode === 'pi' && (state === 'unset' || state === 'offline') && (
                <Button kind="secondary" label="Open Me (Pi address)" onPress={() => navigation.navigate('Me')} />
              )}
            </View>
          </Card>
        )}
      </ScrollView>
    </Screen>
  );
}

/** Opens the phone camera or gallery. Returns the photo (and its EXIF orientation), or null if cancelled. */
async function takeOrPick(kind: 'phone' | 'gallery'): Promise<PickedPhoto | null> {
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.8, exif: true };
  if (kind === 'phone') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) throw new Error('Camera permission was denied. Allow it in your phone settings.');
    return toPhoto(await ImagePicker.launchCameraAsync(options));
  }
  return toPhoto(await ImagePicker.launchImageLibraryAsync(options));
}

function toPhoto(res: ImagePicker.ImagePickerResult): PickedPhoto | null {
  if (res.canceled) return null;
  const a = res.assets[0]!;
  const o = Number((a.exif as Record<string, unknown> | null | undefined)?.Orientation);
  return { uri: a.uri, width: a.width, height: a.height, orientation: o >= 1 && o <= 8 ? o : 1 };
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 30, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  back: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  title: { fontSize: 24, fontWeight: '800', letterSpacing: -0.3 },
  phoneView: { height: 220, alignItems: 'center', justifyContent: 'center' },
  summary: { textAlign: 'center', fontSize: 14, minHeight: 20 },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10 },
  gallery: { width: 52, height: 52, borderRadius: 26, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  spacer: { width: 52, height: 52 },
  shutterRing: { width: 84, height: 84, borderRadius: 42, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  shutter: { width: 66, height: 66, borderRadius: 33, alignItems: 'center', justifyContent: 'center' },
  hint: { textAlign: 'center', fontSize: 14 },
});
