// One small helper so every call to the Pi has a timeout and a clear error.

export class PiError extends Error {
  constructor(
    message: string,
    public kind: 'offline' | 'timeout' | 'busy' | 'auth' | 'server' | 'not_set' | 'photo',
  ) {
    super(message);
    this.name = 'PiError';
  }
}

export async function fetchJson<T>(url: string, init: RequestInit & { timeoutMs: number }): Promise<T> {
  const { timeoutMs, ...rest } = init;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...rest, signal: controller.signal });
    if (res.status === 429) throw new PiError('The Pi is busy with another request. Try again in a moment.', 'busy');
    if (res.status === 401 || res.status === 403) throw new PiError('The Pi did not accept the Llama token.', 'auth');
    if (!res.ok) throw new PiError(`The Pi answered with an error (${res.status}).`, 'server');
    return (await res.json()) as T;
  } catch (e) {
    if (e instanceof PiError) throw e;
    if (e instanceof Error && e.name === 'AbortError') {
      throw new PiError('The Pi took too long to answer.', 'timeout');
    }
    const reason = e instanceof Error && e.message ? ` (${e.message})` : '';
    throw new PiError(`Can't reach the Pi. Is it on, and are you on the same Wi-Fi?${reason}`, 'offline');
  } finally {
    clearTimeout(timer);
  }
}