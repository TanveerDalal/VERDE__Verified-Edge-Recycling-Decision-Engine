// The one Durable Object ("the hub"): remembers the mode, holds the phone's live connection and the questions waiting
// for an answer. All its decisions live in core.ts. This file only connects them to Cloudflare.
// Uses a hibernating WebSocket, so it costs nothing while the phone is connected and quiet.

import { HubCore, type Mode, type PhoneSocket } from './core';
import { type GraphEnv, sendText } from './graph';

interface Sock {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  serializeAttachment(value: unknown): void;
  deserializeAttachment(): unknown;
}
interface State {
  storage: {
    get<T>(key: string): Promise<T | undefined>;
    put(key: string, value: unknown): Promise<void>;
    delete(key: string): Promise<unknown>;
    setAlarm(at: number): Promise<void>;
  };
  acceptWebSocket(ws: Sock): void;
  getWebSockets(): Sock[];
  setWebSocketAutoResponse(pair: unknown): void;
  getWebSocketAutoResponseTimestamp(ws: Sock): Date | null;
}
declare const WebSocketPair: new () => { 0: Sock; 1: Sock };
declare const WebSocketRequestResponsePair: new (request: string, response: string) => unknown;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export class PhoneHub {
  private readonly core: HubCore;

  constructor(private readonly state: State, env: GraphEnv) {
    state.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    this.core = new HubCore({
      storage: state.storage,
      send: (to, body) => sendText(env, to, body),
      sockets: () =>
        state.getWebSockets().map(
          (ws): PhoneSocket => ({
            send: (d) => ws.send(d),
            lastSeen: () => {
              const a = (ws.deserializeAttachment() as { seen?: number } | null) ?? {};
              return Math.max(a.seen ?? 0, state.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0);
            },
          }),
        ),
    });
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    switch (url.pathname) {
      case '/ws': {
        if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') return json({ error: 'expected websocket' }, 426);
        for (const old of this.state.getWebSockets()) old.close(1000, 'replaced by a newer connection');
        const pair = new WebSocketPair();
        this.state.acceptWebSocket(pair[1]);
        pair[1].serializeAttachment({ seen: Date.now() });
        return new Response(null, { status: 101, webSocket: pair[0] } as ResponseInit);
      }
      case '/mode': {
        if (req.method === 'PUT') {
          const { mode } = (await req.json()) as { mode?: unknown };
          if (mode !== 'pi' && mode !== 'phone') return json({ error: 'mode must be pi or phone' }, 400);
          await this.core.setMode(mode as Mode);
        }
        return json({ mode: await this.core.getMode() });
      }
      case '/status':
        return json(await this.core.status());
      case '/seen': {
        const { id } = (await req.json()) as { id?: unknown };
        return json({ seen: typeof id === 'string' ? await this.core.seen(id) : false });
      }
      case '/ask':
        return json({ result: await this.core.ask((await req.json()) as { sender: string; question: string; fact: string }) });
      case '/scan':
        return json({ result: await this.core.scan((await req.json()) as { sender: string; mime: string; image: string }) });
      case '/handoff/create':
        return json(await this.core.createHandoff((await req.json()) as never));
      case '/handoff/claim': {
        const { sender, code } = (await req.json()) as { sender: string; code: string };
        return json(await this.core.claimHandoff(sender, code));
      }
      case '/session/get':
        return json({ session: await this.core.getSession(((await req.json()) as { sender: string }).sender) });
      case '/session/set': {
        const { sender, topic, fact } = (await req.json()) as { sender: string; topic: string; fact: string };
        await this.core.setSession(sender, topic, fact);
        return json({ ok: true });
      }
      default:
        return json({ error: 'not found' }, 404);
    }
  }

  async webSocketMessage(ws: Sock, message: string | ArrayBuffer): Promise<void> {
    ws.serializeAttachment({ seen: Date.now() });
    if (typeof message !== 'string') return;
    if (message === 'ping') return void ws.send('pong');
    if (message.length > 20_000) return; // a phone's answer or scan result is a few KB
    await this.core.onPhoneMessage(message);
  }

  async webSocketClose(ws: Sock, code: number): Promise<void> {
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code);
    } catch {
      /* already closed */
    }
  }

  async alarm(): Promise<void> {
    await this.core.onAlarm();
  }
}
