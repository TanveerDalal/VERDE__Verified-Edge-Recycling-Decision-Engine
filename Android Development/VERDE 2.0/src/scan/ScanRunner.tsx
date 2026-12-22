// The EfficientNet-B0 scan model running ON this phone, through ExecuTorch (react-native-executorch).
// Like Runner.tsx for Llama, it renders nothing: it loads the model and reports its state upward.

import { useClassifier } from 'react-native-executorch';
import type { cv } from 'react-native-executorch';
import { useEffect } from 'react';
import { CLASS_IDS, SCAN_MODEL, type ClassId } from './model';

export type ScanRunnerStatus = 'downloading' | 'loading' | 'ready' | 'error';

export interface ScanRunnerState {
  status: ScanRunnerStatus;
  progress: number; // 0..1 while downloading
  error?: string;
  classify: ((input: cv.ImageBuffer) => Promise<{ label: ClassId; confidence: number }[]>) | null;
}

export interface ScanRunnerProps {
  onState: (state: ScanRunnerState) => void;
}

export function ScanRunner({ onState }: ScanRunnerProps) {
  const { isReady, error, downloadProgress, classify } = useClassifier(SCAN_MODEL);

  useEffect(() => {
    const status: ScanRunnerStatus = error ? 'error' : isReady ? 'ready' : downloadProgress < 100 ? 'downloading' : 'loading';
    onState({
      status,
      progress: downloadProgress / 100,
      error: error ? (error instanceof Error ? error.message : String(error)) : undefined,
      classify: isReady && classify ? (input) => classify(input) : null,
    });
  }, [isReady, error, downloadProgress, classify, onState]);

  return null;
}

export { CLASS_IDS };
