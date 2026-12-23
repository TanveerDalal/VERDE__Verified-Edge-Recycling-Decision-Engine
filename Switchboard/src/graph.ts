// Sending a WhatsApp text through Meta's Graph API. The access token only ever comes from a Worker secret.

export interface GraphEnv {
  WHATSAPP_ACCESS_TOKEN: string;
  WHATSAPP_PHONE_NUMBER_ID: string;
  GRAPH_VERSION?: string;
}

export async function sendText(env: GraphEnv, to: string, body: string): Promise<boolean> {
  if (!env.WHATSAPP_ACCESS_TOKEN || !env.WHATSAPP_PHONE_NUMBER_ID) {
    console.log('send: not configured');
    return false;
  }
  const version = env.GRAPH_VERSION || 'v23.0';
  try {
    const res = await fetch(`https://graph.facebook.com/${version}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: 'POST',
      headers: { authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body: body.slice(0, 4000) } }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) {
      console.log(`send: Meta answered HTTP ${res.status}`);
      return false;
    }
    return true;
  } catch {
    console.log('send: could not reach Meta');
    return false;
  }
}
