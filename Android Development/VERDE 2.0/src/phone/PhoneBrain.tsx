// Everything about Llama 3.2 1B on this phone:
//  - loads the model (only when you choose it) and tells the rest of the app how it is doing
//  - while "WhatsApp answers with: Phone" is on, answers the questions the switchboard sends down, even when
//    you are in another app (an Android foreground service keeps Verde and the model alive)
//
// The model needs the development build. In Expo Go it can't load, so this file says
// "unavailable" and the rest of the app keeps working.

import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import React, { Component, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { openLink } from '../api/switchboard';
import { base64ToBytes } from '../logic/base64';
import { toScanReport } from '../logic/scanReport';
import { useLocalScan } from '../scan/LocalScan';
import { useSettings } from '../state/settings';
import type { RunnerProps, RunnerState } from './Runner';
import { BackgroundState, createBackgroundKeeper } from './background';
import { onStopRequest } from './stopSignal';
import { startWorker, WorkerState } from './worker';

export type LlmStatus = 'off' | 'unavailable' | 'downloading' | 'loading' | 'ready' | 'error';

export interface PhoneBrain {
  llm: { status: LlmStatus; progress: number; message?: string };
  worker: { state: WorkerState; answered: number; error?: string };
  /** Whether Android is keeping Verde alive behind other apps (the "Verde is answering WhatsApp" notification). */
  background: { state: BackgroundState; reason?: string };
  /** Llama 3.2 1B on this phone rewrites one checked fact. Rejects with a readable reason if it can't. */
  askLocal: (question: string, fact: string) => Promise<string>;
}

const NOT_AVAILABLE = "This build can't run Llama 3.2 1B. Install the Verde development build (not Expo Go).";
const KEEP_AWAKE_TAG = 'verde-phone-mode';

const Ctx = createContext<PhoneBrain | null>(null);

export function usePhoneBrain(): PhoneBrain {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('usePhoneBrain must be used inside <PhoneBrainProvider>');
  return ctx;
}

/** Catches a native-module crash so the whole app doesn't go down with it. */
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

export function describeLlm(llm: PhoneBrain['llm']): string {
  switch (llm.status) {
    case 'off':
      return 'Llama 3.2 1B is switched off.';
    case 'unavailable':
      return llm.message ?? NOT_AVAILABLE;
    case 'downloading':
      return `Downloading Llama 3.2 1B… ${Math.round(llm.progress * 100)}% (about 1 GB, once)`;
    case 'loading':
      return 'Loading Llama 3.2 1B…';
    case 'error':
      return `Llama 3.2 1B could not start. ${llm.message ?? ''}`.trim();
    default:
      return 'Llama 3.2 1B is ready on this phone.';
  }
}

export function PhoneBrainProvider({ children }: { children: React.ReactNode }) {
  const { settings, update } = useSettings();
  const { classifyPhoto } = useLocalScan();
  // "Stop" on the notification switches Llama off for WhatsApp until you start it again (Account > WhatsApp answers).
  const whatsappOnPhone = settings.whatsappBrain === 'phone' && !settings.phoneStopped;
  const wanted = settings.engine === 'phone' || whatsappOnPhone;

  useEffect(() => onStopRequest(() => update({ phoneStopped: true })), [update]);

  const [Runner, setRunner] = useState<React.ComponentType<RunnerProps> | null>(null);
  const [unavailable, setUnavailable] = useState<string | null>(null);
  const [runner, setRunnerState] = useState<RunnerState | null>(null);
  const runnerRef = useRef<RunnerState | null>(null);
  runnerRef.current = runner;

  // Load the runner code the first time it's wanted. If the native module is missing this fails quietly.
  useEffect(() => {
    if (!wanted || Runner || unavailable) return;
    let cancelled = false;
    import('./Runner')
      .then((m) => !cancelled && setRunner(() => m.Runner))
      .catch(() => !cancelled && setUnavailable(NOT_AVAILABLE));
    return () => {
      cancelled = true;
    };
  }, [wanted, Runner, unavailable]);

  useEffect(() => {
    if (!wanted) setRunnerState(null); // switching it off unloads the model and frees the memory
  }, [wanted]);

  const llm = useMemo<PhoneBrain['llm']>(() => {
    if (!wanted) return { status: 'off', progress: 0 };
    if (unavailable) return { status: 'unavailable', progress: 0, message: unavailable };
    if (!runner) return { status: 'loading', progress: 0 };
    return { status: runner.status, progress: runner.progress, message: runner.error };
  }, [wanted, unavailable, runner]);

  const askLocal = useCallback(async (question: string, fact: string) => {
    const r = runnerRef.current;
    if (!r || !r.answer) throw new Error('Llama 3.2 1B is not ready yet.');
    return r.answer(question, fact);
  }, []);

  // --- WhatsApp phone mode: answer the Pi's questions, also while Verde is behind another app ----
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setAppActive(s === 'active'));
    return () => sub.remove();
  }, []);

  const [worker, setWorker] = useState<PhoneBrain['worker']>({ state: 'stopped', answered: 0 });
  const address = settings.switchboardAddress;
  const token = settings.switchboardKey;
  const phoneMode = whatsappOnPhone && !!address && !!token;
  const running = phoneMode && llm.status === 'ready';

  // The foreground service goes on as soon as phone mode is chosen (so the model can finish downloading and
  // loading behind WhatsApp too) and off when you switch back to the Pi.
  const [background, setBackground] = useState<PhoneBrain['background']>({ state: 'off' });
  const keeper = useRef<ReturnType<typeof createBackgroundKeeper> | null>(null);
  if (!keeper.current) {
    keeper.current = createBackgroundKeeper(
      () => import('./backgroundDriver').then((m) => m.driver),
      (state, reason) => setBackground({ state, reason }),
    );
  }
  useEffect(() => {
    keeper.current?.set(phoneMode);
  }, [phoneMode]);

  useEffect(() => {
    if (!running) {
      setWorker((w) => ({ ...w, state: 'stopped', error: undefined }));
      return;
    }
    const link = openLink(address, token);
    const w = startWorker({
      poll: (signal) => link.poll(signal),
      reply: (id, answer) => link.reply(id, answer),
      answer: askLocal,
      // A photo sent on WhatsApp is scanned by the model on this phone. If it isn't ready this throws, and
      // the switchboard tells the person so on WhatsApp.
      scan: async (image) => toScanReport((await classifyPhoto({ uri: '', orientation: 1, jpeg: base64ToBytes(image) })).result),
      replyScan: (id, report) => link.replyScan(id, report),
      onState: (state, info) => setWorker({ state, answered: info.answered, error: info.error }),
    });
    return () => {
      w.stop();
      link.close();
    };
  }, [running, address, token, askLocal, classifyPhoto]);

  // With the screen on and Verde in front, keep the screen awake. Behind another app Android doesn't need it.
  useEffect(() => {
    if (!running || !appActive) return;
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
    return () => {
      deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
    };
  }, [running, appActive]);

  const value = useMemo<PhoneBrain>(() => ({ llm, worker, background, askLocal }), [llm, worker, background, askLocal]);

  return (
    <Ctx.Provider value={value}>
      {children}
      {wanted && Runner && !unavailable ? (
        <Guard onError={setUnavailable}>
          <Runner onState={setRunnerState} />
        </Guard>
      ) : null}
    </Ctx.Provider>
  );
}