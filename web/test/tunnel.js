// The tunnel (web/net/relay.js), run in a context of its own against a fake WebSocket and a clock
// the suite moves by hand: how long a tab that was never answered keeps trying, a socket the server
// never says hello on, a socket the browser refuses to make, the hello itself (sealed the way
// RelayLink seals it), a server of another API version, the demo, and a refusal.
//
//   node web/test/tunnel.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const {webcrypto} = require('crypto');

let failures = 0;
const ok = (what, condition) => { if (!condition) failures++; console.log((condition ? '  ok   ' : '  FAIL ') + what); };
const settle = () => new Promise(r => setTimeout(r, 15));

const SID = 'AbCdEfGhIjK';
const KEY = Buffer.from(webcrypto.getRandomValues(new Uint8Array(16)));
const b64url = bytes => Buffer.from(bytes).toString('base64url');

function tunnel({refuseSockets = 0, hash = '#' + SID + '.' + b64url(KEY), options = {product: 'Test', command: '/test editor', api: 1}} = {}) {
  let now = 1_000_000;
  let timers = [];
  let timerId = 0;
  const sockets = [];
  const heard = [];
  let refusing = refuseSockets;

  class FakeSocket {
    constructor(url) {
      if (refusing > 0) { refusing--; throw new Error('SecurityError'); }
      this.url = url;
      this.readyState = 0;
      this.sent = [];
      sockets.push(this);
    }
    send(data) { this.sent.push(data); }
    close(code) {
      if (this.readyState === 3) return;
      this.readyState = 3;
      if (this.onclose) this.onclose({code: code || 1005});
    }
    open() { this.readyState = 1; if (this.onopen) this.onopen(); }
    message(data) { if (this.onmessage) this.onmessage({data}); }
  }

  const storage = new Map();
  const context = {
    location: {hash, protocol: 'https:', host: 'relay.example', pathname: '/', reload() {}},
    history: {replaceState() { context.location.hash = ''; }},
    sessionStorage: {getItem: k => storage.get(k) || null, setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k)},
    addEventListener() {},
    crypto: webcrypto,
    TextEncoder, TextDecoder, Uint8Array, DataView, Headers, Response, ReadableStream, Blob, DOMException,
    btoa: s => Buffer.from(s, 'binary').toString('base64'),
    atob: s => Buffer.from(s, 'base64').toString('binary'),
    WebSocket: FakeSocket,
    setTimeout: (fn, ms) => { const id = ++timerId; timers.push({id, at: now + (ms || 0), fn}); return id; },
    clearTimeout: id => { timers = timers.filter(t => t.id !== id); },
    Date: {now: () => now},
    JSON, Math, Promise, Map, Object, String, Number, Array, Error, TypeError, console,
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'net', 'relay.js'), 'utf8') + '\nglobalThis.relay = relay;', context);
  context.relay.configure(options);
  for (const kind of ['hello', 'lost', 'back', 'refused']) context.relay.on(kind, value => heard.push([kind, value]));

  async function advance(ms) {
    const until = now + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const due = timers[0];
      if (!due || due.at > until) break;
      timers.shift();
      now = due.at;
      due.fn();
      await settle();
    }
    now = until;
    await settle();
  }

  return {context, sockets, heard, advance, last: () => sockets[sockets.length - 1], count: kind => heard.filter(([k]) => k === kind).length};
}

/** A hello as the plugin seals it: eight bytes of key id, a fresh IV, then the body with "P" as its associated data. */
async function sealedHello(extra, raw = KEY) {
  const key = await webcrypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const body = new Uint8Array(await webcrypto.subtle.encrypt({name: 'AES-GCM', iv, additionalData: new TextEncoder().encode('P')}, key,
    new TextEncoder().encode(JSON.stringify(Object.assign({t: 'hello', nonce: 'n0nce', v: 1, api: 1}, extra)))));
  const out = new Uint8Array(20 + body.length);
  out.set(iv, 8);
  out.set(body, 20);
  return out.buffer;
}

