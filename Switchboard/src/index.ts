// VERDE switchboard (SCRUM-31): the public front door for WhatsApp, on Cloudflare Workers.
import { type Ctx, type Env, handle } from './router';

export { PhoneHub } from './hub';

export default {
  fetch(request: Request, env: Env, ctx: Ctx): Promise<Response> {
    return handle(request, env, ctx);
  },
};
