/**
 * A web editor's relay. A server cannot be reached from the internet without a port opened and a
 * certificate bought, and most game hosts allow neither, so the plugin dials out to this worker
 * instead and a browser meets it here. Everything that passes through is encrypted end to end with
 * a key that only the link holds, in its fragment, which a browser never sends anywhere: the relay
 * carries bytes it cannot read, and a stolen relay holds nothing.
 *
 * One worker serves one product's editor: each project deploys it under a name of its own, with its
 * editor's files as the static assets (see README.md). It knows nothing of what the editor does.
 *
 * Routes:
 *   GET /…                             the editor itself, the project's static assets
 *                                      (wrangler.toml [assets]), answered before this worker is asked
 *   GET /session/<id>/plugin?claim=…   the plugin's socket; the first claim on an id owns it
 *   GET /session/<id>/browser          a browser's socket, from the editor on this origin only
 *
 * The session "demo" is the public demo, the editor anybody can open at /#demo with no server of
 * their own. Only a plugin holding the secret in DEMO_SECRET (wrangler secret put DEMO_SECRET) may
 * be its server, the newest such plugin takes it over whatever claim came before, and it takes more
 * browsers than a server's own session. Its key is public, so what passes through it is not
 * secret: the plugin behind it is in demo mode and saves nothing. With no DEMO_SECRET set there is
 * no demo.
 *
 * Between the relay and the plugin each message carries a header: one byte of kind and four of the
 * browser connection it is about. 1 opened (the browser's address and country follow as JSON, so
 * an admin can see where an editor is open), 2 data, 3 closed (from the plugin, a close code
 * follows). A browser sends and receives the bare encrypted bytes.
 */
import {DurableObject} from 'cloudflare:workers';

const ID = /^[A-Za-z0-9_-]{11}$/;
const CLAIM = /^[0-9a-f]{64}$/;
const MAX_BROWSERS = 8;
const DEMO = 'demo';
const MAX_DEMO_BROWSERS = 32;
const MAX_MESSAGE = 1024 * 1024;
const OPENED = 1, DATA = 2, CLOSED = 3;

/** A session nobody has used for this long is forgotten, its claim with it. */
const FORGET_AFTER = 6 * 60 * 60 * 1000;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    const match = url.pathname.match(/^\/session\/([^/]+)\/(plugin|browser)$/);
    if (!match || !(ID.test(match[1]) || match[1] === DEMO)) return new Response('Not found', {status: 404});
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', {status: 426});

    const side = match[2];
    if (side === 'browser' && request.headers.get('Origin') !== url.origin) return new Response('Forbidden', {status: 403});
    if (side === 'plugin' && !CLAIM.test(url.searchParams.get('claim') || '')) return new Response('Forbidden', {status: 403});
    if (side === 'plugin' && match[1] === DEMO && !(await demoSecret(url.searchParams.get('demo'), env))) return new Response('Forbidden', {status: 403});

    const caller = request.headers.get('CF-Connecting-IP') || 'unknown';
    const limit = side === 'plugin' ? env.PLUGIN_LIMIT : env.BROWSER_LIMIT;
    if (limit && !(await limit.limit({key: caller})).success) return new Response('Too many connections', {status: 429});

    return env.SESSIONS.get(env.SESSIONS.idFromName(match[1])).fetch(request);
  },
};

/**
 * One editor session: the plugin's socket and the browsers looking at it. It never reads what they
 * send each other; it only checks the plugin is the one that first claimed the session.
 */
export class Session extends DurableObject {
  async fetch(request) {
    const url = new URL(request.url);
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    const demo = url.pathname.startsWith('/session/' + DEMO + '/');
    if (url.pathname.endsWith('/plugin')) {
      const claim = await sha256(url.searchParams.get('claim'));
      const held = await this.ctx.storage.get('claim');
      if (held && held !== claim && !demo) return new Response('This session belongs to another server', {status: 403});
      if (held !== claim) await this.ctx.storage.put('claim', claim);
      const replaced = this.ctx.getWebSockets('plugin').length;
      for (const old of this.ctx.getWebSockets('plugin')) shut(old, 4409, 'Replaced');
      for (const browser of this.ctx.getWebSockets('browser')) shut(browser, 4410, 'The server reconnected');
      const since = ((await this.ctx.storage.get('plugins')) || 0) + 1;
      await this.ctx.storage.put('plugins', since);
      this.ctx.acceptWebSocket(server, ['plugin']);
      server.serializeAttachment({since, demo});
      await this.ctx.storage.deleteAlarm();
      note('server connected', {demo, since, replaced});
      return new Response(null, {status: 101, webSocket: client});
    }

    const plugin = this.plugin();
    this.ctx.acceptWebSocket(server, ['browser']);
    if (!plugin) {
      note('editor refused, no server', {demo, plugins: this.ctx.getWebSockets('plugin').length});
      server.close(4404, 'The server is not connected');
      return new Response(null, {status: 101, webSocket: client});
    }
    if (this.ctx.getWebSockets('browser').length > (demo ? MAX_DEMO_BROWSERS : MAX_BROWSERS)) {
      server.close(4429, 'Too many editors open');
      return new Response(null, {status: 101, webSocket: client});
    }
    const conn = ((await this.ctx.storage.get('next')) || 0) + 1;
    await this.ctx.storage.put('next', conn >>> 0);
    server.serializeAttachment({conn});
    const where = {ip: request.headers.get('CF-Connecting-IP') || undefined, country: (request.cf && request.cf.country) || undefined};
    send(plugin, frame(OPENED, conn, new TextEncoder().encode(JSON.stringify(where))));
    return new Response(null, {status: 101, webSocket: client});
  }

