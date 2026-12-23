// What the phone tells the switchboard after scanning a WhatsApp photo: only the parts the reply needs,
// never the picture and never the full probability list.

import type { ScanResult } from '../api/pi';
import type { ScanReport } from './switchboardLink';

const strings = (v: string[] | null | undefined, max: number): string[] =>
  (v ?? []).filter((x): x is string => typeof x === 'string' && x.length > 0).slice(0, max);

export function toScanReport(r: ScanResult): ScanReport {
  return {
    label: r.label ?? '',
    confidence: typeof r.confidence === 'number' ? r.confidence : null,
    uncertain: r.uncertain === true,
    bin: r.bin ?? '',
    steps: strings(r.steps, 5),
    warnings: strings(r.warnings, 3),
    why_it_matters: r.why_it_matters ?? '',
  };
}
