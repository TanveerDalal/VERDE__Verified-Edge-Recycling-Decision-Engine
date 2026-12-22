// Scan: the camera and the model are switched separately (hold either button), so there are four pairs.
//   Phone camera + phone model (default): works with no Wi-Fi.
//   Phone camera + Pi model:  the phone sends the photo to the Pi.
//   Pi camera + phone model:  the Pi takes the photo, the phone fetches it and checks it.
//   Pi camera + Pi model:     the Pi does both.
// Home opens this screen from the green "Scan an item" card. A gallery photo is checked by whichever model is chosen.

import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { useIsFocused } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { classifyPhoto, ScanOutcome, scanWithPiCamera } from '../api/pi';
import { PiError } from '../api/http';
import { BrandHeader } from '../components/BrandHeader';
import { Icon } from '../components/Icon';
import { type Choice, ModeSwitch } from '../components/ModeSwitch';
import { PiPreview } from '../components/PiPreview';
import { type PickedPhoto } from '../scan/photo';
import { describeLocalScan, useLocalScan } from '../scan/LocalScan';
import { Body, Button, Card, Screen, StatusPill } from '../components/ui';
import { piLabel, usePiStatus } from '../components/usePiStatus';
import { useHistory } from '../state/history';
import { type Source, useSettings } from '../state/settings';
import type { TabParams } from '../../App';
import { ResultScreen } from './ResultScreen';

type Props = BottomTabScreenProps<TabParams, 'Scan'>;

const CAMERA_CHOICES: [Choice, Choice] = [
  { value: 'phone', icon: 'phone', title: 'Phone camera' },
  { value: 'pi', icon: 'chip', title: 'Pi camera' },
];
const MODEL_CHOICES: [Choice, Choice] = [
  { value: 'phone', icon: 'phone', title: 'Phone model' },
  { value: 'pi', icon: 'chip', title: 'Pi model' },
];

const flip = (s: Source): Source => (s === 'phone' ? 'pi' : 'phone');

function summaryLine(camera: Source, model: Source): string {
  if (camera === 'phone' && model === 'phone') return 'Your phone takes the photo and checks it. No Wi-Fi needed.';
  if (camera === 'phone') return 'Your phone takes the photo and sends it to the Pi to check.';
  if (model === 'phone') return 'The Pi takes the photo and your phone checks it.';
  return 'The Pi takes the photo and checks it.';
}

