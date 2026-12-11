# DIE KALIBRIERUNGSANLAGE II: Die Reaktivierung

A browser puzzle adventure that ends in a set of coordinates. Static HTML, CSS
and JavaScript — no build step, no framework. It runs from any static host,
GitHub Pages included, and keeps the save in the player's own browser. One
small serverless endpoint, the **Zentralsystem** (`zentralsystem/`), holds the
target coordinates: the game talks to it only to fetch the Chapter 8
reconstruction, hand in the finished board, and read the coordinates back.

A sequel that stands on its own: the player is the test subject who shut the
first Anlage down, and the facility lets them back in on that signature alone.
Part I is optional background — its eight digits only earn a party on the
title screen (`js/archiv.js`).

---

## Structure

```
/
├── index.html            Title terminal — boot, sector map, overlays
├── access.html           The entrance: the player signs in as the test signature
├── css/
│   ├── global.css        Design system, shared by every page
│   ├── chapter.css       Shared chapter chrome (scaffold chapters)
│   ├── title.css         Title terminal
│   └── access.css        Entrance page
├── js/
│   ├── engine.js         GameEngine — load on every page
│   ├── title.js          Title terminal
│   ├── access.js         Entrance page (no code — Part II needs nothing from Part I)
│   ├── archiv.js         Title-screen Archivabgleich: optional Part-I veteran Easter egg
│   └── mobile-warning.js Two-step "better on a bigger screen" notice
├── assets/
│   ├── logo.png
│   ├── portraits/        Optional per-line speaker portraits
│   └── music/            One track per chapter (see MUSIC.md)
├── chapter0/ … chapter9/ chapterN.html · chapterN.js · chapterN.css
└── zentralsystem/        The Zentralsystem (Cloudflare Worker) — see its README.md
```

Every room is drawn in code as inline SVG through `GameEngine.props` — there
are no scene images to ship or lose. Missing audio is not an error: the engine
plays what exists and stays quiet about the rest.

---

## The chapters

| | Sector | Guest | What it asks of you |
|---|---|---|---|
| 00 | Rückkehr | — | Getting back inside |
| 01 | Wartung | R-3MI · V-TGM | Meeting whoever is still here |
| 02 | Garten | F-RØ5CHI | One place, changing as you work |
| 03 | Beobachtung | L-UX | Looking properly, not quickly |
| 04 | Rätsel | B-RADF1SH | Breaking something large into parts |
| 05 | Langstrecke | T-FLON14 | Keeping a route straight, station by station |
| 06 | Versuchskammer | ASP-1024 | Understanding a box without opening it |
| 07 | Vexier | FAX-N | Believing the hardware, not the screen |
| 08 | Archiv | AGN-H3R | Rebuilding a record from its fragments |
| 09 | — | — | Hidden. Not part of the regular route. |

Chapters 00–08 are the game: nine sectors, and the reactivation runs
12 → 24 → 37 → 51 → 68 → 82 → 96 → 100 %. Chapter 9 is bonus content and does
not count towards that.

`DIFFICULTY.md` describes what each chapter actually does, without giving
answers away.

---

## Progression

`GameEngine.progress` owns the running order. A chapter asks
`progress.require('chN')` as the first thing it does; if the player has not got
there yet they get an in-universe refusal and a route to the sector they are
actually up to, rather than a redirect chain or a blank page.

- Nothing needs Part I. `access.html` is a moment, not a lock: the player
  signs in as the external test signature and restarts the Anlage. Returning
  Part-I players can present their old code on the title screen
  (`js/archiv.js`) for a party and one secret achievement — zero gameplay
  effect, not part of the 100 %.
- Each chapter needs the one before it — and a finished chapter can always be
  entered again.
- Chapter 9 needs Chapter 8 finished **and** all five Signalnischen.

Walking back into a finished sector opens **Nachsuche**: the room in its final
state, the puzzle already solved, the optional things still there, and a way
out that does not run through a door you already opened. Nothing points at what
you missed — you still have to look. All nine sectors have one, and none of
them replays an ending or hands out a completion twice: the object that
finished the chapter answers with a line instead, and a door that promised
the next sector simply leads there, because it is already open. What is
still worth finding — an unheard Signalnische, an archive row nobody
inspected — is still exactly where it was.

First contact in Sector 01 happens exactly once: the empty hall, the KLONK and
the eleven-minute repair belong to that first walk-in and stay there.

Sectors 02, 03 and 04 also survive a reload mid-chapter. What the player has
actually earned — the thaw state, the exposure level, the finished subsystems
and their reference values — is written into `chapterState` and picked back
up on the next load. Live puzzle instances are always generated fresh, so
nothing that was meant to be observed is remembered on the player's behalf.

---

