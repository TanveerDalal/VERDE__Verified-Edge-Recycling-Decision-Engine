// The messages inside one of Meta's webhook calls.

export interface Incoming {
  id: string;
  from: string;
  type: string;
  text: string;
  /** For a photo: Meta's id for the picture (never the picture itself). */
  mediaId?: string;
}

export function parseIncoming(raw: string): Incoming[] {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  const root = data as { object?: unknown; entry?: unknown };
  if (!root || root.object !== 'whatsapp_business_account' || !Array.isArray(root.entry)) return [];
  const out: Incoming[] = [];
  for (const entry of root.entry as { changes?: unknown }[]) {
    if (!entry || !Array.isArray(entry.changes)) continue;
    for (const change of entry.changes as { value?: { messages?: unknown } }[]) {
      const messages = change?.value?.messages;
      if (!Array.isArray(messages)) continue;
      for (const m of messages as { id?: unknown; from?: unknown; type?: unknown; text?: { body?: unknown }; image?: { id?: unknown } }[]) {
        if (typeof m?.id !== 'string' || typeof m.from !== 'string') continue;
        out.push({
          id: m.id,
          from: m.from,
          type: typeof m.type === 'string' ? m.type : 'unknown',
          text: m.type === 'text' && typeof m.text?.body === 'string' ? m.text.body : '',
          ...(m.type === 'image' && typeof m.image?.id === 'string' ? { mediaId: m.image.id } : {}),
        });
      }
    }
  }
  return out;
}