export function ScanScreen({ navigation }: Props) {
  const { settings, update, palette } = useSettings();
  const { state, refresh } = usePiStatus();
  const isFocused = useIsFocused();
  const local = useLocalScan();
  const history = useHistory();
  const camera = settings.cameraSource;
  const model = settings.modelSource;
  const usesPi = camera === 'pi' || model === 'pi';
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

  /** The Pi took the photo but the phone is the one checking: fetch it from the Pi and run the phone model on it. */
  async function checkPiPhotoOnPhone(photoUri: string): Promise<ScanOutcome> {
    let jpeg: Uint8Array;
    try {
      const res = await fetch(photoUri);
      if (!res.ok) throw new Error('bad status');
      jpeg = new Uint8Array(await res.arrayBuffer());
    } catch {
      throw new PiError("Couldn't get the photo from the Pi.", 'photo');
    }
    return local.classifyPhoto({ uri: photoUri, orientation: 1, jpeg });
  }

  /** Show the answer and keep it in the scan history on this phone. */
  function finish(result: ScanOutcome) {
    history.addScanResult(result);
    setOutcome(result);
  }

  async function run(kind: 'scan' | 'gallery') {
    setError(null);
    setBusy(kind);
    try {
      if (kind === 'scan' && camera === 'pi') {
        const fromPi = await scanWithPiCamera(settings.piAddress);
        finish(model === 'pi' || !fromPi.photoUri ? fromPi : await checkPiPhotoOnPhone(fromPi.photoUri));
      } else {
        const photo = await takeOrPick(kind === 'scan' ? 'phone' : 'gallery');
        if (!photo) return; // person cancelled
        finish(model === 'phone' ? await local.classifyPhoto(photo) : await classifyPhoto(settings.piAddress, photo.uri));
      }
    } catch (e) {
      setError(e instanceof PiError || e instanceof Error ? e.message : 'Something went wrong.');
      if (usesPi) refresh();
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

  const piDown = usesPi && (state === 'offline' || state === 'unset');
  const modelReady = local.status === 'ready';
  const phoneModelNotReady = model === 'phone' && !modelReady;

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
        <BrandHeader
          title="Scan"
          onBack={() => navigation.navigate('Home')}
          backLabel="Back to Home"
          right={
            usesPi ? (
              <StatusPill state={state} label={piLabel(state)} />
            ) : (
              <StatusPill
                state={modelReady ? 'online' : local.status === 'error' || local.status === 'unavailable' ? 'offline' : 'checking'}
                label={modelReady ? 'Works offline' : 'Getting ready…'}
              />
            )
          }
        />

        {camera === 'pi' ? (
          // What the Pi camera sees right now (only while this screen is open and the Pi is online)
          <PiPreview address={settings.piAddress} active={isFocused && state === 'online'} />
        ) : (
          <Card style={styles.phoneView}>
            <Icon name="phone" size={40} color={palette.textMuted} />
            <Text style={{ color: palette.text, fontSize: 16, fontWeight: '700', marginTop: 8 }}>Phone camera</Text>
            <Body muted style={{ textAlign: 'center', marginTop: 4 }}>
              Tap Scan and your phone camera opens. Keep the item in the middle of the picture.
            </Body>
          </Card>
        )}

        <Card style={styles.route}>
          <View style={styles.routeItem}>
            <Icon name={camera === 'phone' ? 'phone' : 'chip'} size={18} color={palette.accent} />
            <Text style={{ color: palette.text, fontSize: 13 }}>{camera === 'phone' ? 'Phone camera' : 'Pi camera'}</Text>
          </View>
          <Icon name="arrow" size={18} color={palette.textMuted} />
          <View style={styles.routeItem}>
            <Icon name={model === 'phone' ? 'phone' : 'chip'} size={18} color={palette.accent} />
            <Text style={{ color: palette.text, fontSize: 13 }}>{model === 'phone' ? 'Phone model' : 'Pi model'}</Text>
          </View>
        </Card>

        <ModeSwitch
          label="Photo from"
          value={camera}
          choices={CAMERA_CHOICES}
          disabled={busy !== null}
          onSwitch={() => {
            setError(null);
            update({ cameraSource: flip(camera) });
          }}
        />
        <ModeSwitch
          label="Checked by"
          value={model}
          choices={MODEL_CHOICES}
          disabled={busy !== null}
          onSwitch={() => {
            setError(null);
            update({ modelSource: flip(model) });
          }}
        />

        <Text accessibilityLiveRegion="polite" style={[styles.summary, { color: palette.textMuted }]}>
          {phoneModelNotReady ? describeLocalScan(local) : summaryLine(camera, model)}
        </Text>

        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Choose a photo from gallery"
            disabled={busy !== null}
            onPress={() => run('gallery')}
            style={[styles.gallery, { backgroundColor: palette.surfaceAlt, borderColor: palette.border, opacity: busy ? 0.55 : 1 }]}
          >
            {busy === 'gallery' ? <ActivityIndicator color={palette.text} /> : <Icon name="img" size={24} color={palette.text} />}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={camera === 'pi' ? 'Scan with the Pi camera' : 'Scan with this phone'}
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
            {busy === 'scan' && camera === 'pi'
              ? 'The Pi is taking a photo… about 4 seconds.'
              : model === 'pi'
                ? 'Sending the photo to the Pi…'
                : 'Checking the photo on this phone…'}
          </Text>
        )}

        {piDown && !error && (
          <Card style={{ borderColor: palette.warning }}>
            <Text style={{ color: palette.text, fontWeight: '700', marginBottom: 4 }}>The Pi isn't reachable</Text>
            <Body>Hold the buttons above to switch the camera and the model to the phone, which works without the Pi.</Body>
          </Card>
        )}

        {error && (
          <Card style={{ borderColor: palette.danger }}>
            <Text accessibilityRole="alert" style={{ color: palette.danger, fontWeight: '700', marginBottom: 4 }}>
              Couldn't scan
            </Text>
            <Body>{error}</Body>
            {usesPi && (
              <View style={{ marginTop: 12, gap: 8 }}>
                <Button
                  kind="secondary"
                  label="Use the phone for both"
                  onPress={() => {
                    setError(null);
                    update({ cameraSource: 'phone', modelSource: 'phone' });
                  }}
                />
                {(state === 'unset' || state === 'offline') && (
                  <Button
                    kind="secondary"
                    label="Open settings (Pi address)"
                    onPress={() => navigation.navigate('Settings', { section: 'pi' })}
                  />
                )}
              </View>
            )}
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
  pad: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 30, gap: 12 },
  phoneView: { height: 200, alignItems: 'center', justifyContent: 'center' },
  route: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, paddingVertical: 10 },
  routeItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  summary: { textAlign: 'center', fontSize: 13, minHeight: 18 },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10 },
  gallery: { width: 52, height: 52, borderRadius: 26, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  spacer: { width: 52, height: 52 },
  shutterRing: { width: 84, height: 84, borderRadius: 42, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  shutter: { width: 66, height: 66, borderRadius: 33, alignItems: 'center', justifyContent: 'center' },
  hint: { textAlign: 'center', fontSize: 14 },
});
