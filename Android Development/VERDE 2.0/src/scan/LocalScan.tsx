// Scan on this phone, with no Pi: loads the EfficientNet-B0 model (only when the phone is the one checking photos)
// and turns a photo into the same result the Pi would send.
//
// The model needs the native build. If it can't load, this says "unavailable" and the rest of the app keeps working.

import React, { Component, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ScanOutcome } from '../api/pi';
import { buildLocalResult } from '../logic/localAdvice';
import { useSettings } from '../state/settings';
import { type PickedPhoto, photoToImageBuffer } from './photo';
import type { ScanRunnerProps, ScanRunnerState } from './ScanRunner';

export type LocalScanStatus = 'off' | 'unavailable' | 'downloading' | 'loading' | 'ready' | 'error';

export interface LocalScan {
  status: LocalScanStatus;
  progress: number;
  message?: string;
  /** Classify a photo on this phone. Rejects with a readable reason if the model isn't ready. */
  classifyPhoto: (photo: PickedPhoto) => Promise<ScanOutcome>;
}

const NOT_AVAILABLE = "This build can't run the scan model. Install the Verde preview build.";

const Ctx = createContext<LocalScan | null>(null);

export function useLocalScan(): LocalScan {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useLocalScan must be used inside <LocalScanProvider>');
  return ctx;
}

class Guard extends Component<{ onError: (message: string) => void; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    this.props.onError(error instanceof Error && error.message ? error.message : NOT_AVAILABLE);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function describeLocalScan(s: Pick<LocalScan, 'status' | 'progress' | 'message'>): string {
  switch (s.status) {
    case 'off':
      return 'The scan model on this phone is switched off (the Pi checks photos).';
    case 'unavailable':
      return s.message ?? NOT_AVAILABLE;
    case 'downloading':
      return `Downloading the scan model… ${Math.round(s.progress * 100)}% (16 MB, once)`;
    case 'loading':
      return 'Loading the scan model…';
    case 'error':
      return `The scan model could not start. ${s.message ?? ''}`.trim();
    default:
      return 'The scan model is ready on this phone.';
  }
}

export function LocalScanProvider({ children }: { children: React.ReactNode }) {
  const { settings } = useSettings();
  // The scan model is also needed while WhatsApp photos are answered on this phone (phone mode), whatever the
  // "scan on" setting says, because a photo sent on WhatsApp is scanned here.
  const whatsappOnPhone = settings.whatsappBrain === 'phone' && !settings.phoneStopped;
  const wanted = settings.modelSource === 'phone' || whatsappOnPhone;

  const [Runner, setRunner] = useState<React.ComponentType<ScanRunnerProps> | null>(null);
  const [unavailable, setUnavailable] = useState<string | null>(null);
  const [runner, setRunnerState] = useState<ScanRunnerState | null>(null);
  const runnerRef = useRef<ScanRunnerState | null>(null);
  runnerRef.current = runner;

  useEffect(() => {
    if (!wanted || Runner || unavailable) return;
    let cancelled = false;
    import('./ScanRunner')
      .then((m) => !cancelled && setRunner(() => m.ScanRunner))
      .catch(() => !cancelled && setUnavailable(NOT_AVAILABLE));
    return () => {
      cancelled = true;
    };
  }, [wanted, Runner, unavailable]);

  useEffect(() => {
    if (!wanted) setRunnerState(null); // switching it off unloads the model and frees the memory
  }, [wanted]);

  const status = useMemo(() => {
    if (!wanted) return { status: 'off' as const, progress: 0 };
    if (unavailable) return { status: 'unavailable' as const, progress: 0, message: unavailable };
    if (!runner) return { status: 'loading' as const, progress: 0 };
    return { status: runner.status, progress: runner.progress, message: runner.error };
  }, [wanted, unavailable, runner]);

  const classifyPhoto = useCallback(async (photo: PickedPhoto): Promise<ScanOutcome> => {
    const r = runnerRef.current;
    if (!r || !r.classify) {
      const why =
        r?.status === 'error'
          ? `The scan model could not start. ${r.error ?? ''}`.trim()
          : r?.status === 'downloading'
            ? `The scan model is still downloading (${Math.round(r.progress * 100)}%). Try again in a moment.`
            : 'The scan model is not ready yet. The first time it needs internet to download (16 MB).';
      throw new Error(why);
    }
    const start = Date.now();
    const pixels = await photoToImageBuffer(photo);
    const ranked = await r.classify(pixels);
    const top = ranked[0];
    if (!top) throw new Error('The scan model gave no answer.');
    const probabilities: Record<string, number> = {};
    for (const c of ranked) probabilities[c.label] = Math.round(c.confidence * 10000) / 10000;
    return {
      result: buildLocalResult(top.label, top.confidence, probabilities),
      roundTripMs: Date.now() - start,
      photoUri: photo.uri,
      source: 'phone',
    };
  }, []);

  const value = useMemo<LocalScan>(() => ({ ...status, classifyPhoto }), [status, classifyPhoto]);

  return (
    <Ctx.Provider value={value}>
      {children}
      {wanted && Runner && !unavailable && (
        <Guard onError={setUnavailable}>
          <Runner onState={setRunnerState} />
        </Guard>
      )}
    </Ctx.Provider>
  );
}
