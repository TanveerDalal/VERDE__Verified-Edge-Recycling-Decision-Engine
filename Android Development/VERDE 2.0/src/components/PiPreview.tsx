// Live view from the Pi camera. The Pi serves one still at /snapshot; we ask for a
// fresh one about twice a second. It stops by itself when the screen is closed or
// the app goes to the background, so phone mode and WhatsApp answers are not slowed.

import React, { useEffect, useState } from 'react';
import { AppState, Image, StyleSheet, Text, View } from 'react-native';
import { snapshotUrl } from '../api/pi';
import { useSettings } from '../state/settings';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function PiPreview({ address, active }: { address: string; active: boolean }) {
  const { palette } = useSettings();
  const [uri, setUri] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [foreground, setForeground] = useState(AppState.currentState === 'active');

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setForeground(s === 'active'));
    return () => sub.remove();
  }, []);

  const running = active && foreground && !!address;

  useEffect(() => {
    if (!running) return;
    let stopped = false;
    (async () => {
      while (!stopped) {
        const next = snapshotUrl(address);
        try {
          await Image.prefetch(next); // download the frame first so the picture doesn't flicker
          if (stopped) return;
          setUri(next);
          setFailed(false);
          await sleep(400);
        } catch {
          if (stopped) return;
          setFailed(true);
          await sleep(2000);
        }
      }
    })();
    return () => {
      stopped = true;
    };
  }, [running, address]);

  return (
    <View>
      <View style={[styles.box, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }]}>
        {uri && !failed ? (
          <>
            <Image
              source={{ uri }}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
              accessibilityLabel="Live view from the Pi camera"
            />
            {/* The Pi judges only the middle square of the picture */}
            <View pointerEvents="none" style={[styles.frame, { borderColor: palette.accent }]} />
          </>
        ) : (
          <Text style={{ color: palette.textMuted }}>{failed ? 'Live view not available' : 'Starting live view…'}</Text>
        )}
      </View>
      <Text style={[styles.caption, { color: palette.textMuted }]}>
        Live view from the Pi camera. Keep the item inside the green frame.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  frame: { height: '100%', aspectRatio: 1, borderWidth: 2, borderRadius: 12 },
  caption: { textAlign: 'center', fontSize: 12, marginTop: 6 },
});