## Signalnischen

Five optional fragments, one each in chapters 3–7. Alone each is a scrap of a
degraded signal; together they are a single warning, and Chapter 9 is
where they become one. They are never required for the coordinates.

---

## Coordinates

**There is exactly one set.** The Zieldaten are reconstructed at the end of
Chapter 8, regardless of how many fragments were found.

Chapter 9 does not hand out a second target. The remainder of the signal
names the *same* place — which is the whole point of it: it is the only part of
the target that does not come from R-3MI and V-TGM, so it is what tells the
player the two of them did not invent it. Mechanically it is the same string
with a different label (`ZIELDATEN · EXTERN BESTÄTIGT`); narratively it is
corroboration, and for the player it is a completionist flourish rather than a
second prize.

The set is not in the game's files at all. It exists only as a secret of the
Zentralsystem, which deals the Chapter 8 reconstruction from a private pool and
returns the coordinates, with a signed key, for a correctly laid board it
issued itself. The save keeps the key, never the coordinates. Without a
connection nothing is granted; a solved board waits and is handed in later.
**`COORDS.md` and `zentralsystem/README.md` are the documents you need before
release.**

---

## Saves

One key, `ka2_save_v1`, in `localStorage`. Nothing leaves the browser except
the Chapter 8 board when it is handed in to the Zentralsystem.
`SAVE.md` documents the format, the invariants and their honest limits.

`migrate()` carries older saves forward: chapters, signals, achievements and
flags are never dropped, loose per-chapter keys move into their bucket, and
wrong shapes are repaired rather than discarded. The schema version is separate
from the version the game calls itself, so releasing a new build never resets
anybody. A finished run reads its coordinates back with the key it kept.

A save is only as far along as its own evidence supports. Chapters must form
an unbroken chain, a Signalnische only counts if its sector was reachable, the
hidden chamber needs Chapter 8 *and* all five fragments — never a single
boolean — and an achievement needs the thing it is awarded for. Contradictions
are normalised downwards and reported rather than trusted or rejected. The
coordinates are never in the save: only the Zentralsystem can hand them out,
and only for a board it checked itself. The invariants above are bookkeeping,
**not security** — see `SAVE.md` for what they do and do not achieve.

`[ SPIELSTAND ]` on the title screen is where a player meets all of this:
what the save holds, a code to copy out and paste into another browser
(`GameEngine.state.exportSave()` / `importSave()` underneath), and an erase
that names what it erases before it takes the second tap.

If `localStorage` is unavailable the game still plays; it simply cannot
remember — and it says so, once, in a toast that points at the backup code
rather than letting the player find out at the end of the evening.

Player preferences live in `settings`. Progress lives in the arrays and in
`chapterState`. Nothing sits loose at the top level any more.

---

## Writing a chapter page

1. Load `css/global.css`, then the chapter's own CSS.
2. Load `js/engine.js` before the chapter script.
3. First line of `init()`: `if (!GameEngine.progress.require('chN')) return;`
4. Register the chapter's art with `GameEngine.props.register({ … })` before
   any hotspot that uses it.
5. Chapters 5–9 build their chrome with `GameEngine.chapter.build({ … })`;
   0–4 predate it and build their own. Both are fine — the point of the
   redesign was that the sectors should not all feel the same.

Puzzles are validated by a solver, not by comparing against a stored answer, so
there is nothing in the source to read off. Generated instances are checked for
a unique solution before the player ever sees them.

Chapter 7 is the one sector whose interface lies to the player, and it says so
in its own markup: every element that imitates real facility chrome carries
`data-fictional-ui="…"`. Inside that boundary a panel may claim things that are
not true; outside it nothing may, and nothing inside it writes to the save,
unlocks an achievement or opens a sector.

---

## Accessibility

- V-TGM speaks English; every line carries a German subtitle.
- Nothing is solvable only by ear. Every audio cue has a visible equivalent.
- `prefers-reduced-motion` is respected throughout; no content is removed with
  it, only the motion.
- No puzzle answer depends on colour alone. Chapter 8's fragments carry their
  metadata and their orientation as words, not as a hue.
- Dialogue can be replayed — Chapter 9 keeps a full `[ PROTOKOLL ]`.
- Overlays open from the keyboard, take focus, close on Escape or on a click
  beside the card, and hand focus back to whatever opened them.
- Under `prefers-reduced-motion` a line of dialogue arrives whole instead of
  typing itself out.
- The dialogue box keeps clear of the phone gesture bar.

---

## Credits

Made by Team_Aperture — R-3MI and V-TGM. ChatGPT (Nova) and Claude were used
as development tools. The full breakdown is in the game's own credits, which
is where it belongs.

*Ein Team_Aperture Geocaching-Projekt.*