  async webSocketMessage(socket, message) {
    if (typeof message === 'string' || message.byteLength > MAX_MESSAGE) {
      shut(socket, 4400, 'Binary messages only');
      return;
    }
    if (this.ctx.getTags(socket).includes('plugin')) {
      const bytes = new Uint8Array(message);
      if (bytes.length < 5) return;
      const kind = bytes[0], conn = new DataView(message).getUint32(1);
      const browser = this.browser(conn);
      if (!browser) return;
      if (kind === DATA) send(browser, bytes.slice(5));
      else if (kind === CLOSED) shut(browser, bytes.length >= 7 ? new DataView(message).getUint16(5) : 4403, 'Closed by the server');
      return;
    }
    const plugin = this.plugin();
    const attached = socket.deserializeAttachment();
    if (!plugin || !attached) {
      shut(socket, 4404, 'The server is not connected');
      return;
    }
    send(plugin, frame(DATA, attached.conn, new Uint8Array(message)));
  }

  async webSocketClose(socket, code) {
    shut(socket, 1000, 'Closed');
    if (this.ctx.getTags(socket).includes('plugin')) {
      const left = this.plugin();
      const was = socket.deserializeAttachment() || {};
      note('server disconnected', {demo: !!was.demo, since: was.since, code, still: !!(left && left !== socket)});
      if (left && left !== socket) return;
      for (const browser of this.ctx.getWebSockets('browser')) shut(browser, 4404, 'The server disconnected');
      await this.ctx.storage.setAlarm(Date.now() + FORGET_AFTER);
      return;
    }
    const attached = socket.deserializeAttachment();
    const plugin = this.plugin();
    if (attached && plugin) send(plugin, frame(CLOSED, attached.conn));
  }

  async webSocketError(socket) {
    await this.webSocketClose(socket, 1011);
  }

  async alarm() {
    if (this.plugin()) return;
    await this.ctx.storage.deleteAll();
  }

  /**
   * The server's socket: the newest one still open. One that was replaced stays in the list until
   * its close is answered, and a server whose old connection died never answers it, so the first
   * in the list can be a socket nobody reads while the server waits on the new one.
   */
  plugin() {
    let newest = null, since = -1;
    for (const socket of this.ctx.getWebSockets('plugin')) {
      if (socket.readyState !== 1) continue;
      const at = (socket.deserializeAttachment() || {}).since || 0;
      if (at > since) { newest = socket; since = at; }
    }
    return newest;
  }

  browser(conn) {
    for (const socket of this.ctx.getWebSockets('browser')) {
      const attached = socket.deserializeAttachment();
      if (attached && attached.conn === conn) return socket;
    }
    return null;
  }
}

/**
 * A send or a close on a socket that may be closing as it is made: the other side of a tab that was
 * just shut, a server whose connection the network lost. Either throws then, and an event handler
 * that throws can take the whole session down with it, every socket it holds included, the server's
 * own as well, so what is said into a socket already going is let go of.
 */
/**
 * One line in the worker's log, read under Workers Logs in the Cloudflare dashboard or with
 * {@code wrangler tail}: when a server connects and leaves, with the close code, and when an editor
 * is turned away for want of one. It names no session and no address, only whether it is the demo.
 */
function note(what, fields) {
  console.log(JSON.stringify({what, ...fields}));
}

function send(socket, data) {
  try { socket.send(data); } catch (closed) {}
}

function shut(socket, code, reason) {
  try { socket.close(code, reason); } catch (closed) {}
}

function frame(kind, conn, payload) {
  const out = new Uint8Array(5 + (payload ? payload.length : 0));
  out[0] = kind;
  new DataView(out.buffer).setUint32(1, conn);
  if (payload) out.set(payload, 5);
  return out;
}

/**
 * Whether a plugin may be the public demo's server. With no DEMO_SECRET set, nobody may. The
 * secrets are compared by their hashes, which tells a guesser nothing about how close they came.
 */
async function demoSecret(offered, env) {
  if (!env.DEMO_SECRET || !offered) return false;
  return (await sha256(offered)) === (await sha256(env.DEMO_SECRET));
}

async function sha256(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}

