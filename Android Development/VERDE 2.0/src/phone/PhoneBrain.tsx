// Everything about Llama 3.2 1B on this phone:
//  - loads the model (only when you choose it) and tells the rest of the app how it is doing
//  - while "WhatsApp answers with: Phone" is on, answers the questions the Pi hands over
//
// The model needs the development build. In Expo Go it can't load, so this file says
// "unavailable" and the rest of the app keeps working.

import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import React, { Component, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { pollNext, postReply } from '../api/relay';
import { useSettings } from '../state/settings';
import type { RunnerProps, RunnerState } from './Runner';
import { startWorker, WorkerState } from './worker';

export type LlmStatus = 'off' | 'unavailable' | 'downloading' | 'loading' | 'ready' | 'error';

export interface PhoneBrain {
  llm: { status: LlmStatus; progress: number; message?: string };
  worker: { state: WorkerState; answered: number; error?: string };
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
  const { settings } = useSettings();
  const wanted = settings.engine === 'phone' || settings.whatsappBrain === 'phone';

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

  // --- WhatsApp phone mode: answer the Pi's questions while the app is open ---------------
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setAppActive(s === 'active'));
    return () => sub.remove();
  }, []);

  const [worker, setWorker] = useState<PhoneBrain['worker']>({ state: 'stopped', answered: 0 });
  const address = settings.piAddress;
  const token = settings.llamaToken;
  const running = settings.whatsappBrain === 'phone' && llm.status === 'ready' && appActive && !!address && !!token;

  useEffect(() => {
    if (!running) {
      setWorker((w) => ({ ...w, state: 'stopped', error: undefined }));
      return;
    }
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {}); // Android freezes a sleeping app, so keep the screen on
    const w = startWorker({
      poll: (signal) => pollNext(address, token, signal),
      reply: (id, answer) => postReply(address, token, id, answer),
      answer: askLocal,
      onState: (state, info) => setWorker({ state, answered: info.answered, error: info.error }),
    });
    return () => {
      w.stop();
      deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
    };
  }, [running, address, token, askLocal]);

  const value = useMemo<PhoneBrain>(() => ({ llm, worker, askLocal }), [llm, worker, askLocal]);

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