import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PiError } from '../src/api/http';
import type { Job, ScanJob, ScanReport } from '../src/logic/switchboardLink';
import { startWorker, type WorkerDeps } from '../src/phone/worker';

const REPORT: ScanReport = { label: 'Glass', confidence: 0.9, uncertain: false, bin: 'Glass recycling', steps: [], warnings: [], why_it_matters: '' };

function run(jobs: (Job | ScanJob)[], over: Partial<WorkerDeps> = {}) {
  const sent: string[] = [];
  const queue = [...jobs];
  let stop: () => void = () => {};
  const deps: WorkerDeps = {
    poll: async () => {
      const j = queue.shift();
      if (!j) {
        stop();
        return null;
      }
      return j;
    },
    reply: async (id, text) => (sent.push(`answer ${id}: ${text}`), true),
    answer: async (_q, fact) => `LLM says: ${fact}`,
    scan: async () => REPORT,
    replyScan: async (id, report) => (sent.push(`scan ${id}: ${report ? report.label : 'failed'}`), true),
    onState: () => {},
    sleep: async () => {},
    ...over,
  };
  const w = startWorker(deps);
  stop = w.stop;
  return { sent, done: w.done };
}

test('a question is answered by the model and sent back', async () => {
  const r = run([{ id: 'q1', question: 'Where do batteries go?', fact: 'A shop.' }]);
  await r.done;
  assert.deepEqual(r.sent, ['answer q1: LLM says: A shop.']);
});

test('a photo is scanned on the phone and the result sent back', async () => {
  const r = run([{ id: 's1', image: 'AAAA' }]);
  await r.done;
  assert.deepEqual(r.sent, ['scan s1: Glass']);
});

test('a photo the phone cannot scan is reported as failed, never guessed, and the next job still runs', async () => {
  let n = 0;
  const r = run(
    [
      { id: 's1', image: 'AAAA' },
      { id: 'q1', question: 'Where do batteries go?', fact: 'A shop.' },
    ],
    {
      scan: async () => {
        n += 1;
        throw new Error('The scan model is not ready yet.');
      },
    },
  );
  await r.done;
  assert.equal(n, 1);
  assert.deepEqual(r.sent, ['scan s1: failed', 'answer q1: LLM says: A shop.']);
});

test('if the line is down when the result is ready, the worker backs off instead of crashing', async () => {
  const states: string[] = [];
  let first = true;
  const r = run([{ id: 's1', image: 'AAAA' }], {
    replyScan: async () => {
      if (first) {
        first = false;
        throw new PiError('offline', 'offline');
      }
      return true;
    },
    onState: (s) => void states.push(s),
  });
  await r.done;
  assert.ok(states.includes('offline'));
});
