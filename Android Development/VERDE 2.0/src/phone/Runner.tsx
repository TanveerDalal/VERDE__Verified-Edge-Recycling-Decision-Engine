// Llama 3.2 1B running ON this phone, through ExecuTorch (react-native-executorch).
// This file is loaded only when it's needed (see PhoneBrain.tsx), because it needs the native
// development build. It renders nothing: it loads the model and reports its state upward.

import { models, setTelemetryEnabled, useLLMChatSession } from 'react-native-executorch';
import { useCallback, useEffect, useRef } from 'react';
import { cleanAnswer, SYSTEM_PROMPT, userPrompt } from './prompt';

setTelemetryEnabled(false); // VERDE is privacy-first: don't send model download statistics

export type RunnerStatus = 'downloading' | 'loading' | 'ready' | 'error';

export interface RunnerState {
  status: RunnerStatus;
  progress: number; // 0..1 while downloading
  error?: string;
  answer: ((question: string, fact: string) => Promise<string>) | null;
}

export interface RunnerProps {
  onState: (state: RunnerState) => void;
}

// Created once, so the model is not reloaded on every render.
const MODEL = models.llm.LLAMA3_2_1B.DEFAULT;
const OPTIONS = {
  initialMessages: [{ role: 'system' as const, content: SYSTEM_PROMPT }],
  generationConfig: { maxNewTokens: 160, temperature: 0.2 },
};

function textOf(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.filter((p): p is string => typeof p === 'string').join('');
  return '';
}

export function Runner({ onState }: RunnerProps) {
  const session = useLLMChatSession(MODEL, OPTIONS);
  const { sendMessage, reset } = session;
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  // One question at a time; every question starts from the system prompt only (no memory of the last one).
  const answer = useCallback(
    (question: string, fact: string) => {
      if (!sendMessage || !reset) return Promise.reject(new Error('Llama 3.2 1B is not ready yet.'));
      const run = async () => {
        reset();
        const result = await sendMessage(userPrompt(question, fact));
        for (let i = result.messages.length - 1; i >= 0; i--) {
          const m = result.messages[i];
          if (m.role === 'assistant') return cleanAnswer(textOf(m.content), fact);
        }
        return fact;
      };
      const next = queue.current.then(run, run);
      queue.current = next.catch(() => undefined);
      return next;
    },
    [sendMessage, reset],
  );

  const status: RunnerStatus = session.error
    ? 'error'
    : session.isReady
      ? 'ready'
      : session.downloadProgress >= 100
        ? 'loading'
        : 'downloading';
  const progress = Math.max(0, Math.min(1, session.downloadProgress / 100));
  const error = session.error ? session.error.message : undefined;
  const ready = status === 'ready';

  useEffect(() => {
    onState({ status, progress, error, answer: ready ? answer : null });
  }, [status, progress, error, ready, answer, onState]);

  return null;
}