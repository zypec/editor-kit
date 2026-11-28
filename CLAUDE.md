# editor-kit — working agreement

The web editor's shared parts, used by Particles+ (closed source) and Izomap (MIT). What it is and
how a product uses it is in `README.md`; keep that file true in the same commit as the code.

- Reply to the maintainer in **Turkish**; everything in the repository is **English**, spelled the
  American way. Text a player reads (the page's messages in `relay.js`) uses no em dash and no middle
  dot as a separator.
- Nothing here knows a product: a name, a command, a header or a path of one product comes in
  through `RelayLink.Builder`, `relay.configure()` or the `kit` hooks in `web/ui/base.js`.
- Particles+'s editor runs on `web/ui`: a change there is checked with its jsdom suites
  (`.claude/editor-harness` in that repository, `npm test`) before it is published.
- The Java part targets **Java 16** and uses only what Gson 2.8.0 has, because Particles+ runs on
  Minecraft 1.16. No Bukkit.
- The protocol between `web/net/relay.js` and `RelayLink` is one thing: change both together, and a
  change an older page or plugin cannot follow raises the major version.
- Before a commit: `./gradlew build` and `node web/test/tunnel.js` pass.
- Publishing: raise `version` in `build.gradle.kts`, `./gradlew publishToSite`, then commit and push
  `../zypec.github.io`. A version once pushed there is never overwritten.
- Commit messages: an imperative subject saying what changed, a body wrapped at 80 columns saying what
  and why. Commit and push to `origin/main` as work completes.
