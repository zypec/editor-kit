# editor-kit

The web editor shared by zypec's Minecraft plugins ([Particles+](https://zypec.github.io/ParticlesPlus/),
[Izomap](https://zypec.github.io/izomap/)): a page in any browser that reaches a game server with no
port opened on it.

```
browser ── the product's editor page, from its relay ── sealed tunnel ── relay ── RelayLink ── the plugin's local API
```

The plugin dials out to a relay (a Cloudflare Worker), the page is served by that relay and meets the
plugin there. Every message is sealed end to end (AES-GCM) with a key that only the link holds, in its
fragment, which a browser never sends anywhere: the relay carries bytes it cannot read.

| Folder | What is in it |
|---|---|
| `src/main/java` | `dev.zypec.editorkit.RelayLink`, the plugin's end: dials the relay, hands out links, opens what tabs send and asks the plugin's own HTTP server on `127.0.0.1` with a token |
| `web/net/relay.js` | The page's end: reads the link, opens the socket, `relay.fetch(path, init)` is `fetch` for the plugin's API |
| `web/ui` | The interface pieces both editors are built of: windows (`dialog`), questions (`ask`, `askSure`), dropdowns (`select`, `choiceHtml`), switches, sliders that fill to the knob, buttons held to act, boxes under a control (`floatBox`), tooltips for every title, a color picker, lists reordered by dragging (`sortable`), toasts, glyphs (`ico`, `iconButton`), the theme switch, and `ui.css`, their look |
| `relay/worker.js` | The relay itself, deployed once per product |
| `web/test` | The tunnel's suite, `node web/test/tunnel.js` |

## Using it from a plugin

The Java part is published at `https://zypec.github.io/maven` as `dev.zypec:editor-kit`. It needs Java
16 and Gson (every server has it) and nothing of Bukkit. Shade it and relocate `dev.zypec.editorkit`
into the plugin's own package, so two plugins carrying different versions never meet.

```kotlin
repositories { maven("https://zypec.github.io/maven") }
dependencies { implementation("dev.zypec:editor-kit:1.0.0") }
```

The plugin runs its API on an HTTP server of its own, on loopback, and opens a link to the relay:

```java
var link = RelayLink.to("https://example-relay.workers.dev")
        .local("http://127.0.0.1:" + port, token)   // every request carries Authorization: Bearer <token>
        .product("Example")                          // names the link's threads
        .api(1)                                      // the version the page's relay.configure({api}) expects
        .say(failure -> log(failure == null ? "relay reached" : "relay lost: " + failure))
        .open();

String url = link.link(player.getName(), player.getUniqueId(), 0, Map::of);
```

A request from the page arrives at the local server with the bearer token and with who asked for the
link: `X-Editor-Who` (the name, URL-encoded) and `X-Editor-Who-Id`. The local server must refuse
anything without the token, and answer `GET /api/alive`, which a page coming back from the background
asks to tell a live socket from a dead one. A link opens one tab; `revoke`, `revokeAll(ownerId)`,
`idle(minutes)` and `links()` manage them. `carry`, `returns` and `streaming` let headers of the
product's own and endless answers through.

## Using it from a page

The page is a static site the product's build writes, with the kit's `web/net/relay.js` copied into it
as `kit/net/relay.js`. It is a plain script that defines `relay`:

```html
<script src="kit/net/relay.js"></script>
<script>
  relay.configure({product: 'Example', command: '/example editor', api: 1});
  relay.on('hello', said => enter(said.who));
  relay.on('lost', () => show('Reconnecting…'));
  relay.on('refused', text => show(text));
  if (!relay.start()) show('Open the editor with /example editor in the game.');
  const api = (path, init) => relay.fetch(path, init);
</script>
```

`relay.linked()` tells whether the address carries a link before anything is opened, for a page that
also has another way to its server.

## The interface

`web/ui` is plain scripts too, read in this order: `base.js` (`$`, `esc`, `plain`, and `kit`, the
hooks), `icons.js`, `controls.js`, `popups.js`, `colorpicker.js`, `ask.js`, `dialog.js`,
`toasts.js`, `sortable.js`, `theme.js`. A window's, a question's and the toasts' markup is put into
the page by the kit unless the page has its own with the same ids. What a product changes is in
`kit`:

```js
kit.themeKey = 'example-theme';          // where the chosen theme is kept (zypec-theme)
kit.onTheme = () => repaintCanvas();     // the theme changed
kit.dialogLayer = () => 24;              // a window's z-index
kit.onDialogClose = () => {};
kit.drawn = drawn => drawn;              // a dropdown row's drawn label, as HTML
kit.notes = {final: '...', gone: '...'}; // said under ask({final: true | 'gone'})
```

`ui.css` draws them from a handful of variables (`--bg`, `--raise`, `--sunk`, `--line`, `--ink`,
`--dim`, `--faint`, `--accent`, `--accent-soft`, `--on-accent`, `--ok`, `--warn`, `--bad`), light
and dark; a product sets its accent after it. Particles+ keeps its own stylesheets for these
pieces, which `ui.css` was taken from.

## The relay

Each product deploys the worker under a name of its own, with its editor as the worker's static
assets, so every editor runs on an origin of its own. The product's `wrangler.toml` points `main` at a
copy of `relay/worker.js` its build writes beside the page:

```toml
name = "example-relay"
main = "../build/relay/worker.js"
compatibility_date = "2025-09-01"
workers_dev = true
preview_urls = false

[build]
command = "cd .. && ./gradlew -q editorSite"   # writes build/editor-site and build/relay

[observability]
enabled = true

[assets]
directory = "../build/editor-site"

[[durable_objects.bindings]]
name = "SESSIONS"
class_name = "Session"

[[migrations]]
tag = "v1"
new_sqlite_classes = ["Session"]

[[ratelimits]]
name = "PLUGIN_LIMIT"
namespace_id = "1003"
simple = { limit = 20, period = 60 }

[[ratelimits]]
name = "BROWSER_LIMIT"
namespace_id = "1004"
simple = { limit = 30, period = 60 }
```

```bash
npx wrangler login
npx wrangler deploy
npx wrangler dev --port 8788 --ip 127.0.0.1   # a relay on this machine, for a test server
```

Durable Objects on the SQLite backend are on Cloudflare's free plan.

### What it checks

- A plugin socket must carry a claim (64 hex). The first claim on a session owns it; another is
  refused, so a session id seen somewhere cannot be taken over.
- A browser socket must come from the editor on the relay's own origin (`Origin`), at most eight per
  session.
- Messages are binary and at most a megabyte; the plugin sends answers in pieces of 256 KiB.
- Rate limits per address: twenty plugin sockets and thirty browser sockets a minute.
- A session whose server is gone is forgotten six hours later.
- The session `demo` is a public demo, for a product that has one: a plugin socket on it must carry
  `demo=` with the secret set by `npx wrangler secret put DEMO_SECRET`. With none set, nobody can be
  its server.

The plugin checks the rest itself: a link opens one tab (the first tab to show the key claims it with
a secret of its own), a link nobody opened is dead after two minutes, and every request carries the
number the server gave that connection, so a message replayed on another connection is refused.

### Its log

The worker writes a line when a server connects or leaves (with the close code) and when an editor is
turned away because no server is connected. The lines name no session and no address. They are under
**Workers & Pages → the worker → Logs** in the Cloudflare dashboard, or live with `npx wrangler tail`.

## Building

```bash
./gradlew build           # the Java part, with its tests
./gradlew publishToSite   # writes it into ../zypec.github.io/maven; pushing that repository publishes it
node web/test/tunnel.js   # the tunnel's suite
```

The jar carries `relay.js` and the worker beside the class, under `editorkit/web/` and
`editorkit/relay/worker.js`, so a product takes all three from one version: its build copies the
tunnel into its site under `kit/` and the worker beside it, and its shaded plugin jar leaves them out
(or keeps the tunnel, to serve the page itself without a relay). A product's build replaces the
published jar with a sibling checkout (`../editor-kit`) or `-PeditorKit=<folder>` through Gradle's
`includeBuild`, to try a change before it is published. A change that breaks the protocol between
`relay.js` and `RelayLink` raises the kit's major version, and the products move together.

## License

MIT
