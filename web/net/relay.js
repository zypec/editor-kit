/**
 * The way to the server. The page is the relay's, one for every server; a link from the game
 * carries the session and the key in its fragment, which a browser never sends anywhere, and every
 * request the editor makes is sealed with that key (AES-GCM, a fresh IV each, the direction in the
 * associated data) and carried over the relay's socket to the plugin, which answers it the same
 * way. The relay sees which sockets are open and how many bytes pass, never what they say.
 *
 * <p>The other end is RelayLink (dev.zypec.editorkit) in the plugin. A link opens one tab: the first
 * tab to show the key claims it with a secret of its own, kept in this tab's sessionStorage so a
 * reload is still the same tab. The server's hello says which version of the API it speaks; a
 * server this page cannot talk to is said so before anything is asked of it.
 *
 * <p>A link of #demo is the public demo, the editor anybody can look around in with no server of
 * their own: a session and a key known to everybody (the page's demoKey, the plugin's demo key),
 * any number of tabs on one link, and a server in demo mode that saves nothing. A product with no
 * demoKey has no demo.
 *
 * <p>A plain script, not a module: it defines the global {@code relay}. Call relay.configure()
 * before relay.start().
 */
const relay = (() => {
  const SESSION = /^([A-Za-z0-9_-]{11}|demo)\.[A-Za-z0-9_-]{22}$/;
  const DEMO_SESSION = 'demo';
  const TOWARD = new TextEncoder().encode('B'), BACK = new TextEncoder().encode('P');
  const enc = new TextEncoder(), dec = new TextDecoder();

  const settings = {product: 'the plugin', command: 'the editor command', api: 1, demoKey: null, storage: 'editor-relay', refusals: {}, demoRefusals: {}};
  const hasDemo = () => !!settings.demoKey;
  const linked = hash => SESSION.test(hash) || (hasDemo() && hash === DEMO_SESSION);

  const b64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64 = text => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const bytes64 = bytes => {
    let text = '';
    for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return btoa(text);
  };
  const unbytes64 = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));

  let grant = null, key = null, keyId = null, socket = null, nonce = null, next = 0, tries = 0, opened = false;
  let firstTry = 0, unanswered = null, retry = null, hiddenSince = 0, stopped = false;

  /**
   * How long a tab that has never been answered keeps trying: as long as an unopened link lives on
   * the server. The plugin dials the relay again a minute apart at most after losing it, and a page
   * that gave up sooner was left on the door while the server was on its way.
   */
  const PATIENCE_MS = 120000;

  /**
   * The demo's server is either there or it is not, so a visitor is told so soon rather than kept
   * on the door as long as an admin's own link would be: at once where the relay says no server is
   * connected, and after this long where the relay itself cannot be reached. The page goes on
   * trying, slowly, and opens the demo by itself once its server is back.
   */
  const DEMO_PATIENCE_MS = 6000;
  const DEMO_RETRY_MS = 10000;
  const NO_SERVER = 4404;

  /**
   * How long an open socket may go without the server's hello. A relay can hold on to a server's
   * socket the server has lost, and carry the hello's question into it with no word back.
   */
  const HELLO_MS = 10000;
  const pending = new Map();
  const waiting = [];
  const listeners = {hello: [], lost: [], back: [], refused: [], closed: []};
  const tell = (kind, value) => listeners[kind].forEach(listener => listener(value));

  /**
   * The link in the address bar, or the one this tab claimed before a reload. The fragment is
   * taken out of the address at once, so a copied address cannot hand the link on.
   */
  function readGrant() {
    try { grant = JSON.parse(sessionStorage.getItem(settings.storage) || 'null'); } catch (blocked) { grant = null; }
    const hash = location.hash.slice(1);
    if (linked(hash)) {
      const demo = hash === DEMO_SESSION;
      const [sid, secret] = demo ? [DEMO_SESSION, settings.demoKey] : hash.split('.');
      grant = {sid, key: secret, tab: b64(crypto.getRandomValues(new Uint8Array(24))), demo};
      try { sessionStorage.setItem(settings.storage, JSON.stringify(grant)); } catch (blocked) {}
    }
    if (location.hash) history.replaceState(null, '', location.pathname);
    addEventListener('hashchange', () => { if (linked(location.hash.slice(1))) location.reload(); });
    return grant;
  }

  async function seal(message) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const body = new Uint8Array(await crypto.subtle.encrypt({name: 'AES-GCM', iv, additionalData: TOWARD}, key,
      enc.encode(JSON.stringify(message))));
    const out = new Uint8Array(8 + 12 + body.length);
    out.set(keyId, 0);
    out.set(iv, 8);
    out.set(body, 20);
    return out;
  }

  async function unseal(data) {
    const all = new Uint8Array(data);
    const plain = await crypto.subtle.decrypt({name: 'AES-GCM', iv: all.slice(8, 20), additionalData: BACK}, key, all.slice(20));
    return JSON.parse(dec.decode(plain));
  }

  /**
   * Why a socket was closed for good, by the code the plugin or the relay closed it with.
   */
  function refusals() {
    const command = settings.command;
    if (grant && grant.demo) return Object.assign({
      4401: 'The demo was closed. Reload the page to open it again.',
      4403: 'The demo was restarted. Reload the page to open it again.',
      4429: 'The demo is full right now. Try again in a few minutes.',
    }, settings.demoRefusals);
    return Object.assign({
      4403: `This link was already used, or it has expired. Ask whoever sent it for a new one, or run ${command} in the game.`,
      4401: `This editor session was closed on the server. Run ${command} in the game for a new link.`,
      4408: `This editor session closed after going unused for a while. Run ${command} in the game for a new link.`,
      4429: 'Too many editors are open on this server. Close one and reload.',
    }, settings.refusals);
  }

  /**
   * A socket that could not even be made (a browser that refuses one while the page is in the
   * background) is tried again like one that closed, rather than leaving the page where it is.
   */
  function connect() {
    if (!firstTry) firstTry = Date.now();
    try {
      dial();
    } catch (refused) {
      socket = null;
      again();
    }
  }

  function dial() {
    const own = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/session/' + grant.sid + '/browser');
    socket = own;
    socket.binaryType = 'arraybuffer';
    socket.onopen = async () => {
      clearTimeout(unanswered);
      unanswered = setTimeout(() => { if (socket === own && !nonce) own.close(); }, HELLO_MS);
      try { own.send(await seal({t: 'hi', tab: grant.tab, v: 1})); } catch (closed) { own.close(); }
    };
    socket.onmessage = async event => {
      let message;
      try { message = await unseal(event.data); } catch (forged) { socket.close(); return; }
      if (message.t === 'hello') return hello(message);
      const request = pending.get(message.id);
      if (!request) return;
      if (message.t === 'head') request.head(message);
      else if (message.t === 'data') request.data(unbytes64(message.b64));
      else if (message.t === 'end') { pending.delete(message.id); request.end(); }
      else if (message.t === 'error') { pending.delete(message.id); request.fail(new TypeError(message.message || 'Failed to fetch')); }
    };
    socket.onclose = event => {
      clearTimeout(unanswered);
      if (socket !== own) return;
      nonce = null;
      for (const request of pending.values()) request.fail(new TypeError('Failed to fetch'));
      pending.clear();
      const final = refusals()[event.code];
      if (final) return refuse(final);
      again(event.code);
    };
  }

  function again(code) {
    if (stopped) return;
    tries++;
    if (!firstTry) firstTry = Date.now();
    clearTimeout(retry);
    if (grant.demo) {
      const away = code === NO_SERVER || Date.now() - firstTry > DEMO_PATIENCE_MS;
      tell('lost', away);
      retry = setTimeout(connect, away ? DEMO_RETRY_MS : Math.min(4000, 400 * tries));
      return;
    }
    const spent = opened ? tries > 20 : Date.now() - firstTry > PATIENCE_MS;
    if (spent) return refuse(`Your server is not reachable. The editor may have closed there; run ${settings.command} again.`);
    tell('lost', false);
    retry = setTimeout(connect, Math.min(opened ? 8000 : 4000, 400 * tries));
  }

  /**
   * A phone takes the socket away from a page it puts in the background, and does not always say so:
   * the page came back to a socket that looked open and answered nothing, or to one that had closed
   * minutes ago and was waiting out a retry. Coming back to the page, or back online, dials at once
   * where the socket is gone and replaces it where the page was away long enough to have lost it.
   * The plugin's API answers {@code GET /api/alive} for this.
   */
  function wake() {
    if (!grant || !key || stopped || document.visibilityState === 'hidden') return;
    const away = hiddenSince ? Date.now() - hiddenSince : 0;
    hiddenSince = 0;
    if (socket && socket.readyState === WebSocket.CONNECTING) return;
    if (socket && socket.readyState === WebSocket.OPEN) {
      if (away < 15000 || !nonce) return;
      const own = socket, probe = new AbortController();
      const late = setTimeout(() => { probe.abort(); if (socket === own) own.close(); }, 5000);
      carry('GET', '/api/alive', {}, null, probe.signal).then(() => clearTimeout(late), () => {});
      return;
    }
    clearTimeout(retry);
    tries = 0;
    firstTry = 0;
    connect();
  }

  addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') hiddenSince = Date.now();
    else wake();
  });
  addEventListener('pageshow', event => { if (event.persisted) wake(); });
  addEventListener('online', wake);

  function hello(message) {
    const api = Number(message.api || 0);
    if (api !== settings.api) {
      socket.onclose = null;
      socket.close();
      return refuse(api < settings.api
        ? `This server runs an older ${settings.product} than this editor works with. Update the plugin, then run ${settings.command} again.`
        : `This server runs a newer ${settings.product} than this editor knows. Reload the page; if this stays, the editor is being updated.`);
    }
    clearTimeout(unanswered);
    nonce = message.nonce;
    tries = 0;
    firstTry = 0;
    const first = !opened;
    opened = true;
    waiting.splice(0).forEach(go => go());
    if (!first) return tell('back');
    const said = {};
    for (const [name, value] of Object.entries(message)) if (!['t', 'nonce', 'v', 'api'].includes(name)) said[name] = value;
    said.who = message.who || '';
    tell('hello', said);
  }

  function refuse(text) {
    try { sessionStorage.removeItem(settings.storage); } catch (blocked) {}
    tell('refused', text);
  }

  /**
   * A request carried to the server, answered as a Response whose body streams as it arrives. It
   * waits for whichever socket says hello first: one that closes before it does is replaced, and a
   * request held on the first must not wait for that one forever.
   */
  async function carry(method, path, headers, body, signal) {
    while (!nonce) await new Promise(go => waiting.push(go));
    const id = ++next;
    return new Promise((resolve, reject) => {
      let stream, started = false;
      const fail = error => { started ? stream.error(error) : reject(error); };
      pending.set(id, {
        head(h) {
          started = true;
          const empty = [101, 204, 205, 304].includes(h.status) || method === 'HEAD';
          const streamed = empty ? null : new ReadableStream({start(controller) { stream = controller; }});
          if (empty) stream = {enqueue() {}, close() {}, error() {}};
          resolve(new Response(streamed, {status: h.status, headers: h.headers || {}}));
        },
        data(chunk) { if (stream) stream.enqueue(chunk); },
        end() { if (stream) stream.close(); },
        fail,
      });
      if (signal) {
        if (signal.aborted) { pending.delete(id); reject(new DOMException('Aborted', 'AbortError')); return; }
        signal.addEventListener('abort', async () => {
          if (!pending.has(id)) return;
          pending.delete(id);
          fail(new DOMException('Aborted', 'AbortError'));
          if (socket.readyState === 1 && nonce) socket.send(await seal({t: 'abort', nonce, id}));
        });
      }
      seal({t: 'req', nonce, id, method, path, headers, body: body ? bytes64(body) : null})
        .then(sealed => socket.send(sealed))
        .catch(error => { pending.delete(id); reject(error); });
    });
  }

  return {
    /**
     * Names what the page's messages say and what it expects of the server:
     *
     *   product       the plugin's name, in "This server runs an older …"
     *   command       the command that gives a link, in "run … in the game"
     *   api           the version of the plugin's API this page speaks (the plugin's Builder#api)
     *   demoKey       the public demo's key, base64url, or none for no demo
     *   storage       the sessionStorage key the tab's claim is kept under
     *   refusals      texts that replace the default ones, by close code
     *   demoRefusals  the same, for the demo
     */
    configure(options) {
      Object.assign(settings, options || {});
      return this;
    },

    /**
     * Whether the address carries a link this tunnel opens, without opening it.
     */
    linked() {
      return linked(location.hash.slice(1));
    },

    /**
     * Reads the link and connects. False where there is no link to connect with.
     */
    start() {
      if (!readGrant()) return false;
      const raw = unb64(grant.key);
      Promise.all([crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']), crypto.subtle.digest('SHA-256', raw)])
        .then(([imported, digest]) => {
          key = imported;
          keyId = new Uint8Array(digest).slice(0, 8);
          connect();
        })
        .catch(error => refuse('The editor could not open the link: ' + error.message));
      return true;
    },

    /**
     * Listens for the server saying hello (once, with what the plugin's hello carries and the name
     * of whoever asked for the link as {@code who}), the way being lost and found again, a refusal
     * that ends the session, and the tab letting go of it.
     */
    on(kind, listener) {
      listeners[kind].push(listener);
    },

    /**
     * Lets go of the server until {@link reopen}: the socket is closed and nothing dials again. The
     * link stays this tab's, so the same tab can connect again while the server keeps it.
     */
    close() {
      stopped = true;
      clearTimeout(retry);
      clearTimeout(unanswered);
      const own = socket;
      socket = null;
      nonce = null;
      if (own) {
        own.onclose = null;
        try { own.close(1000); } catch (closed) {}
      }
      for (const request of pending.values()) request.fail(new TypeError('Failed to fetch'));
      pending.clear();
      tell('closed');
    },

    reopen() {
      if (!stopped) return;
      stopped = false;
      tries = 0;
      firstTry = 0;
      connect();
    },

    /**
     * Whether this tab is on the public demo rather than somebody's own server.
     */
    demo() {
      return !!(grant && grant.demo);
    },

    /**
     * The same as the browser's fetch, for a path of the editor's API, through the tunnel.
     */
    async fetch(path, init = {}) {
      const method = String(init.method || 'GET').toUpperCase();
      const headers = {};
      new Headers(init.headers || {}).forEach((value, name) => { headers[name] = value; });
      let body = init.body === undefined || init.body === null ? null : init.body;
      if (typeof body === 'string') body = enc.encode(body);
      else if (body instanceof Blob) body = new Uint8Array(await body.arrayBuffer());
      else if (body instanceof ArrayBuffer) body = new Uint8Array(body);
      else if (body !== null && !ArrayBuffer.isView(body)) throw new TypeError('The editor relay carries text and bytes only');
      else if (body !== null) body = new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
      return carry(method, path, headers, body, init.signal);
    },
  };
})();
