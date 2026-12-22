// Scan: pick how to take the photo. Three routes to the same Pi classifier:
//   - the Pi's own camera (POST /scan)
//   - a photo taken with the phone (POST /classify)
//   - a photo from the phone's gallery (POST /classify)

import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { useIsFocused } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { classifyPhoto, ScanOutcome, scanWithPiCamera } from '../api/pi';
import { PiError } from '../api/http';
import { PiPreview } from '../components/PiPreview';
import { type PickedPhoto } from '../scan/photo';
import { useLocalScan } from '../scan/LocalScan';
import { Body, Button, Card, H1, Screen, StatusPill } from '../components/ui';
import { piLabel, usePiStatus } from '../components/usePiStatus';
import { useSettings } from '../state/settings';
import type { TabParams } from '../../App';
import { ResultScreen } from './ResultScreen';

type Props = BottomTabScreenProps<TabParams, 'Scan'>;

export function ScanScreen({ navigation }: Props) {
  const { settings, palette } = useSettings();
  const { state, refresh } = usePiStatus();
  const isFocused = useIsFocused();
  const local = useLocalScan();
  const [busy, setBusy] = useState<null | 'pi' | 'phone' | 'gallery'>(null);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null);

  async function run(kind: 'pi' | 'phone' | 'gallery') {
    setError(null);
    setBusy(kind);
    try {
      if (kind === 'pi') {
        setOutcome(await scanWithPiCamera(settings.piAddress));
      } else {
        const photo = await takeOrPick(kind);
        if (!photo) return; // person cancelled
        setOutcome(await classifyPicked(photo));
      }
    } catch (e) {
      setError(e instanceof PiError || e instanceof Error ? e.message : 'Something went wrong.');
      refresh();
    } finally {
      setBusy(null);
    }
  }

  /** Photos from the phone: classified on the Pi, on this phone, or (Auto) the Pi first and then this phone. */
  async function classifyPicked(photo: PickedPhoto): Promise<ScanOutcome> {
    const where = settings.photoScan;
    if (where === 'phone') return local.classifyPhoto(photo);
    if (where === 'pi') return classifyPhoto(settings.piAddress, photo.uri);
    if (state === 'online') {
      try {
        return await classifyPhoto(settings.piAddress, photo.uri);
      } catch (e) {
        // Only fall back to the phone when the Pi can't be reached; any other error is worth showing.
        if (!(e instanceof PiError) || (e.kind !== 'offline' && e.kind !== 'timeout')) throw e;
      }
    }
    return local.classifyPhoto(photo);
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

  return (
    <Screen style={styles.pad}>
      <View style={styles.header}>
        <H1>Verde</H1>
        <StatusPill state={state} label={piLabel(state)} />
      </View>
      <Body muted>Point at an item and I'll tell you which bin it goes in.</Body>

      {/* What the Pi camera sees right now (only while this screen is open and the Pi is online) */}
      <PiPreview address={settings.piAddress} active={isFocused && state === 'online'} />

      <View style={styles.actions}>
        <Button
          label="Scan with the Pi camera"
          accessibilityHint="The Raspberry Pi takes the photo and classifies it"
          loading={busy === 'pi'}
          disabled={busy !== null}
          onPress={() => run('pi')}
        />
        <Button
          kind="secondary"
          label="Take a photo with this phone"
          loading={busy === 'phone'}
          disabled={busy !== null}
          onPress={() => run('phone')}
        />
        <Button
          kind="secondary"
          label="Choose a photo from gallery"
          loading={busy === 'gallery'}
          disabled={busy !== null}
          onPress={() => run('gallery')}
        />
      </View>

      {busy && (
        <Text style={[styles.hint, { color: palette.textMuted }]}>
          {busy === 'pi' ? 'The Pi is taking a photo… about 4 seconds.' : 'Sending the photo to the Pi…'}
        </Text>
      )}

      {error && (
        <Card style={{ borderColor: palette.danger }}>
          <Text accessibilityRole="alert" style={{ color: palette.danger, fontWeight: '700', marginBottom: 4 }}>
            Couldn't scan
          </Text>
          <Body>{error}</Body>
          {state === 'unset' || state === 'offline' ? (
            <View style={{ marginTop: 12 }}>
              <Button kind="secondary" label="Open Settings" onPress={() => navigation.navigate('Settings')} />
            </View>
          ) : null}
        </Card>
      )}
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
  pad: { paddingHorizontal: 20, paddingTop: 24, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  actions: { gap: 12, marginTop: 10 },
  hint: { textAlign: 'center', fontSize: 14 },
});