(async () => {
  console.log('a tab the server never answers');
  {
    const t = tunnel();
    ok('starts with a link in the address', t.context.relay.start() === true);
    await settle();
    ok('dials the relay for its session', t.sockets.length === 1 && t.last().url === `wss://relay.example/session/${SID}/browser`);
    for (let i = 0; i < 14; i++) { t.last().close(4404); await t.advance(4000); }
    ok('keeps trying past the twelve tries it used to give up after', t.sockets.length === 15 && t.count('refused') === 0);
    ok('and says it is waiting each time', t.count('lost') === 14);
    for (let i = 0; i < 40 && !t.count('refused'); i++) { t.last().close(4404); await t.advance(4000); }
    ok('gives up only once two minutes have passed', t.count('refused') === 1 && /not reachable/.test(t.heard.find(([k]) => k === 'refused')[1]));
  }

  console.log('a socket that opens and is never said hello on');
  {
    const t = tunnel();
    t.context.relay.start();
    await settle();
    t.last().open();
    await settle();
    ok('says hi as soon as it opens', t.last().sent.length === 1);
    await t.advance(9000);
    ok('waits for the hello a while', t.sockets.length === 1 && t.last().readyState === 1);
    await t.advance(1500);
    ok('then closes it', t.sockets[0].readyState === 3);
    await t.advance(1000);
    ok('and dials again', t.sockets.length === 2);
  }

  console.log('a browser that refuses to make a socket');
  {
    const t = tunnel({refuseSockets: 2});
    t.context.relay.start();
    await settle();
    ok('does not stop at the refusal', t.count('lost') === 1);
    await t.advance(3000);
    ok('and has a socket once the browser makes one', t.sockets.length === 1);
  }

  console.log('a server that answers');
  {
    const t = tunnel();
    t.context.relay.start();
    await settle();
    t.last().close(4404);
    await t.advance(1000);
    t.last().open();
    await settle();
    t.last().message(await sealedHello({who: 'Bot'}));
    await settle();
    ok('the hello opens the editor, with whose link it is', t.count('hello') === 1 && t.heard.find(([k]) => k === 'hello')[1].who === 'Bot');
    await t.advance(20000);
    ok('a socket that was said hello on is not closed for want of one', t.last().readyState === 1 && t.sockets.length === 2);
    t.last().close(1006);
    await t.advance(1000);
    t.last().open();
    await settle();
    t.last().message(await sealedHello());
    await settle();
    ok('a drop after it is a reconnect, not a second opening', t.count('hello') === 1 && t.count('back') === 1);
  }

  console.log('a server that refuses the tab');
  {
    const t = tunnel();
    t.context.relay.start();
    await settle();
    t.last().open();
    t.last().close(4401);
    await t.advance(10000);
    ok('says it was closed and stops', t.count('refused') === 1 && t.sockets.length === 1
      && /closed on the server\. Run \/test editor/.test(t.heard.find(([k]) => k === 'refused')[1]));
  }

  console.log('a refusal the product words itself');
  {
    const t = tunnel({options: {product: 'Test', command: '/test editor', api: 1, refusals: {4401: 'An admin closed it.'}}});
    t.context.relay.start();
    await settle();
    t.last().open();
    t.last().close(4401);
    await settle();
    ok('says the product\'s own words', t.heard.find(([k]) => k === 'refused')[1] === 'An admin closed it.');
  }

  console.log('a server of another version');
  {
    const t = tunnel({options: {product: 'Test', command: '/test editor', api: 2}});
    t.context.relay.start();
    await settle();
    t.last().open();
    await settle();
    t.last().message(await sealedHello({api: 1}));
    await settle();
    ok('is told to update, by the product\'s name', t.count('hello') === 0
      && /older Test than this editor works with/.test(t.heard.find(([k]) => k === 'refused')[1]));
  }

  console.log('what the hello carries');
  {
    const t = tunnel();
    t.context.relay.start();
    await settle();
    t.last().open();
    await settle();
    t.last().message(await sealedHello({skin: 'data:x', who: 'Bot'}));
    await settle();
    const said = t.heard.find(([k]) => k === 'hello')[1];
    ok('is handed on without the protocol\'s own fields', said.skin === 'data:x' && said.who === 'Bot' && said.nonce === undefined && said.api === undefined);
  }

  console.log('the demo');
  {
    const demoKey = Buffer.from(webcrypto.getRandomValues(new Uint8Array(16)));
    const none = tunnel({hash: '#demo'});
    ok('is no link for a product without one', none.context.relay.start() === false);
    const t = tunnel({hash: '#demo', options: {product: 'Test', command: '/test editor', api: 1, demoKey: b64url(demoKey)}});
    ok('opens with the demo key for one that has it', t.context.relay.start() === true && t.context.relay.demo());
    await settle();
    ok('on the demo session', t.last().url === 'wss://relay.example/session/demo/browser');
    t.last().open();
    await settle();
    t.last().message(await sealedHello({}, demoKey));
    await settle();
    ok('and is said hello on with that key', t.count('hello') === 1);
    t.last().close(4404);
    await settle();
    ok('says at once when the demo server is gone', t.heard.filter(([k]) => k === 'lost').pop()[1] === true);
  }

  console.log(failures ? failures + ' failed' : 'all passed');
  process.exit(failures ? 1 : 0);
})();
