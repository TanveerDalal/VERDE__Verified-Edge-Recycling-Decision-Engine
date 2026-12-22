// The "Stop" button on the "Verde is answering WhatsApp" notification calls requestStop().
// The phone brain listens (see PhoneBrain.tsx) and switches itself off. No React Native in here, so tests can run it.

type Listener = () => void;

const listeners = new Set<Listener>();

/** Call fn whenever Stop is pressed. Returns a function that stops listening. */
export function onStopRequest(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Tell everyone listening that Stop was pressed. Returns true if anyone heard it. */
export function requestStop(): boolean {
  const heard = [...listeners];
  heard.forEach((fn) => fn());
  return heard.length > 0;
}
