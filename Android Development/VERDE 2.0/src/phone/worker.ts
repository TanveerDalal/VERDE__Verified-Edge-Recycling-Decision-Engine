// The loop that answers WhatsApp questions while "WhatsApp answers with: Phone" is on.
// It asks the switchboard's live line for the next question (or photo), writes an answer or scans it with the on-phone
// models, sends it back, and asks again. No React in here, so it can be tested on its own.

import { PiError } from '../api/http';
import { isScanJob, type Job, type ScanJob, type ScanReport } from '../logic/switchboardLink';

export type WorkerState = 'stopped' | 'waiting' | 'answering' | 'offline' | 'auth_error';

export interface WorkerDeps {
  poll: (signal: AbortSignal) => Promise<Job | ScanJob | null>;
  reply: (id: string, answer: string) => Promise<boolean>;
  answer: (question: string, fact: string) => Promise<string>;
  /** Scan a WhatsApp photo (base64 JPEG) with the model on this phone. Throws if it can't. */
  scan: (image: string) => Promise<ScanReport>;
  replyScan: (id: string, report: ScanReport | null) => Promise<boolean>;
  onState: (state: WorkerState, info: { answered: number; error?: string }) => void;
  /** Resolves after ms, or straight away if stopped. Replaceable so tests don't wait. */
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
}

const defaultSleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal.aborted) return resolve();
    const t = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(t);
      resolve();
    });
  });

export function startWorker(deps: WorkerDeps): { stop: () => void; done: Promise<void> } {
  const controller = new AbortController();
  const { signal } = controller;
  const sleep = deps.sleep ?? defaultSleep;
  let answered = 0;
  let fails = 0;

  const run = async () => {
    deps.onState('waiting', { answered });
    while (!signal.aborted) {
      try {
        const job = await deps.poll(signal);
        fails = 0;
        if (signal.aborted) break;
        if (!job) {
          deps.onState('waiting', { answered });
          continue;
        }
        deps.onState('answering', { answered });
        if (isScanJob(job)) {
          let report: ScanReport | null;
          try {
            report = await deps.scan(job.image);
          } catch {
            report = null; // say so on WhatsApp: a wrong guess would be worse than "couldn't scan it"
          }
          await deps.replyScan(job.id, report);
          answered += 1;
          deps.onState('waiting', { answered });
          continue;
        }
        let text: string;
        try {
          text = (await deps.answer(job.question, job.fact)).trim();
        } catch {
          text = ''; // the model failed on this one: send the checked fact instead of leaving WhatsApp waiting
        }
        await deps.reply(job.id, text || job.fact); // false = the switchboard had already given up; that's fine
        answered += 1;
        deps.onState('waiting', { answered });
      } catch (e) {
        if (signal.aborted) break;
        fails += 1;
        if (e instanceof PiError && e.kind === 'auth') {
          deps.onState('auth_error', { answered, error: e.message });
          await sleep(10000, signal);
        } else {
          deps.onState('offline', { answered, error: e instanceof Error ? e.message : 'Lost the switchboard.' });
          await sleep(Math.min(2000 * 2 ** (fails - 1), 15000), signal);
        }
      }
    }
    deps.onState('stopped', { answered });
  };

  const done = run();
  return { stop: () => controller.abort(), done };
}