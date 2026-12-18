// Keeps the phone brain alive while Verde is in the background.
// Android freezes an app the moment you switch to WhatsApp. An Android "foreground service" (the small
// "Verde is answering WhatsApp" notification) tells Android the app is doing real work, so the process, the
// relay worker and Llama 3.2 1B keep running behind WhatsApp.
//
// This file is only the on/off logic. The native part lives in backgroundDriver.ts, which is loaded on demand,
// so Expo Go and the tests never touch it.

export interface ForegroundDriver {
  start(): Promise<void>;
  stop(): Promise<void>;
}

export type BackgroundState = 'off' | 'starting' | 'on' | 'unavailable';

export interface BackgroundKeeper {
  /** true = keep the app alive in the background, false = let it sleep. Safe to call as often as you like. */
  set(on: boolean): void;
  /** Resolves when everything asked for so far has been done (for tests). */
  settled(): Promise<void>;
}

export function createBackgroundKeeper(
  load: () => Promise<ForegroundDriver>,
  onState: (state: BackgroundState, reason?: string) => void,
): BackgroundKeeper {
  let wanted = false;
  let driver: ForegroundDriver | null = null;
  let running = false;
  let chain: Promise<void> = Promise.resolve();

  const reconcile = async () => {
    if (wanted && !running) {
      onState('starting');
      try {
        driver = driver ?? (await load());
        await driver.start();
        running = true;
        onState('on');
      } catch (e) {
        running = false;
        onState('unavailable', e instanceof Error && e.message ? e.message : 'Could not start the background service.');
      }
    } else if (!wanted && running) {
      try {
        await driver?.stop();
      } catch {
        // stopping a service that is already gone is fine
      }
      running = false;
      onState('off');
    } else if (!wanted) {
      onState('off');
    }
  };

  return {
    set(on) {
      wanted = on;
      chain = chain.then(reconcile, reconcile);
    },
    settled: () => chain,
  };
}