// Live view from the Pi camera.
// Best case: the Pi's real video stream (/stream) shown in a small web view, which plays
// like video. If that can't start, we fall back to asking the Pi for one still at a time.
// Either way it stops by itself when the screen is closed or the app goes to the
// background, so phone mode and WhatsApp answers are not slowed.

import React, { useEffect, useMemo, useState } from 'react';
import { AppState, Image, StyleSheet, Text, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { PI_CLASSIFIER_PORT, snapshotUrl } from '../api/pi';
import { useSettings } from '../state/settings';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** A tiny page that shows the stream filling the box, and tells the app when the first picture arrives. */
function streamPage(url: string): string {
  return `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}
img{display:block;width:100%;height:100%;object-fit:cover}</style></head><body>
<img id="v" src="${url}" onerror="window.ReactNativeWebView.postMessage('fail')">
<script>
var v=document.getElementById('v');
var t=setInterval(function(){if(v.naturalWidth>0){clearInterval(t);window.ReactNativeWebView.postMessage('ok');}},250);
</script></body></html>`;
}

export function PiPreview({ address, active }: { address: string; active: boolean }) {
  const { palette } = useSettings();
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const [mode, setMode] = useState<'video' | 'stills'>('video');
  const [videoReady, setVideoReady] = useState(false);
  const [uri, setUri] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setForeground(s === 'active'));
    return () => sub.remove();
  }, []);

  const running = active && foreground && !!address;

  // Every time the view starts, try the video stream first.
  useEffect(() => {
    if (running) {
      setMode('video');
      setVideoReady(false);
    }
  }, [running, address]);

  // If no picture arrives from the video stream within 7 seconds, switch to stills.
  useEffect(() => {
    if (!running || mode !== 'video' || videoReady) return;
    const timer = setTimeout(() => setMode('stills'), 7000);
    return () => clearTimeout(timer);
  }, [running, mode, videoReady]);

  // Fallback: ask for the next still as soon as the last one has arrived.
  useEffect(() => {
    if (!running || mode !== 'stills') return;
    let stopped = false;
    (async () => {
      while (!stopped) {
        const next = snapshotUrl(address);
        try {
          await Image.prefetch(next); // download first so the picture doesn't flicker
          if (stopped) return;
          setUri(next);
          setFailed(false);
          await sleep(20);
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
  }, [running, mode, address]);

  const html = useMemo(() => streamPage(`http://${address}:${PI_CLASSIFIER_PORT}/stream`), [address]);

  function onMessage(e: WebViewMessageEvent) {
    const msg = e.nativeEvent.data;
    if (msg === 'ok') setVideoReady(true);
    if (msg === 'fail') setMode('stills');
  }

  const showVideo = running && mode === 'video';
  const showStills = mode === 'stills' && !!uri && !failed;

  return (
    <View>
      <View style={[styles.box, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }]}>
        {!videoReady && !showStills && (
          <Text style={{ color: palette.textMuted }}>{failed ? 'Live view not available' : 'Starting live view…'}</Text>
        )}
        {showVideo && (
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: videoReady ? 1 : 0 }]}>
            <WebView
              source={{ html, baseUrl: `http://${address}:${PI_CLASSIFIER_PORT}` }}
              originWhitelist={['*']}
              javaScriptEnabled
              scrollEnabled={false}
              overScrollMode="never"
              onMessage={onMessage}
              style={styles.web}
              accessibilityLabel="Live view from the Pi camera"
            />
          </View>
        )}
        {showStills && (
          <Image
            source={{ uri: uri! }}
            style={StyleSheet.absoluteFill}
            resizeMode="cover"
            fadeDuration={0} // Android fades each new picture in by default, which looks like stutter
            accessibilityLabel="Live view from the Pi camera"
          />
        )}
        {/* The Pi judges only the middle square of the picture */}
        {(videoReady || showStills) && (
          <View pointerEvents="none" style={[styles.frame, { borderColor: palette.accent }]} />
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
  web: { flex: 1, backgroundColor: '#000' },
  frame: { height: '100%', aspectRatio: 1, borderWidth: 2, borderRadius: 12 },
  caption: { textAlign: 'center', fontSize: 12, marginTop: 6 },
});
