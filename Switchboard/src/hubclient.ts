// How the Worker talks to the hub Durable Object (one instance, always the same name).
import type { Mode } from './core';
import type { Hub } from './flow';

export interface HubNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(req: Request): Promise<Response> };
}

export interface HubApi extends Hub {
  setMode(mode: Mode): Promise<void>;
  status(): Promise<{ mode: Mode; phoneConnected: boolean }>;
  connect(req: Request): Promise<Response>;
}

export function hubClient(ns: HubNamespace): HubApi {
  const stub = () => ns.get(ns.idFromName('main'));
  const call = async <T>(path: string, init?: RequestInit): Promise<T> => {
    const res = await stub().fetch(new Request(`https://hub${path}`, init));
    if (!res.ok) throw new Error(`hub ${path} answered ${res.status}`);
    return (await res.json()) as T;
  };
  const post = (path: string, body: unknown) =>
    call<Record<string, unknown>>(path, { method: 'POST', body: JSON.stringify(body) });
  return {
    getMode: async () => (await call<{ mode: Mode }>('/mode')).mode,
    setMode: async (mode) => void (await call('/mode', { method: 'PUT', body: JSON.stringify({ mode }) })),
    status: () => call('/status'),
    seen: async (id) => (await post('/seen', { id })).seen === true,
    ask: async (job) => (await post('/ask', job)).result as 'sent' | 'not_connected',
    scan: async (job) => (await post('/scan', job)).result as 'sent' | 'not_connected',
    connect: (req) => stub().fetch(new Request('https://hub/ws', req)),
  };
}
