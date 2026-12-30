// Scan history, "Wrong answer?" reports and feedback notes, kept on this phone (AsyncStorage).
// Nothing here is sent anywhere yet. The VERDE upload is a later ticket.

import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ScanOutcome } from '../api/pi';
import {
  Activity,
  addNote,
  addScan,
  EMPTY_ACTIVITY,
  makeFeedback,
  MAX_NOTES,
  MAX_SCANS,
  makeReport,
  recordFromOutcome,
  removeScan,
  sanitizeActivity,
  WrongReport,
} from '../logic/history';

import { removeFeedback } from '../logic/feedback';

const KEY = 'verde.activity.v1';

interface Ctx extends Activity {
  loaded: boolean;
  addScanResult: (outcome: ScanOutcome) => void;
  addWrongReport: (scanId: string, suggested: WrongReport['suggested'], note: string) => void;
  addFeedbackNote: (text: string, kind?: string, parts?: string[], ratings?: Record<string, number>) => void;
  deleteFeedbackNote: (id: string) => void;
  clearScans: () => void;
  deleteScan: (id: string) => void;
}

const HistoryContext = createContext<Ctx | null>(null);

export function HistoryProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<Activity>(EMPTY_ACTIVITY);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(KEY);
        if (raw) {
          const saved = sanitizeActivity(JSON.parse(raw));
          // Anything added while loading stays on top of what was saved.
          setData((now) => ({
            scans: [...now.scans, ...saved.scans].slice(0, MAX_SCANS),
            reports: [...now.reports, ...saved.reports].slice(0, MAX_NOTES),
            feedback: [...now.feedback, ...saved.feedback].slice(0, MAX_NOTES),
          }));
        }
      } catch {
        // first launch or unreadable storage: start empty
      } finally {
        setLoaded(true);
      }
    })();
  }, []);

  const change = useCallback((fn: (prev: Activity) => Activity) => {
    setData((prev) => {
      const next = fn(prev);
      AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const addScanResult = useCallback(
    (outcome: ScanOutcome) => change((p) => ({ ...p, scans: addScan(p.scans, recordFromOutcome(outcome, Date.now())) })),
    [change],
  );
  const addWrongReport = useCallback(
    (scanId: string, suggested: WrongReport['suggested'], note: string) =>
      change((p) => ({ ...p, reports: addNote(p.reports, makeReport(scanId, suggested, note, Date.now())) })),
    [change],
  );
  const addFeedbackNote = useCallback(
    (text: string, kind?: string, parts?: string[], ratings?: Record<string, number>) =>
      change((p) => ({ ...p, feedback: addNote(p.feedback, makeFeedback(text, Date.now(), kind, parts, ratings)) })),
    [change],
  );
  const deleteFeedbackNote = useCallback(
    (id: string) => change((p) => ({ ...p, feedback: removeFeedback(p.feedback, id) })),
    [change],
  );
  const clearScans = useCallback(() => change((p) => ({ ...p, scans: [] })), [change]);
  const deleteScan = useCallback((id: string) => change((p) => ({ ...p, scans: removeScan(p.scans, id) })), [change]);

  const value = useMemo<Ctx>(
    () => ({ ...data, loaded, addScanResult, addWrongReport, addFeedbackNote, deleteFeedbackNote, clearScans, deleteScan }),
    [data, loaded, addScanResult, addWrongReport, addFeedbackNote, deleteFeedbackNote, clearScans, deleteScan],
  );
  return <HistoryContext.Provider value={value}>{children}</HistoryContext.Provider>;
}

export function useHistory(): Ctx {
  const ctx = useContext(HistoryContext);
  if (!ctx) throw new Error('useHistory must be used inside <HistoryProvider>');
  return ctx;
}
