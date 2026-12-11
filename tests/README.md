# Tests

Playwright suites and analytical audits for the game. Nothing here ships to the
player; GitHub Pages serves these files but nothing runs them.

```
npm i -g playwright http-server        # once
npx playwright install chromium        # once
npx http-server -p 8099 -s &           # serve the repo
NODE_PATH=$(npm root -g) node tests/run.js         # every suite
NODE_PATH=$(npm root -g) node tests/test_dlgspace.js
```

The browser suites need the Zentralsystem. `tests/helpers.js` starts a local
one on `http://127.0.0.1:8787` by itself (`tests/tools/zentral-local.js`: the
real server code with SYNTHETIC coordinates, a throwaway signing key and a
freshly generated pool). The game uses it automatically when it is opened from
`localhost`/`127.0.0.1`. The production coordinates are never needed here.
`test_zentral.js` covers the server contract, forged saves and keys, offline
play, and saves from before Release 1.2.

`analyse_*.js` need no browser: they lift the real generators out of the
shipped source and run them tens of thousands of times.

`test_access.js` checks that a fresh player needs nothing from Part I. Its
veteran-party section (the optional Archivabgleich on the title screen) needs
the KA-I code: put it in `tests/.local.json` as `{"KA1_CODE":"…"}`
(git-ignored) or pass `KA1_CODE=… node …`; without it that section is skipped.
The code is never committed and never appears in a shipped file.
