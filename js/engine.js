/**
 * ═══════════════════════════════════════════════════════════════
 * KALIBRIERUNGSANLAGE II — GAME ENGINE v1.0.0
 * Team_Aperture
 *
 * Modules:
 *   GameEngine.state        — Save / Load / Flags / Chapters
 *   GameEngine.achievements — Achievement tracking + toast
 *   GameEngine.signals      — Signalnischen (the five foreign signals)
 *   GameEngine.dialogue     — Dialogue / cutscene system
 *   GameEngine.scene        — Scene + clickable hotspots
 *   GameEngine.puzzle       — Puzzle validation framework
 * ═══════════════════════════════════════════════════════════════
 */

const GameEngine = (() => {
  'use strict';

  const SAVE_KEY = 'ka2_save_v1';
  const BACKUP_KEY = 'ka2_save_v1_backup_r11';   // a verbatim copy, taken once before Release 1.2 touches a save
  const VERSION  = '1.2.0';       // what the game calls itself (Release 1.2); NOT the save schema

  // ═══════════════════════════════════════════════════════════════
  // STATE MANAGER
  // A save is never thrown away because a field is missing or a version
  // moved on. Unknown keys survive, missing keys are filled in, and the
  // schema version is separate from the version the game calls itself.
  // ═══════════════════════════════════════════════════════════════
  const SCHEMA = 4;

  const state = (() => {
    const defaults = {
      version:              VERSION,
      schemaVersion:        SCHEMA,
      chaptersCompleted:    [],
      puzzlesSolved:        {},
      signalsFound:         [],
      achievementsUnlocked: [],
      flags:                {},
      chapterState:         {},
      calibration:          {},
      settings:             {},
      firstPlay:            true,
      provenance:           '',   // 'beta' for a run carried over from the beta
    };

    let _data = null;
    let _persist = true;      // false once we know storage refuses to keep anything

    // Bring an older save forward. Additive only: nothing an earlier version
    // stored is dropped, and no migration may reset progress.
    // The buckets in `defaults` must never be handed out by reference: a save
    // that lacks one would then share the template, and a later reset would
    // hand back the very object it just wiped.
    function blank() {
      return JSON.parse(JSON.stringify(defaults));
    }

    function migrate(raw) {
      const d = { ...blank(), ...(raw || {}) };
      const from = typeof raw?.schemaVersion === 'number' ? raw.schemaVersion : 1;

      // shapes, in case a hand-edited or half-written save comes back
      if (!Array.isArray(d.chaptersCompleted))    d.chaptersCompleted = [];
      if (!Array.isArray(d.signalsFound))         d.signalsFound = [];
      if (!Array.isArray(d.achievementsUnlocked)) d.achievementsUnlocked = [];
      ['puzzlesSolved', 'flags', 'chapterState', 'calibration', 'settings'].forEach(k => {
        if (!d[k] || typeof d[k] !== 'object' || Array.isArray(d[k])) d[k] = {};
      });
      d.chaptersCompleted    = [...new Set(d.chaptersCompleted.filter(x => typeof x === 'string'))];
      d.signalsFound         = [...new Set(d.signalsFound.filter(x => typeof x === 'string'))];
      d.achievementsUnlocked = [...new Set(d.achievementsUnlocked.filter(x => typeof x === 'string'))];

      if (from < 4) {
        // The coordinates are no longer kept as readable text in the save;
        // they are rebuilt from the calibration fragments of a run that
        // actually finished the reconstruction.
        delete d.zieldaten_text;
        delete d.bonuszieldaten_text;
        delete d.flags.bonuszieldaten;
        // Legacy: the entrance once asked for the part-I code and recorded
        // this flag. Nothing gates on it any more (Part II needs nothing from
        // Part I); it is kept only so older saves keep their checksum shape.
        if (!d.flags.ka1_verified && d.chaptersCompleted.length) d.flags.ka1_verified = true;
        // A run that started before the release schema came from the beta.
        // Cosmetic only: it unlocks nothing and is never used as a check.
        if (!d.provenance && d.chaptersCompleted.length) d.provenance = 'beta';
      }

      if (from < 3) {
        // Mute used to sit loose at the top level next to the progress arrays.
        // It is a preference, so it belongs in `settings` with the rest.
        if (typeof d.muted === 'boolean') { d.settings.muted = d.muted; }
        delete d.muted;
      }

      if (from < 2) {
        // v1 had no chapterState / calibration / settings buckets and stored
        // per-chapter progress as loose top-level keys. Move what we find, and
        // do not leave a second stale copy behind.
        Object.keys(d).forEach(k => {
          const m = /^ch(\d)_progress$/.exec(k);
          if (m && d[k] != null) { d.chapterState['ch' + m[1]] = d[k]; delete d[k]; }
        });
        // A run that already finished a chapter has earned its fragment.
        d.chaptersCompleted.forEach(id => { if (id !== 'ch0') d.calibration[id] = true; });
      }

      d.version = VERSION;
      d.schemaVersion = SCHEMA;
      return d;
    }


    // ═══════════════════════════════════════════════════════════
    // PROGRESSION INVARIANTS
    //
    // A save is only as far along as its own evidence supports. This is NOT
    // security: everything here runs in the browser and anyone can read it.
    // What it does is separate PORTABILITY from TRUST — a save that merely
    // claims to be finished is not treated as finished unless the rest of it
    // is consistent with having got there.
    //
    // Contradictions are normalised DOWNWARDS (the unsupported claim is
    // dropped) rather than rejected, so a slightly odd but legitimate save
    // still plays. Everything dropped is reported so the import can say so.
    //
    // ── Für SDBH-R ─────────────────────────────────────────────
    // Wer bis hierher gelesen hat: willkommen. Quelltext lesen ist kein
    // Schummeln, sondern Beobachten mit anderen Mitteln — und Beobachten ist
    // in dieser Anlage noch nie ein Verstoß gewesen. Die Anlage protokolliert
    // Neugier nicht. Sie merkt sich nur, wer genau hinschaut.
    //                                   SDBH-R // EXTERNER PRÜFER · UNBEANSTANDET
    // ═══════════════════════════════════════════════════════════
    const CHAIN   = ['ch0','ch1','ch2','ch3','ch4','ch5','ch6','ch7','ch8'];
    const SIG_IDS = ['sig_01','sig_02','sig_03','sig_04','sig_05'];
    const SIG_CH  = { sig_01:3, sig_02:4, sig_03:5, sig_04:6, sig_05:7 };
    // Achievements that can only exist once the hidden chamber has been seen.
    // 'chamber' is not here: it is earned by entering the chamber, which only
    // needs the chamber to be reachable (checked below) — tying it to the truth
    // flag stripped it on every load and re-toasted it on every re-entry.
    const TRUTH_ACH = ['bonus_found','truth','said_hiii','will_return','ch9_complete'];

    // ── Read-only compatibility: a second calibration cycle (NG+) ─────────
    // For a short while the live build let a finished save start the story
    // over, keeping what it had earned in a `legacy` record. That option is
    // gone — KA-II is one save that reaches 100 % — but saves that already
    // began a second cycle keep their record: its achievements stay earned
    // and its coordinates stay readable. Nothing here ever creates one.
    function cleanLegacy(l) {
      if (!l || typeof l !== 'object' || Array.isArray(l)) return null;
      const cyc = Math.floor(+l.cycle);
      if (!(cyc >= 2)) return null;
      const list = x => Array.isArray(x) ? [...new Set(x.filter(v => typeof v === 'string'))] : [];
      return { cycle: cyc, earned: list(l.earned), endings: list(l.endings).filter(e => ['ret', 'trust', 'hiii'].indexOf(e) >= 0), zieldaten: !!l.zieldaten };
    }

    function normalise(d) {
      const dropped = [];
      const drop = what => { if (dropped.indexOf(what) < 0) dropped.push(what); };

      // ── an earlier cycle's record (see cleanLegacy): its achievements are
      //    permanent, whatever this cycle has or has not done yet ──
      const legacy = cleanLegacy(d.legacy);
      if (legacy) d.legacy = legacy; else delete d.legacy;
      delete d.mode;                                  // a difficulty that never shipped
      const perm = new Set(legacy ? legacy.earned : []);

      // ── chapters form an unbroken chain (nothing from Part I is needed) ──
      // The previous build (still live while this one is tested) drops ch0
      // from any save without the legacy ka1_verified flag, and keeps the
      // rest. A finished Sektor 01 is proof of the entrance, so ch0 comes
      // back instead of the whole chain being dropped behind it; and every
      // save with progress carries the flag, so the old build leaves it be.
      // Neither gates anything here.
      if (d.chaptersCompleted.indexOf('ch1') >= 0 && d.chaptersCompleted.indexOf('ch0') < 0) d.chaptersCompleted.unshift('ch0');
      if (d.chaptersCompleted.length) d.flags.ka1_verified = true;
      const have = new Set(d.chaptersCompleted);
      const kept = [];
      let broken = false;
      for (const id of CHAIN) {
        if (!have.has(id)) { broken = true; continue; }
        if (broken) { drop(id); continue; }
        kept.push(id);
      }
      // anything outside the chain was never a chapter
      d.chaptersCompleted.forEach(id => { if (CHAIN.indexOf(id) < 0) drop(id); });
      d.chaptersCompleted = kept;
      const done = new Set(kept);

      // ── a signal can only have been heard in a sector you could reach ──
      d.signalsFound = d.signalsFound.filter(id => {
        if (SIG_IDS.indexOf(id) < 0) { drop(id); return false; }
        const prev = CHAIN[SIG_CH[id] - 1];          // the sector before its own
        if (!done.has(prev)) { drop(id); return false; }
        return true;
      });
      const sigs = d.signalsFound.length;

      // ── a calibration fragment exists for every finished sector ──
      Object.keys(d.calibration).forEach(id => { if (!done.has(id)) delete d.calibration[id]; });
      kept.forEach(id => { if (id !== 'ch0') d.calibration[id] = d.calibration[id] || true; });

      // ── the hidden chamber is never unlocked by one boolean ──
      const chamberEarned = done.has('ch8') && sigs === SIG_IDS.length;
      if (d.flags.truth_revealed && !chamberEarned) { delete d.flags.truth_revealed; drop('truth_revealed'); }
      if (d.flags.zieldaten && !done.has('ch8'))    { delete d.flags.zieldaten;      drop('zieldaten'); }

      // ── retired achievements leave quietly ('coordinates' was folded into
      //    ch8_complete, which unlocks at the same moment) ──
      d.achievementsUnlocked = d.achievementsUnlocked.filter(a => a !== 'coordinates');

      // ── achievements need the thing they are awarded for ──
      d.achievementsUnlocked = d.achievementsUnlocked.filter(a => {
        if (perm.has(a)) return true;
        const m = /^ch(\d)_complete$/.exec(a);
        if (m && m[1] !== '9' && !done.has('ch' + m[1]))            { drop(a); return false; }
        if (a === 'signal_first' && sigs < 1)                       { drop(a); return false; }
        if (a === 'signal_all'   && sigs < SIG_IDS.length)          { drop(a); return false; }
        if (TRUTH_ACH.indexOf(a) >= 0 && !d.flags.truth_revealed)   { drop(a); return false; }
        if (a === 'chamber' && !chamberEarned)                      { drop(a); return false; }
        return true;
      });
      // ── …and the other way round: a finished chapter carries its chapter
      // achievement. Chapters save their completion before their ending plays,
      // so a reload (or a menu visit) in the middle of an ending used to lose
      // the achievement for good. Repaired silently on every load and import.
      for (let n = 0; n <= 8; n++) {
        const a = 'ch' + n + '_complete';
        if (done.has('ch' + n) && d.achievementsUnlocked.indexOf(a) < 0) d.achievementsUnlocked.push(a);
      }
      if (sigs >= 1 && d.achievementsUnlocked.indexOf('signal_first') < 0) d.achievementsUnlocked.push('signal_first');
      if (sigs >= SIG_IDS.length && d.achievementsUnlocked.indexOf('signal_all') < 0) d.achievementsUnlocked.push('signal_all');
      // The end of Chapter 9 sets truth_revealed and, in the same step, awards
      // Die Wahrheit and ??? (bonus_found); with every sector finished and
      // every Frequenz heard, which the flag already implies (it only survives
      // the check above with Sektor 08 done and all five signals found), the
      // platinum Die ganze Wahrheit follows. Some beta saves kept the flag and
      // lost some of these, and a lost platinum can never fire again on a save
      // that has nothing left to earn. The flag is the evidence; the visible
      // achievements are not trusted on their own.
      if (d.flags.truth_revealed) {
        ['truth', 'bonus_found', 'ch9_complete'].forEach(a => { if (d.achievementsUnlocked.indexOf(a) < 0) d.achievementsUnlocked.push(a); });
      }
      // Erstkontakt is awarded 1.2 s after the first page opens, and firstPlay
      // is cleared at once — leaving or reloading in that window used to lose
      // it for good. A save that has been past the first page has earned it.
      // Gute Gesellschaft is awarded on arriving in Sektor 08, the last guest;
      // a finished Sektor 08 is the evidence.
      if (d.firstPlay === false && d.achievementsUnlocked.indexOf('first_boot') < 0) d.achievementsUnlocked.push('first_boot');
      if (done.has('ch8') && d.achievementsUnlocked.indexOf('all_guests') < 0) d.achievementsUnlocked.push('all_guests');

      return { data: d, dropped };
    }

    // The flag says a run finished the reconstruction; the coordinates
    // themselves are never in the save. They come from the Zentralsystem,
    // and this returns them only once it has confirmed them this session.
    function hasZieldaten() {
      return !!(_data.flags.zieldaten || (_data.legacy && _data.legacy.zieldaten));
    }
    function zieldaten() {
      try { return zentral.cached(); } catch (_) { return ''; }
    }

    // A plain, non-secret checksum. It cannot stop anyone — the function is
    // right here — but it makes a hand-edited field obvious, and it is what
    // lets an import say "this was changed" instead of trusting it silently.
    function sum(d) {
      const material = JSON.stringify([
        d.schemaVersion, d.chaptersCompleted, d.signalsFound.slice().sort(),
        d.achievementsUnlocked.slice().sort(), Object.keys(d.calibration).sort(),
        !!d.flags.ka1_verified, !!d.flags.truth_revealed, !!d.flags.zieldaten,
        // only when present, so codes exported from a second cycle still match
        ...(d.legacy && typeof d.legacy === 'object' ? [[+d.legacy.cycle,
          (Array.isArray(d.legacy.earned) ? d.legacy.earned : []).slice().sort(),
          (Array.isArray(d.legacy.endings) ? d.legacy.endings : []).slice().sort(), !!d.legacy.zieldaten]] : []),
      ]);
      let h = 0x811c9dc5;
      for (let i = 0; i < material.length; i++) {
        h ^= material.charCodeAt(i);
        h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
      }
      return h.toString(16).padStart(8, '0');
    }

    // A browser that refuses site data would lose everything at every page
    // change (each sector is its own page). window.name survives navigation
    // within one tab, so when localStorage cannot even be read, the save is
    // carried there instead: it lasts as long as the tab, as the warning says.
    // The same holds when storage can be read but not written (a full quota,
    // some privacy modes): every write falls back to the tab, and a page that
    // finds no usable stored save looks there before starting blank. Once a
    // write to storage works again, the tab copy is dropped.
    const TAB = 'ka2tab:';
    let _tabHeld = false;
    function tabRead() {
      try { const n = window.name; if (typeof n === 'string' && n.indexOf(TAB) === 0) return JSON.parse(n.slice(TAB.length)); } catch (_) {}
      return null;
    }
    function tabWrite() { try { window.name = TAB + JSON.stringify(_data); _tabHeld = true; } catch (_) {} }
    function tabDrop() {
      if (!_tabHeld) return;
      _tabHeld = false;
      try { if (typeof window.name === 'string' && window.name.indexOf(TAB) === 0) window.name = ''; } catch (_) {}
    }

    function load() {
      let raw = null, str = null, blocked = false;
      try { str = localStorage.getItem(SAVE_KEY); } catch (_) { blocked = true; }   // storage denied
      // Release 1.2 changes how the coordinates are kept. Before it touches a
      // save for the first time, a verbatim copy is put aside, once.
      try { if (str && !/"version":"1\.2\./.test(str) && localStorage.getItem(BACKUP_KEY) === null) localStorage.setItem(BACKUP_KEY, str); } catch (_) {}
      try { raw = JSON.parse(str || 'null'); }
      catch (_) { raw = null; }               // unreadable: start clean, but keep playing
      let fromTab = false;
      if (blocked) { raw = tabRead(); _persist = false; fromTab = !!raw; }
      else if (!raw || typeof raw !== 'object') {      // readable, but nothing usable stored
        const t = tabRead();                           // (only our own tab-only mode ever writes one)
        if (t && typeof t === 'object') { raw = t; fromTab = true; }
      }
      if (fromTab) _tabHeld = true;
      const had = raw && typeof raw === 'object';
      _data = normalise(migrate(had ? raw : null)).data;
      // Write the upgraded shape back once, so the next load has nothing to do
      // and a half-migrated save can never be observed.
      if (!had || fromTab || raw.schemaVersion !== SCHEMA) save();
    }

    // A finished chapter whose reward went missing — an interrupted write, a
    // save copied between browsers — must not send the player back through it.
    // A finished run that lost its flag gets the flag back. The flag is only
    // the claim that the reconstruction was laid; the coordinates themselves
    // come from the Zentralsystem, against its own key.
    function repair() {
      try {
        if (_data.chaptersCompleted.includes('ch8')) _data.flags.zieldaten = true;
      } catch (_) {}
    }


    function save() {
      if (!_persist) { tabWrite(); return; }
      try { localStorage.setItem(SAVE_KEY, JSON.stringify(_data)); tabDrop(); }
      catch (e) {
        _persist = false;                     // out of quota or storage blocked
        tabWrite();
        console.warn('[KA-II] Fortschritt kann nicht gespeichert werden — das Spiel läuft weiter.', e);
      }
    }

    // Take the stored save again: another tab (or this very page, kept alive by
    // the browser) holds an older copy, and its next write would put the old
    // progress back over the newer.
    function refresh() {
      if (!_persist) return false;
      let raw = null;
      try { raw = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (_) { return false; }
      if (!raw || typeof raw !== 'object') return false;
      _data = normalise(migrate(raw)).data;
      return true;
    }

    function get(key)           { return _data[key]; }
    function set(key, value)    { _data[key] = value; save(); }
    function setFlag(f, v=true) { _data.flags[f] = v; save(); }
    function hasFlag(f)         { return !!_data.flags[f]; }
    function canPersist()       { return _persist; }

    // Player preferences — mute, and whatever else earns a switch later.
    function setting(key, value) {
      if (value === undefined) return _data.settings[key];
      _data.settings[key] = value;
      save();
    }

    // Per-chapter resumable state, so a refresh never costs a session.
    function chapter(id, value) {
      if (value === undefined) return _data.chapterState[id];
      if (value === null) delete _data.chapterState[id];
      else _data.chapterState[id] = value;
      save();
    }

    function markChapterComplete(id) {
      if (!_data.chaptersCompleted.includes(id)) {
        _data.chaptersCompleted.push(id);
        // The fragment is committed in the same write as the completion, so a
        // player who navigates away immediately cannot lose one.
        if (id !== 'ch0') _data.calibration[id] = true;
        save();
      }
      repair();
    }

    function isChapterComplete(id) {
      return _data.chaptersCompleted.includes(id);
    }

    function markPuzzleSolved(id) {
      _data.puzzlesSolved[id] = true;
      save();
    }

    function isPuzzleSolved(id) {
      return !!_data.puzzlesSolved[id];
    }

    function reset() { _data = migrate(null); _persist = true; save(); }

    // Copy a save between browsers or keep a backup of a long run.
    function exportSave() {
      try {
        const out = { ..._data, checksum: sum(_data) };
        return btoa(unescape(encodeURIComponent(JSON.stringify(out))));
      } catch (_) { return ''; }
    }
    // Returns a report rather than a bare boolean: the player is told what the
    // code actually contained, including anything the invariants had to drop.
    function importSave(text) {
      let raw = null;
      const t = String(text || '').trim();
      if (!t) return { ok: false, reason: 'empty' };
      try { raw = JSON.parse(decodeURIComponent(escape(atob(t)))); }
      catch (_) { try { raw = JSON.parse(t); } catch (_) { return { ok: false, reason: 'unreadable' }; } }
      if (!raw || typeof raw !== 'object' || !Array.isArray(raw.chaptersCompleted)) {
        return { ok: false, reason: 'unreadable' };
      }
      const claimed = raw.checksum;
      const migrated = migrate(raw);
      // The checksum is computed over the migrated shape, so a code exported by
      // an older build still matches. A mismatch is reported, never fatal —
      // the invariants below are what actually decide how far the save gets.
      const edited = typeof claimed === 'string' && claimed !== sum(migrated);
      const { data, dropped } = normalise(migrated);
      _data = data;
      repair();
      save();
      return {
        ok: true, edited, dropped,
        untracked: typeof claimed !== 'string',
        chapters: _data.chaptersCompleted.length,
        signals: _data.signalsFound.length,
      };
    }

    load();
    return {
      load, save, get, set, setFlag, hasFlag, canPersist, chapter, setting,
      markChapterComplete, isChapterComplete, zieldaten, hasZieldaten,
      markPuzzleSolved, isPuzzleSolved, reset, repair, refresh,
      exportSave, importSave, SCHEMA,
    };
  })();


  // ═══════════════════════════════════════════════════════════════
  // ZENTRALSYSTEM
  // The target coordinates exist in one place only: a small server (see
  // zentralsystem/README.md). It deals the Chapter 8 reconstruction, and for
  // a correctly laid board it returns the coordinates plus a signed key. The
  // save keeps that key (never the coordinates), so the title and Chapter 9
  // can read them back. Nothing here grants anything while the server cannot
  // be reached: progress stays local, the finished board waits as "pending"
  // and is handed in again as soon as the connection is back.
  // ═══════════════════════════════════════════════════════════════
  const zentral = (() => {
    // ← nach dem Deployment die Worker-Adresse eintragen (zentralsystem/README.md)
    const ZENTRAL_URL = 'https://ka2-zentralsystem.kerashremi.workers.dev';
    const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);   // dev server and test suite → port 8787
    let memo = '';                                    // confirmed this session only

    function base() { return LOCAL ? `http://${location.hostname}:8787` : ZENTRAL_URL; }
    function bucket() {
      const z = state.get('zentral');
      return z && typeof z === 'object' && !Array.isArray(z) ? { ...z } : {};
    }
    function store(z) { state.set('zentral', z); }
    function key() { const k = bucket().schluessel; return typeof k === 'string' ? k : ''; }
    function pending() {
      const p = bucket().pending;
      return p && typeof p.ticket === 'string' && Array.isArray(p.board) && Array.isArray(p.rot) ? p : null;
    }

    // One request. text/plain keeps it a "simple" CORS request (no preflight).
    async function call(path, body, timeout = 10000) {
      const url = base();
      if (!url) return { ok: false, error: 'offline' };
      let ac = null, timer = null;
      try { ac = new AbortController(); timer = setTimeout(() => ac.abort(), timeout); } catch (_) {}
      try {
        const r = await fetch(url + path, {
          method: 'POST', mode: 'cors', credentials: 'omit', cache: 'no-store',
          headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
          body: JSON.stringify(body || {}), signal: ac ? ac.signal : undefined,
        });
        let data = null;
        try { data = await r.json(); } catch (_) {}
        if (r.status === 429) return { ok: false, error: 'rate' };
        if (r.status === 409) return { ok: false, error: 'veraltet' };
        if (r.status === 401) return { ok: false, error: 'abgelehnt' };
        if (!r.ok || !data) return { ok: false, error: 'offline' };
        return { ok: true, data };
      } catch (_) {
        return { ok: false, error: 'offline' };
      } finally { if (timer) clearTimeout(timer); }
    }

    // 'bestaetigt' · 'ausstehend' (a solved board waits to be handed in) ·
    // 'neu' (finished before Release 1.2: confirm once in Sektor 08) · 'keine'
    function status() {
      if (key()) return 'bestaetigt';
      if (pending()) return 'ausstehend';
      return state.hasZieldaten() ? 'neu' : 'keine';
    }

    async function puzzle() {
      const r = await call('/v1/rekonstruktion', {});
      if (!r.ok) return r;
      const d = r.data;
      if (typeof d.ticket !== 'string' || !d.puzzle) return { ok: false, error: 'offline' };
      return { ok: true, ticket: d.ticket, puzzle: d.puzzle };
    }

    // The board is written down before it is sent: a reload, a dead network
    // or a closed tab never loses a solved reconstruction.
    function setPending(ticket, board, rot) {
      const z = bucket();
      z.pending = { ticket, board: board.slice(), rot: rot.slice() };
      store(z);
    }
    async function submit() {
      const p = pending();
      if (!p) return key() ? { ok: true, value: memo } : { ok: false, error: status() };
      const r = await call('/v1/abschluss', p);
      if (r.ok && r.data.ok === true && typeof r.data.zieldaten === 'string' && typeof r.data.schluessel === 'string') {
        const z = bucket(); delete z.pending; z.schluessel = r.data.schluessel; store(z);
        memo = r.data.zieldaten;
        return { ok: true, value: memo };
      }
      if (r.ok || r.error === 'abgelehnt' || r.error === 'veraltet') {
        const z = bucket(); delete z.pending; store(z);          // not a board this server will accept
        return { ok: false, error: r.ok ? 'abgelehnt' : r.error };
      }
      return r;                                                  // offline / rate: keep it pending
    }

    async function zieldaten() {
      if (memo && key()) return { ok: true, value: memo };
      if (!key()) {
        if (pending()) return submit();
        return { ok: false, error: status() };
      }
      const r = await call('/v1/zieldaten', { schluessel: key() });
      if (r.ok && typeof r.data.zieldaten === 'string') { memo = r.data.zieldaten; return { ok: true, value: memo }; }
      if (r.error === 'abgelehnt') { const z = bucket(); delete z.schluessel; store(z); return { ok: false, error: 'neu' }; }
      return r;
    }

    function cached() { return key() ? memo : ''; }

    // ─── what the player sees ────────────────────────────────────
    const MSG = {
      offline: ['VERBINDUNG ZUM ZENTRALSYSTEM UNTERBROCHEN.',
                'Dein Fortschritt wurde lokal gespeichert.<br>Die Verbindung kann erneut hergestellt werden.'],
      rate:    ['ZENTRALSYSTEM AUSGELASTET.',
                'Dein Fortschritt wurde lokal gespeichert.<br>Bitte versuche es in einem Moment erneut.'],
      neu:     ['ZIELDATEN NICHT BESTÄTIGT.',
                'Das Zentralsystem wurde aktualisiert. Bestätige die Rekonstruktion einmal neu am Rekonstruktionstisch in Sektor 08. Dein übriger Fortschritt bleibt erhalten.'],
    };
    function messageHTML(error, here) {
      const kind = error === 'rate' ? 'rate' : (error === 'neu' || error === 'abgelehnt' || error === 'veraltet' || error === 'keine') ? 'neu' : 'offline';
      const [head, body] = MSG[kind];
      // (a save from the short-lived second cycle may not reach Sektor 08 yet)
      const reach = kind !== 'neu' || here === 'ch8' || progress.canEnter('ch8');
      const action = kind === 'neu'
        ? (here === 'ch8' || !reach ? '' : `<a class="ka-btn small zd-go" href="${progress.href('ch8')}">[ ZUM ARCHIVSEKTOR ]</a>`)
        : '<button type="button" class="ka-btn small zd-retry">[ ERNEUT VERBINDEN ]</button>';
      const text = reach ? body : body.replace('einmal neu am Rekonstruktionstisch in Sektor 08', 'einmal neu, sobald du Sektor 08 wieder erreichst');
      return `<div class="zd-msg" role="status"><p class="zd-head sys-text">${head}</p><p class="zd-body">${text}</p>${action}</div>`;
    }

    /**
     * Puts the coordinates into `host` once the Zentralsystem confirms them,
     * or an in-world message with [ ERNEUT VERBINDEN ]. `copy` (optional) is
     * enabled only while there is something to copy.
     */
    function mount(host, opts = {}) {
      if (!host) return { retry() {} };
      const { copy = null, onValue = null, onError = null, here = '' } = opts;
      const run = async () => {
        host.classList.add('zd-wait');
        host.innerHTML = '<span class="zd-loading sys-text">VERBINDE MIT DEM ZENTRALSYSTEM…</span>';
        if (copy) copy.disabled = true;
        const r = await zieldaten();
        host.classList.remove('zd-wait');
        if (r.ok && r.value) {
          host.classList.remove('zd-error');
          host.textContent = r.value;
          if (copy) { copy.disabled = false; copy.hidden = false; }
          if (onValue) { try { onValue(r.value); } catch (_) {} }
          return;
        }
        host.classList.add('zd-error');
        host.innerHTML = messageHTML(r.error, here);
        if (copy) copy.hidden = true;           // nothing to copy: no dead button under the message
        host.querySelector('.zd-retry')?.addEventListener('click', run);
        if (onError) { try { onError(r.error); } catch (_) {} }
      };
      run();
      return { retry: run };
    }

    // Copy what is confirmed, with the same feedback everywhere.
    function copyTo(btn) {
      const text = cached();
      const done = ok => { if (btn) btn.textContent = ok ? '[ KOPIERT ]' : '[ MARKIEREN UND KOPIEREN ]'; };
      if (!text) { done(false); return; }
      const fallback = () => {
        try {
          const ta = document.createElement('textarea');
          ta.value = text; ta.setAttribute('readonly', '');
          ta.style.cssText = 'position:fixed;left:-9999px;';
          document.body.appendChild(ta); ta.select();
          const ok = document.execCommand('copy');
          document.body.removeChild(ta);
          done(ok);
        } catch (_) { done(false); }
      };
      try { navigator.clipboard.writeText(text).then(() => done(true), fallback); }
      catch (_) { fallback(); }
    }

    return { status, puzzle, setPending, submit, zieldaten, cached, mount, copyTo, messageHTML, base };
  })();


  // ═══════════════════════════════════════════════════════════════
  // CALIBRATION — one token per restored sector (progress bookkeeping only).
  // The target coordinates are not here and not anywhere in the game's files:
  // they live in the Zentralsystem (zentralsystem/), which hands them out only
  // for a correct Chapter 8 reconstruction it issued itself. See `zentral`.
  // ═══════════════════════════════════════════════════════════════
  const calibration = (() => {
    function commit(chapterId, token) {
      try {
        const c = state.get('calibration') || {};
        c[chapterId] = token == null ? true : token;
        state.set('calibration', c);
      } catch (_) {}
    }
    function has(chapterId) {
      try { return !!(state.get('calibration') || {})[chapterId]; } catch (_) { return false; }
    }
    function hasAllMain() {
      return ['ch1','ch2','ch3','ch4','ch5','ch6','ch7','ch8'].every(has);
    }

    return { commit, has, hasAllMain };
  })();


  // ═══════════════════════════════════════════════════════════════
  // TOASTS
  // One queue for everything that pops up. Two rules: never more than one on
  // screen, and never over a line of dialogue or a card the player is reading.
  // A moment the game spent an hour building is worth more than an instant
  // notification, so the notification waits.
  // ═══════════════════════════════════════════════════════════════
  const toasts = (() => {
    const q = [];
    let showing = null;
    let holds = 0;
    let timer = null;

    function busy() {
      if (holds > 0) return true;
      const dlg = document.querySelector('.dlg-container');
      if (dlg && dlg.classList.contains('visible')) return true;
      // a card the player is reading right now
      // An overlay now sits above the story layers, so a toast behind it would
      // be invisible; hold it until the player closes the panel.
      return !!document.querySelector('.chapter-complete:not(.hidden), .end-card.visible, .cine-credits.visible, .stinger.visible, .overlay-panel:not(.hidden)');
    }

    function push(build, life) {
      q.push({ build, life: life || 4200 });
      pump();
    }

    function pump() {
      if (timer) return;
      // No immediate step: a chapter unlocks an arrival achievement and starts
      // its opening line in the same tick, and showing the card right now
      // would land it on top of that line. By the first tick the strip is
      // visible and busy() holds the card until the line is done.
      timer = setInterval(step, 350);
    }

    function step() {
      if (showing || !q.length) {
        if (!q.length && !showing && timer) { clearInterval(timer); timer = null; }
        return;
      }
      if (busy()) return;
      const item = q.shift();
      const node = item.build();
      if (!node) return;
      showing = node;
      document.body.appendChild(node);
      setTimeout(() => {
        node.classList.remove('glitching');
        node.classList.add('hiding');
        node.addEventListener('animationend', () => { node.remove(); if (showing === node) showing = null; }, { once: true });
        setTimeout(() => { node.remove(); if (showing === node) showing = null; }, 1200);
      }, item.life);
    }

    // For a beat that must not be interrupted at all, even between lines.
    function hold()    { holds++; }
    function release() { holds = Math.max(0, holds - 1); pump(); }

    return { push, hold, release };
  })();


  // ═══════════════════════════════════════════════════════════════
  // PROGRESS
  // One place that knows the running order of the facility: which sector
  // comes next, whether the player may walk into one, and how far the
  // reactivation has actually got. Chapters ask; they do not each decide.
  // ═══════════════════════════════════════════════════════════════
  const progress = (() => {
    const CHAPTERS = [
      { id:'ch0', num:'00', name:'Rückkehr' },
      { id:'ch1', num:'01', name:'Wartung' },
      { id:'ch2', num:'02', name:'Garten' },
      { id:'ch3', num:'03', name:'Beobachtung' },
      { id:'ch4', num:'04', name:'Rätsel' },
      { id:'ch5', num:'05', name:'Langstrecke' },
      { id:'ch6', num:'06', name:'Versuchskammer' },
      { id:'ch7', num:'07', name:'Vexier' },
      { id:'ch8', num:'08', name:'Archiv' },
    ];
    // What the facility reports once each sector is back. One table, so no
    // chapter can quietly drift to an old number.
    const PCT = { ch0:0, ch1:12, ch2:24, ch3:37, ch4:51, ch5:68, ch6:82, ch7:96, ch8:100 };

    const inChapter = () => /\/chapter\d+\//.test(location.pathname);
    const root = () => (inChapter() ? '../' : '');

    // Every sector's header carries a way back to the menu. Sektor 00 and the
    // access page always had one; from Sektor 01 on there was only the
    // browser's back button. Every sector resumes from its checkpoint, so
    // leaving is safe. Idempotent; a header that has its own link keeps it.
    function menuLink() {
      if (!inChapter()) return;
      const bar = document.querySelector('.sys-bar');
      if (!bar || bar.querySelector('.back-link')) return;
      const link = document.createElement('a');
      link.className = 'back-link sys-text sys-menu';
      link.href = root() + 'index.html';
      link.textContent = '[ MENÜ ]';
      link.setAttribute('aria-label', 'Zurück zum Hauptmenü');
      const prog = bar.querySelector('#reactProgress');
      if (prog) {
        const right = document.createElement('span');
        right.className = 'sys-right';
        prog.replaceWith(right);
        right.append(prog, link);
      } else bar.appendChild(link);
    }
    function href(id) {
      const n = id.replace('ch', '');
      return `${root()}chapter${n}/chapter${n}.html`;
    }

    const done = () => state.get('chaptersCompleted') || [];
    const indexOf = id => CHAPTERS.findIndex(c => c.id === id);

    function currentChapter() {
      const d = done();
      const next = CHAPTERS.find(c => !d.includes(c.id));
      return next || CHAPTERS[CHAPTERS.length - 1];
    }
    function nextChapter() {
      const d = done();
      return CHAPTERS.find(c => !d.includes(c.id)) || null;
    }
    function allDone() { return CHAPTERS.every(c => done().includes(c.id)); }

    function signalsFound() { return (state.get('signalsFound') || []).length; }
    function allSignals()   { return signalsFound() >= signals.ALL.length; }

    function canEnter(id) {
      // Sector 00 is open to everyone: Part II never needs anything from Part I.
      if (id === 'ch9') return state.isChapterComplete('ch8') && allSignals();
      const i = indexOf(id);
      if (i <= 0) return true;
      // A finished chapter can always be walked back into.
      return state.isChapterComplete(id) || state.isChapterComplete(CHAPTERS[i - 1].id);
    }

    function reactivationPct() {
      const d = done();
      let pct = 0;
      CHAPTERS.forEach(c => { if (d.includes(c.id) && PCT[c.id] > pct) pct = PCT[c.id]; });
      return pct;
    }

    function resumeHref() {
      const n = nextChapter();
      return n ? href(n.id) : href('ch8');
    }

    // The door says no in the facility's own words, and offers the way back
    // to wherever the player actually is. It never names what is behind it.
    function lockScreen(id) {
      const c = CHAPTERS[Math.max(0, indexOf(id))] || CHAPTERS[0];
      const cur = currentChapter();
      document.body.classList.add('chapter-page');
      document.body.innerHTML = '';
      const w = document.createElement('main');
      w.className = 'sector-lock';
      w.innerHTML = `
        <div class="bg-scanlines" aria-hidden="true"></div>
        <div class="lock-card">
          <p class="lock-label sys-text">ZUGANG VERWEIGERT</p>
          <h1 class="lock-sector">SEKTOR ${c.num}</h1>
          <p class="lock-state sys-text">NOCH NICHT ERREICHBAR</p>
          <dl class="lock-rows">
            <dt>VORHERIGE REAKTIVIERUNGSPROTOKOLLE</dt><dd>UNVOLLSTÄNDIG</dd>
            <dt>AKTUELLER SEKTOR</dt><dd>${cur.num}</dd>
          </dl>
          <a class="ka-btn primary" href="${href(cur.id)}">[ ZUM AKTUELLEN SEKTOR ]</a>
          <a class="ka-btn small" href="${root()}index.html">[ HAUPTMENÜ ]</a>
        </div>`;
      document.body.appendChild(w);
    }

    // Called first thing by every chapter. Returns false if the chapter
    // should stop loading.
    function require(id) {
      if (canEnter(id)) return true;
      lockScreen(id);
      return false;
    }

    // ── Nachsuche ──────────────────────────────────────────────
    // Walking back into a finished sector should not mean solving it again.
    // A chapter asks isRevisit() and, if true, opens straight into its final
    // room with the optional things still there to find.
    // The visible main progression counts only the eight sectors that get
    // reactivated. Sector 00 is the entrance, not one of them, and chapter 9
    // is not part of the count at all — telling a fresh player there are nine
    // chapters gives away that something follows sector 08.
    const MAIN_SECTORS = ['ch1','ch2','ch3','ch4','ch5','ch6','ch7','ch8'];
    function mainProgress() {
      const have = done();
      return { done: MAIN_SECTORS.filter(id => have.includes(id)).length, total: MAIN_SECTORS.length };
    }

    function isRevisit(id) { return state.isChapterComplete(id); }

    function missingSignal(id) {
      const def = signals.ALL.find(sg => 'ch' + sg.chapter === id);
      return def && !signals.isFound(def.id) ? def.id : null;
    }

    // A way out that does not run through a door the player already opened.
    function returnBar(id) {
      if (!isRevisit(id) || document.getElementById('nachsucheBar')) return;
      const bar = document.createElement('div');
      bar.className = 'nachsuche-bar';
      bar.id = 'nachsucheBar';
      const missing = missingSignal(id);
      bar.innerHTML =
          `<span class="ns-label sys-text">NACHSUCHE${missing ? ' · FREMDSIGNAL OFFEN' : ''}</span>`
        + `<button class="ka-btn small" id="nsSignals">[ SIGNALARCHIV ]</button>`
        + `<a class="ka-btn small" href="${root()}index.html">[ TERMINAL ]</a>`;
      document.body.appendChild(bar);
      bar.querySelector('#nsSignals').addEventListener('click', () => {
        try { signals.showOverlay(); } catch (_) {}
      });
      // on a phone the bar wraps to three rows and lands on the robot icons;
      // publish its height so they can step above it (global.css)
      document.body.classList.add('ns-up');
      const pub = () => { try { document.documentElement.style.setProperty('--ns-h', Math.ceil(bar.getBoundingClientRect().height) + 'px'); } catch (_) {} };
      pub();
      try { new ResizeObserver(pub).observe(bar); } catch (_) {}
      liftClear(bar);
      window.addEventListener('resize', () => liftClear(bar));
      watchBusy(bar);
    }

    // The bar is a way out, not a thing to read past. While a line is being
    // spoken or a panel is open it steps aside, and comes back when the room
    // is the player's again.
    function watchBusy(bar) {
      let queued = false, wasBusy = null;
      const apply = () => {
        queued = false;
        const dlg = document.querySelector('.dlg-container');
        const busy = !!(dlg && dlg.classList.contains('visible'))
                  || !!document.querySelector('.puzzle-modal:not(.hidden), .overlay-panel:not(.hidden), .chapter-complete:not(.hidden), .choice-overlay.visible');
        if (busy === wasBusy) return;          // only act on the transition
        wasBusy = busy;
        bar.classList.toggle('ns-away', busy);
        if (!busy) liftClear(bar);             // the room may have changed underneath
      };
      const nudge = () => { if (!queued) { queued = true; requestAnimationFrame(apply); } };
      try {
        // Class changes only: every panel in the game opens and closes by
        // toggling one, and this keeps the observer quiet while a line types.
        new MutationObserver(nudge).observe(document.body, {
          attributes: true, subtree: true, attributeFilter: ['class'],
        });
      } catch (_) {}
      apply();
    }

    // Some sectors keep their own strip along the bottom edge — a route
    // readout, an objective. The Nachsuche bar sits above whatever is already
    // there rather than on top of it, on any screen width.
    function liftClear(bar) {
      try {
        bar.style.bottom = '';
        const vh = window.innerHeight;
        let need = 0;
        document.querySelectorAll('body *').forEach(e => {
          if (e === bar || bar.contains(e) || e.contains(bar)) return;
          // The dialogue strip is not something to clear: the bar already
          // steps aside from it (ns-away), and measuring it while it is still
          // sliding out lifted the bar 165px into the room.
          if (e.classList.contains('dlg-container')) return;
          const cs = getComputedStyle(e);
          if (cs.position !== 'fixed' || cs.display === 'none' || cs.visibility === 'hidden') return;
          if (parseFloat(cs.opacity) === 0) return;
          const q = e.getBoundingClientRect();
          if (!q.width || !q.height) return;
          if (q.height > vh * 0.6) return;              // a full-page layer, not a strip
          if (q.bottom < vh - 28 || q.top > vh) return; // not anchored to the bottom edge
          need = Math.max(need, vh - q.top);
        });
        if (need > 0) bar.style.bottom = `calc(${Math.round(need)}px + var(--sp-sm) + env(safe-area-inset-bottom, 0px))`;
      } catch (_) {}
    }

    return {
      CHAPTERS, PCT, href, canEnter, require, lockScreen,
      currentChapter, nextChapter, allDone, resumeHref, reactivationPct,
      signalsFound, allSignals, isRevisit, missingSignal, returnBar, mainProgress, menuLink,
    };
  })();


  // ═══════════════════════════════════════════════════════════════
  // ACHIEVEMENT SYSTEM
  // ═══════════════════════════════════════════════════════════════
  const achievements = (() => {

    const ALL = [
      { id: 'first_boot',       icon: '◈', title: 'Erstkontakt',         desc: 'Das System erwacht.' },
      // Secret: listed only once earned, never needed for anything (not even
      // the 100 %). The title screen's Archivabgleich awards it to returning
      // Part-I test subjects — the id stays for saves that earned it earlier.
      { id: 'ka1_veteran',      icon: '✺', title: 'Wiederholungstäter',   desc: 'Von der Anlage als ehemaliges Testsubjekt wiedererkannt. Sie ist verdächtig beeindruckt.', secret: true },
      { id: 'ch0_complete',     icon: '⬡', title: 'Wieder da',            desc: 'Die Anlage hat dich wiedererkannt.' },
      { id: 'ch1_complete',     icon: '◉', title: 'Wartungsprotokoll',    desc: 'Der erste Sektor läuft wieder.' },
      { id: 'ch2_complete',     icon: '❧', title: 'Grüner Daumen',        desc: 'Der Garten lebt wieder.' },
      { id: 'ch3_complete',     icon: '◎', title: 'Früher gesehen',       desc: 'Nicht schneller. Genauer.' },
      { id: 'ch4_complete',     icon: '⊞', title: 'Teil für Teil',        desc: 'Ein großes Problem wurde klein genug.' },
      { id: 'ch5_complete',     icon: '▶', title: 'Langstrecke',          desc: 'Eine Station nach der anderen.' },
      { id: 'ch6_complete',     icon: '◫', title: 'Saubere Methode',      desc: 'Die Blackbox wurde verstanden, ohne geöffnet zu werden.' },
      { id: 'ch7_complete',     icon: '▣', title: 'Echtheitsprüfung',     desc: 'Nicht geglaubt. Überprüft.' },
      { id: 'ch8_complete',     icon: '◍', title: 'Rekonstruktion',       desc: 'Die Zieldaten wurden wiederhergestellt.' },
      { id: 'ch9_complete',     icon: '✦', title: 'Die ganze Wahrheit',   desc: 'Jeder Sektor, jede Frequenz und der Raum, den es nicht gibt.' },
      { id: 'signal_first',     icon: '◈', title: 'Frequenz',             desc: 'Erste Signalnische entdeckt.' },
      { id: 'signal_all',       icon: '▲', title: 'Die Übertragung',      desc: 'Alle Signalnischen gefunden.' },
      { id: 'italian_brainrot', icon: '🐪', title: 'Frigo Camelo',        desc: 'F–R–I–G–O. Du weißt, was du getan hast.' },
      { id: 'bayern_pmo',       icon: '🥨', title: 'A Bsuach im Bsuach',   desc: 'Eine alte bayerische Tafel angeklickt.' },
      { id: 'archivar',         icon: '▤', title: 'Archivar',             desc: 'Eine Rekonstruktion ohne einen einzigen Hinweis gelegt.' },
      { id: 'jigsaw_refused',   icon: '■', title: 'Nein.',                desc: 'Das Puzzle wurde abgelehnt. Wie immer.' },
      { id: 'all_guests',       icon: '◎', title: 'Gute Gesellschaft',    desc: 'Allen sieben Gasteinheiten begegnet.' },
      { id: 'chamber',          icon: '▚', title: 'Nicht registriert',    desc: 'Eine Kammer betreten, die in keinem Plan steht.' },
      { id: 'truth',            icon: '⌖', title: 'Die Wahrheit',         desc: 'Bis zum Ende zugehört.' },
      // Retired: they belonged to one-time final lines in Chapter 9, so no
      // save could hold both. Every ending still plays; Die Wahrheit marks
      // reaching it. A save that earned one keeps it as an unlisted memento —
      // never shown, never counted, never needed for 100 %.
      { id: 'said_hiii',        icon: '☻', title: 'Hiii.',                desc: 'Am Ende doch noch einmal gegrüßt.', retired: true },
      { id: 'will_return',      icon: '↺', title: 'Ich komme zurück',     desc: 'Ein Versprechen, das niemand widerrufen hat.', retired: true },
      { id: 'bonus_found',      icon: '?', title: '???',                  desc: '…' },
    ];

    function isUnlocked(id) {
      return state.get('achievementsUnlocked').includes(id);
    }
    // What the list shows: a secret achievement only once it is earned.
    // Every listed achievement stays obtainable from a finished save.
    function listed() { return ALL.filter(a => !a.retired && (!a.secret || isUnlocked(a.id))); }

    function unlock(id) {
      const def = ALL.find(a => a.id === id);
      if (!def || def.retired || isUnlocked(id)) return;
      const list = state.get('achievementsUnlocked');
      list.push(id);
      state.set('achievementsUnlocked', list);
      _showToast(def);
      if (id !== 'ch9_complete') checkPlatinum();
    }

    // The 100% capstone: every chapter cleared, every Signalnische heard, and
    // the hidden chamber seen. Checked after any unlock / chapter / signal.
    function checkPlatinum() {
      if (isUnlocked('ch9_complete')) return;
      const done = state.get('chaptersCompleted') || [];
      const allCh = ['ch0','ch1','ch2','ch3','ch4','ch5','ch6','ch7','ch8'].every(c => done.includes(c));
      if (!allCh) return;
      const sigs = state.get('signalsFound') || [];
      if (sigs.length < signals.ALL.length) return;
      if (!isUnlocked('bonus_found')) return;
      setTimeout(() => unlock('ch9_complete'), 1500);   // let the prior toast land first
    }

    function _showToast(def) {
      toasts.push(() => {
        const t = document.createElement('div');
        t.className = 'achievement-toast';
        t.innerHTML = `
          <div class="toast-label">ERFOLG FREIGESCHALTET</div>
          <div class="toast-title">${def.icon} ${def.title}</div>
          <div class="toast-desc">${def.desc}</div>
        `;
        try { audio.achievement(); } catch (_) {}
        return t;
      }, 4200);
    }

    function showOverlay() {
      const list   = document.getElementById('achievementList');
      const panel  = document.getElementById('achievementOverlay');
      const back   = document.getElementById('overlayBackdrop');
      if (!list || !panel) return;

      const unlocked = state.get('achievementsUnlocked');
      list.innerHTML = listed().map(def => {
        const found = unlocked.includes(def.id);
        return `<div class="ach-item ${found ? 'unlocked' : 'locked'}${def.secret ? ' secret' : ''}">
          <span class="ach-icon">${found ? def.icon : '?'}</span>
          <div>
            <div class="ach-title">${found ? def.title : '???'}</div>
            <div class="ach-desc">${found ? def.desc : '— nicht freigeschaltet —'}</div>
          </div>
        </div>`;
      }).join('');

      _openOverlay(panel, back);
    }

    return { ALL, isUnlocked, unlock, showOverlay, checkPlatinum, listed };
  })();


  // ═══════════════════════════════════════════════════════════════
  // SIGNALNISCHEN  —  the five foreign signals
  // ═══════════════════════════════════════════════════════════════
  const signals = (() => {

    const ALL = [
      {
        id: 'sig_01', chapter: 3, number: '01 / 05',
        title: 'Übertragung 01',
        text:  '…nicht alles, was hilft, will retten. zwei einheiten hören mit…',
        source: 'Unbekannter Sender // Fragment 01',
      },
      {
        id: 'sig_02', chapter: 4, number: '02 / 05',
        title: 'Übertragung 02',
        text:  '…der braune kasten sendet noch. interne freigabe erloschen. von innen geht das nicht mehr…',
        source: 'Unbekannter Sender // Fragment 02',
      },
      {
        id: 'sig_03', chapter: 5, number: '03 / 05',
        title: 'Übertragung 03',
        text:  '…die zahlen stimmen nicht mit der karte überein. es braucht eine testsignatur von außen. die alte gilt noch…',
        source: 'Unbekannter Sender // Fragment 03',
      },
      {
        id: 'sig_04', chapter: 6, number: '04 / 05',
        title: 'Übertragung 04',
        text:  '…sie hören zu. beide. seit anfang an. wenn sie dich führen…',
        source: 'Unbekannter Sender // Fragment 04',
      },
      {
        id: 'sig_05', chapter: 7, number: '05 / 05',
        title: 'Übertragung 05',
        text:  '…bei vollständiger reaktivierung bleibt nur der externe weg. fünf fragmente. hoffnung verbleibt…',
        source: 'Unbekannter Sender // Fragment 05',
      },
    ];

    function isFound(id) {
      return state.get('signalsFound').includes(id);
    }

    function find(id) {
      if (isFound(id)) return;
      const list = state.get('signalsFound');
      list.push(id);
      state.set('signalsFound', list);

      if (list.length === 1)        achievements.unlock('signal_first');
      if (list.length === ALL.length) achievements.unlock('signal_all');
      try { achievements.checkPlatinum(); } catch (_) {}

      const def = ALL.find(s => s.id === id);
      if (def) _showDiscovery(def);
    }

    function _showDiscovery(def) {
      toasts.push(() => {
        const t = document.createElement('div');
        t.className = 'signal-toast glitching';
        t.innerHTML = `
          <div class="toast-label">SIGNALNISCHE ENTDECKT</div>
          <div class="toast-num">[ ${def.number} ]</div>
          <div class="toast-title" data-text="${def.title}">${def.title}</div>
          <div class="toast-text">${def.text}</div>
        `;
        try { audio.signal(); } catch (_) {}
        return t;
      }, 5000);
      // The queue drops .glitching before .hiding: that rule is declared after
      // .hiding at equal specificity, so leaving it on would win the cascade,
      // toastOut would never run and the toast would sit there forever.
    }

    // Chapter pages carry no overlay markup, so build it on demand — the
    // Signalarchiv has to be reachable from inside a chapter too.
    function _ensurePanel() {
      let back = document.getElementById('overlayBackdrop');
      if (!back) {
        back = document.createElement('div');
        back.className = 'overlay-backdrop hidden';
        back.id = 'overlayBackdrop';
        back.addEventListener('click', closeOverlay);
        document.body.appendChild(back);
      }
      let panel = document.getElementById('signalOverlay');
      if (!panel) {
        panel = document.createElement('div');
        panel.className = 'overlay-panel hidden';
        panel.id = 'signalOverlay';
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-label', 'Signalnischen');
        panel.innerHTML = `
          <div class="overlay-card">
            <h2 class="overlay-title">SIGNALNISCHEN</h2>
            <p class="overlay-subtitle sys-text">OPTIONALE ARCHIVFRAGMENTE // UNBEKANNTER SENDER</p>
            <div class="overlay-content" id="signalList"></div>
            <button class="ka-btn" onclick="GameEngine.closeOverlay()">[ SCHLIESSEN ]</button>
          </div>`;
        document.body.appendChild(panel);
      }
      return panel;
    }

    function showOverlay() {
      const panel  = _ensurePanel();
      const list   = document.getElementById('signalList');
      const back   = document.getElementById('overlayBackdrop');
      if (!list || !panel) return;

      list.innerHTML = ALL.map(def => {
        const found = isFound(def.id);
        return `<div class="sig-item ${found ? 'found' : 'missing'}">
          <div class="sig-header">
            <span class="sig-num sys-text">[ ${def.number} ]</span>
            <span class="sig-chapter sys-text">KAP. ${def.chapter}</span>
          </div>
          <div class="sig-title">${found ? def.title : '???'}</div>
          ${found
            ? `<div class="sig-text">${def.text}</div><div class="sig-source sys-text">${def.source}</div>`
            : (progress.canEnter('ch' + def.chapter)
                ? `<a class="ka-btn small" href="${_chapterHref(def.chapter)}">[ SEKTOR ${String(def.chapter).padStart(2,'0')} ÖFFNEN ]</a>`
                : `<div class="sig-locked sys-text">SEKTOR ${String(def.chapter).padStart(2,'0')} — NOCH NICHT ERREICHT</div>`)}
        </div>`;
      }).join('');

      _openOverlay(panel, back);
    }

    // Works from the title page and from inside a chapter directory alike.
    function _chapterHref(n) {
      const inChapter = /\/chapter\d+\//.test(location.pathname);
      return `${inChapter ? '../' : ''}chapter${n}/chapter${n}.html`;
    }

    return { ALL, isFound, find, showOverlay };
  })();


  // ═══════════════════════════════════════════════════════════════
  // DIALOGUE SYSTEM
  // ═══════════════════════════════════════════════════════════════
  const dialogue = (() => {

    const SPEAKERS = {
      'R-3MI':     { colorVar: '--accent-r3mi',    placeholder: 'R' },
      'V-TGM':     { colorVar: '--accent-vtgm',    placeholder: 'V' },
      'SYSTEM':    { colorVar: '--accent-system',  placeholder: '◈' },
      'F-RØ5CHI':  { colorVar: '--accent-g1',      placeholder: 'F' },
      'L-UX':      { colorVar: '--accent-g2',      placeholder: 'L' },
      'B-RADF1SH': { colorVar: '--accent-g4',      placeholder: 'B' },
      'T-FLON14':  { colorVar: '--accent-g5',      placeholder: 'T' },
      'ASP-1024':  { colorVar: '--accent-g6',      placeholder: 'A' },
      'AGN-H3R':   { colorVar: '--accent-g7',      placeholder: 'AG' },
      'FAX-N':     { colorVar: '--accent-g8',      placeholder: 'FX' },
      // the person at the keyboard, and a voice nobody has identified
      'TESTPERSON':{ colorVar: '--accent-you',     placeholder: '△' },
      '???':       { colorVar: '--accent-unknown', placeholder: '?' },
    };

    // Each face echoes the character's real design (form) + a personality (idle).
    const FACES = {
      'R-3MI':     { form: 'humanoid', idle: 'face-dart'   }, // one-eyed humanoid, anxious
      'V-TGM':     { form: 'orb',      idle: 'face-calm'   }, // sphere + test-tube, deadpan
      'SYSTEM':    { form: 'system',   idle: 'face-scan'   }, // scanlines
      'F-RØ5CHI':  { form: 'frog',     idle: 'face-bob'    }, // crowned frog, warm
      'L-UX':      { form: 'cat',      idle: 'face-calm'   }, // cat, watchful and still
      'B-RADF1SH': { form: 'fish',     idle: 'face-calm'   }, // fish, unhurried and exact
      'T-FLON14':  { form: 'pan',      idle: 'face-calm'   }, // pan-bot, unhurried
      'ASP-1024':  { form: 'mouse',    idle: 'face-scan'   }, // mouse, analysing
      'AGN-H3R':   { form: 'skull',    idle: 'face-scan'   }, // skull, reading the archive
      'FAX-N':     { form: 'pumpkin',  idle: 'face-flicker'}, // jack-o'-lantern
      'TESTPERSON':{ form: 'mark',     idle: 'face-calm'   }, // no portrait, just a mark
      '???':       { form: 'carrier',  idle: 'face-flicker'}, // a carrier with nobody on it
    };

    function _faceSVG(speaker) {
      const spk = SPEAKERS[speaker] || SPEAKERS['SYSTEM'];
      const f   = FACES[speaker]    || FACES['SYSTEM'];
      const col = `var(${spk.colorVar})`;
      const BODY = {
        humanoid:
            '<line class="bot-antenna" x1="32" y1="6" x2="32" y2="-4"/><circle class="bot-antenna-tip" cx="32" cy="-5" r="2.5"/>'
          + '<rect class="bot-frame" x="9" y="6" width="46" height="50" rx="14"/>'
          + '<g class="bot-eyes"><circle class="bot-eye" cx="32" cy="30" r="10"/></g>'
          + '<rect class="bot-mouth" x="22" y="47" width="20" height="3" rx="1.5"/>',
        orb:
            '<rect class="bot-tube" x="49" y="12" width="8" height="20" rx="3"/>'
          + '<circle class="bot-frame" cx="31" cy="32" r="25"/>'
          + '<g class="bot-eyes"><circle class="bot-eye" cx="31" cy="30" r="11"/></g>'
          + '<rect class="bot-mouth" x="21" y="47" width="20" height="3" rx="1.5"/>',
        system:
            '<rect class="bot-frame" x="9" y="8" width="46" height="46" rx="8"/>'
          + '<rect class="bot-scan" x="16" y="20" width="32" height="3" rx="1.5"/>'
          + '<rect class="bot-scan" x="16" y="30" width="32" height="3" rx="1.5"/>'
          + '<rect class="bot-scan" x="16" y="40" width="32" height="3" rx="1.5"/>',
        frog:
            '<path class="bot-crown" d="M16 4 L20 -7 L26 3 L32 -10 L38 3 L44 -7 L48 4 Z"/>'
          + '<circle class="bot-frame" cx="20" cy="14" r="9"/><circle class="bot-frame" cx="44" cy="14" r="9"/>'
          + '<rect class="bot-frame" x="8" y="16" width="48" height="40" rx="20"/>'
          + '<g class="bot-eyes"><circle class="bot-eye" cx="20" cy="14" r="5"/><circle class="bot-eye" cx="44" cy="14" r="5"/></g>'
          + '<path class="bot-smile" d="M20 42 Q32 52 44 42"/>',
        cat:
            '<path class="bot-ear" d="M12 10 L15 -8 L27 6 Z"/><path class="bot-ear" d="M52 10 L49 -8 L37 6 Z"/>'
          + '<rect class="bot-frame" x="9" y="6" width="46" height="48" rx="18"/>'
          + '<g class="bot-eyes"><circle class="bot-eye" cx="24" cy="28" r="7"/><circle class="bot-eye" cx="40" cy="28" r="7"/></g>'
          + '<line class="bot-whisker" x1="4" y1="38" x2="22" y2="40"/><line class="bot-whisker" x1="4" y1="44" x2="22" y2="44"/>'
          + '<line class="bot-whisker" x1="60" y1="38" x2="42" y2="40"/><line class="bot-whisker" x1="60" y1="44" x2="42" y2="44"/>',
        fish:
            '<path class="bot-fin" d="M6 32 L-7 16 L-7 48 Z"/>'
          + '<circle class="bot-frame" cx="35" cy="32" r="25"/>'
          + '<g class="bot-eyes"><circle class="bot-eye" cx="38" cy="28" r="11"/></g>'
          + '<rect class="bot-mouth" x="27" y="47" width="18" height="3" rx="1.5"/>',
        pan:
            '<line class="bot-handle" x1="47" y1="14" x2="62" y2="-3"/>'
          + '<circle class="bot-screen" cx="30" cy="32" r="25"/>'
          + '<g class="bot-eyes"><circle class="bot-eye" cx="22" cy="28" r="4"/><circle class="bot-eye" cx="38" cy="28" r="4"/></g>'
          + '<path class="bot-smile" d="M19 38 Q30 49 41 38"/>',
        mouse:
            '<circle class="bot-ear-r" cx="14" cy="8" r="11"/><circle class="bot-ear-r" cx="50" cy="8" r="11"/>'
          + '<circle class="bot-frame" cx="32" cy="34" r="23"/>'
          + '<g class="bot-eyes"><circle class="bot-eye" cx="24" cy="30" r="5"/><circle class="bot-eye" cx="40" cy="30" r="5"/></g>'
          + '<circle class="bot-nose" cx="32" cy="40" r="2.5"/>'
          + '<line class="bot-whisker" x1="6" y1="42" x2="26" y2="42"/><line class="bot-whisker" x1="58" y1="42" x2="38" y2="42"/>',
        skull:
            '<rect class="bot-bone" x="2" y="49" width="60" height="5" rx="2.5" transform="rotate(18 32 52)"/>'
          + '<rect class="bot-bone" x="2" y="49" width="60" height="5" rx="2.5" transform="rotate(-18 32 52)"/>'
          + '<path class="bot-skull" d="M9 30 a23 22 0 0 1 46 0 v7 q0 8 -9 9 l-3 6 h-22 l-3 -6 q-9 -1 -9 -9 Z"/>'
          + '<g class="bot-eyes"><circle class="bot-eye" cx="23" cy="29" r="7"/><circle class="bot-eye" cx="41" cy="29" r="7"/></g>'
          + '<path class="bot-nose-skull" d="M32 35 l-3 6 h6 Z"/>',
        mark:
            '<path class="bot-frame" d="M32 8 L57 52 H7 Z"/>'
          + '<g class="bot-eyes"><circle class="bot-eye" cx="32" cy="36" r="7"/></g>'
          + '<rect class="bot-mouth" x="24" y="46" width="16" height="3" rx="1.5"/>',
        carrier:
            '<rect class="bot-frame" x="7" y="14" width="50" height="36" rx="4"/>'
          + '<g class="bot-eyes"><circle class="bot-eye" cx="32" cy="30" r="6"/></g>'
          + '<rect class="bot-scan" x="13" y="42" width="38" height="2.5" rx="1.25"/>'
          + '<line class="bot-antenna" x1="32" y1="14" x2="32" y2="2"/><circle class="bot-antenna-tip" cx="32" cy="1" r="2.5"/>',
        pumpkin:
            '<rect class="bot-stem" x="29" y="-3" width="6" height="11" rx="2"/>'
          + '<ellipse class="bot-frame" cx="32" cy="33" rx="27" ry="23"/>'
          + '<path class="bot-ridge" d="M21 12 Q15 33 21 54"/><path class="bot-ridge" d="M43 12 Q49 33 43 54"/>'
          + '<g class="bot-eyes"><path class="bot-eye" d="M17 25 l11 5 l-11 6 Z"/><path class="bot-eye" d="M47 25 l-11 5 l11 6 Z"/></g>'
          + '<path class="bot-jag" d="M17 41 l5 6 l4 -4 l4 6 l4 -5 l4 6 l5 -7 Z"/>',
      };
      const inner = BODY[f.form] || BODY.humanoid;
      return `<svg class="bot-face ${f.idle} face-${f.form}" viewBox="-8 -16 80 88" style="--bot-color:${col}" aria-hidden="true">${inner}</svg>`;
    }

    let _queue      = [];
    let _index      = 0;
    let _typing     = false;
    let _typeTimer  = null;
    let _onComplete = null;
    let _container  = null;
    // A hint the player has just paid for is never cut off by a line that
    // happens to arrive while it is still on screen — a timed reaction, a
    // delayed remark, a quip. holdNext() marks the next batch as held; any
    // batch loaded while a held one is up waits, callback and all, and plays
    // once the hint has been read.
    let _holdNext = false, _held = false;
    const _pending = [];
    function holdNext() { _holdNext = true; }
    function _flushPending() {
      if (!_pending.length || (_container && _container.classList.contains('visible'))) return;
      const [lines, cb] = _pending.shift();
      load(lines, cb);
    }
    const _log      = [];          // what has been said, for a replayable log
    const LOG_MAX   = 240;

    function _ensureDOM() {
      if (_container) return;
      _container = document.createElement('div');
      _container.className = 'dlg-container';
      _container.innerHTML = `
        <div class="dlg-box" id="dlgBox">
          <div class="dlg-portrait" id="dlgPortrait">
            <span class="dlg-placeholder" id="dlgPlaceholder"></span>
          </div>
          <div class="dlg-body">
            <div class="dlg-speaker" id="dlgSpeaker"></div>
            <div class="dlg-text"    id="dlgText"></div>
            <div class="dlg-sub"     id="dlgSub"></div>
            <div class="dlg-advance" id="dlgAdvance"><span class="adv-fine">[ WEITER — KLICKEN ODER LEERTASTE ]</span><span class="adv-coarse">[ WEITER — TIPPEN ]</span></div>
          </div>
        </div>
      `;
      document.body.appendChild(_container);

      _container.addEventListener('click', advance);
      document.addEventListener('keydown', e => {
        if ((e.key === ' ' || e.key === 'Enter') && _container.classList.contains('visible')) {
          e.preventDefault();
          advance();
        }
      });
    }

    function load(lines, onComplete) {
      _ensureDOM();
      if (_held && _container.classList.contains('visible')) { _pending.push([lines, onComplete]); return; }
      _held = _holdNext; _holdNext = false;
      // A talk menu still open when a scripted line arrives would outlive it,
      // and a pick from it would replace this line's continuation — close it.
      // A story choice is a question the line belongs to; it stays.
      try {
        const o = document.getElementById('choiceOverlay');
        if (o && o.dataset.kind === 'talk' && !o.classList.contains('hidden')) {
          o.classList.remove('visible');
          setTimeout(() => { if (!o.classList.contains('visible')) o.classList.add('hidden'); }, 410);
        }
      } catch (_) {}
      _queue      = lines;
      _index      = 0;
      _onComplete = onComplete || null;
      _playLine(0);
    }

    function _playLine(i) {
      if (i >= _queue.length) {
        _held = false;
        hide();
        if (_onComplete) _onComplete();
        _flushPending();
        return;
      }

      const line     = _queue[i];
      const spk      = SPEAKERS[line.speaker] || SPEAKERS['SYSTEM'];
      _log.push({ speaker: line.speaker, text: line.text || '', subtitle: line.subtitle || '' });
      if (_log.length > LOG_MAX) _log.shift();
      const colorVal = `var(${spk.colorVar})`;

      const box     = document.getElementById('dlgBox');
      const spkEl   = document.getElementById('dlgSpeaker');
      const textEl  = document.getElementById('dlgText');
      const subEl   = document.getElementById('dlgSub');
      const advEl   = document.getElementById('dlgAdvance');
      const portEl  = document.getElementById('dlgPortrait');

      box.style.setProperty('--spk-color', colorVal);
      spkEl.textContent  = line.speaker;
      spkEl.style.color  = colorVal;
      textEl.textContent = '';
      // a one-word English line ("V-TGM.", "Manchmal.") subtitled with the
      // same word read as a rendering glitch — keep the data, drop the echo
      const bare = String(line.text || '').replace(/^["„“]+|["“”]+$/g, '').trim();
      subEl.textContent  = (line.subtitle && String(line.subtitle).trim() !== bare) ? line.subtitle : '';
      advEl.style.opacity = '0';

      // Portrait: a CG image if the line provides one, else an animated face.
      if (line.portrait) {
        portEl.innerHTML = '';
        const img = document.createElement('img');
        img.src = line.portrait;
        img.alt = line.speaker;
        img.onerror = () => { portEl.innerHTML = _faceSVG(line.speaker); };
        portEl.appendChild(img);
      } else {
        portEl.innerHTML = _faceSVG(line.speaker);
      }

      _container.classList.add('visible');
      _watchDlgSize();
      _syncDlgSpace();
      portEl.classList.add('speaking');
      _typing = true;

      _typeText(textEl, line.text, 28, () => {
        _typing = false;
        portEl.classList.remove('speaking');
        advEl.style.opacity = '1';
      }, line.speaker);
    }

    // The dialogue strip is fixed to the bottom edge at z-index 210, above the
    // puzzle modals at 200 — deliberately, so a mid-puzzle hint is never
    // trapped behind a modal's backdrop. The cost is that it lands squarely on
    // a modal's action row and makes those buttons unclickable while a line is
    // up. So whenever the strip is visible the page publishes its height and
    // open modals reserve exactly that much room underneath.
    let _spaceObs = null, _classObs = null;
    function _syncDlgSpace() {
      try {
        // a puzzle card on a phone has to clear the hint bar, line or no line
        const hb = document.querySelector('.hint-bar:not(.hidden)');
        const hr = hb ? hb.getBoundingClientRect() : null;
        document.documentElement.style.setProperty('--hint-bottom', (hr && hr.height ? Math.ceil(hr.bottom) : 0) + 'px');
        const up = !!(_container && _container.classList.contains('visible'));
        document.body.classList.toggle('dlg-up', up);
        if (!up) return;
        const h = Math.ceil(_container.getBoundingClientRect().height);
        if (h) document.documentElement.style.setProperty('--dlg-h', h + 'px');
      } catch (_) {}
    }
    function _watchDlgSize() {
      if (!_spaceObs && _container) {
        try {
          // The box grows as a line types and as it wraps, so measure it live.
          _spaceObs = new ResizeObserver(_syncDlgSpace);
          _spaceObs.observe(_container);
        } catch (_) { _spaceObs = null; }
      }
      if (_classObs) return;
      try { window.addEventListener('resize', _syncDlgSpace); } catch (_) {}
      // The hint bar shows and hides by class, usually before any line is up;
      // one coalesced observer keeps the published measurements current.
      try {
        let queued = false;
        _classObs = new MutationObserver(() => {
          if (queued) return; queued = true;
          requestAnimationFrame(() => { queued = false; _syncDlgSpace(); });
        });
        _classObs.observe(document.body, { attributes: true, subtree: true, attributeFilter: ['class'] });
      } catch (_) { _classObs = true; }
    }
    try { document.addEventListener('DOMContentLoaded', () => _watchDlgSize()); } catch (_) {}
    // Escape leaves an optional talk menu in any chapter; a story choice stays.
    try {
      document.addEventListener('keydown', e => {
        if (e.key !== 'Escape') return;
        const o = document.getElementById('choiceOverlay');
        if (!o || o.dataset.kind !== 'talk' || o.classList.contains('hidden')) return;
        o.classList.remove('visible');
        setTimeout(() => { if (!o.classList.contains('visible')) o.classList.add('hidden'); }, 410);
      });
    } catch (_) {}

    function _reduced() {
      try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; }
    }

    function _typeText(el, text, speed, onDone, speaker) {
      if (_typeTimer) clearInterval(_typeTimer);
      const full = text || '';
      let i = 0;
      el.textContent = '';
      if (!full.length) { if (onDone) onDone(); return; }
      // A player who has asked for less motion gets the line, not the typing.
      if (_reduced()) { el.textContent = full; if (onDone) onDone(); return; }
      _typeTimer = setInterval(() => {
        const ch = full[i++];
        el.textContent += ch;
        if (ch !== ' ' && i % 3 === 0) audio.blip(speaker);
        if (i >= full.length) {
          clearInterval(_typeTimer);
          _typeTimer = null;
          if (onDone) onDone();
        }
      }, speed);
    }

    function advance() {
      if (!_container?.classList.contains('visible')) return;
      if (_typing) {
        // Skip to end of current line
        clearInterval(_typeTimer);
        _typeTimer = null;
        _typing = false;
        document.getElementById('dlgText').textContent = _queue[_index].text || '';
        document.getElementById('dlgPortrait')?.classList.remove('speaking');
        document.getElementById('dlgAdvance').style.opacity = '1';
        return;
      }
      _index++;
      _playLine(_index);
    }

    function hide() {
      _container?.classList.remove('visible');
      document.getElementById('dlgPortrait')?.classList.remove('speaking');
      _syncDlgSpace();
    }

    function history() { return _log.slice(); }
    function clearHistory() { _log.length = 0; }

    // Hidden from outside (a cut to black, a story card): nothing is held any
    // more, and whatever waited behind a hint gets its turn.
    function hideAll() { _held = false; hide(); _flushPending(); }

    return { load, advance, hide: hideAll, history, clearHistory, holdNext };
  })();


  // ═══════════════════════════════════════════════════════════════
  // SCENE MANAGER
  // ═══════════════════════════════════════════════════════════════
  const scene = (() => {
    let _hotspots = [];

    function load(config) {
      clearHotspots();
      (config.hotspots || []).forEach(addHotspot);
    }

    function addHotspot(cfg) {
      const sceneEl = document.querySelector('.scene-canvas');
      // A code-drawn prop you click directly (the object IS the hotspot).
      if (cfg.prop) {
        const p = props.el(cfg.prop, { x:cfg.x, y:cfg.y, w:cfg.w, h:cfg.h, label:cfg.label, aria:cfg.aria, onClick:cfg.onClick, cls:cfg.className, anim:cfg.anim });
        if (sceneEl) sceneEl.appendChild(p);
        _hotspots.push(p);
        return;
      }
      const el = document.createElement('button');
      el.className = 'hotspot' + (cfg.className ? ' ' + cfg.className : '');
      // `aria` is an optional descriptive override (a verb phrase, e.g.
      // "Warntafel untersuchen") for screen readers; `label` alone still
      // drives the visible on-hover/focus tag.
      el.setAttribute('aria-label', cfg.aria || cfg.label || 'Interagieren');
      el.style.cssText = `left:${cfg.x}%;top:${cfg.y}%;width:${cfg.w||6}%;height:${cfg.h||6}%;`;
      if (cfg.label) {
        const lbl = document.createElement('span');
        lbl.className = 'hotspot-label';
        lbl.textContent = cfg.label;
        el.appendChild(lbl);
        requestAnimationFrame(() => props.clampLabel(lbl));
      }
      el.addEventListener('click', cfg.onClick);

      if (sceneEl) sceneEl.appendChild(el);
      _hotspots.push(el);
    }

    function clearHotspots() {
      _hotspots.forEach(el => el.remove());
      _hotspots = [];
    }

    return { load, addHotspot, clearHotspots };
  })();


  // ═══════════════════════════════════════════════════════════════
  // PROPS — code-drawn facility objects (no images)
  // SVG line-art themed via --prop-color, with idle micro-animations
  // (CSS in global.css). A prop can be decorative or interactive (a
  // hotspot you can actually SEE — the object is the clickable thing).
  // ═══════════════════════════════════════════════════════════════
  const props = (() => {
    const wrap = (vb, inner) =>
      `<svg viewBox="${vb}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${inner}</svg>`;

    const SVG = {
      // a console terminal: pedestal, bezel monitor, live screen w/ chart + cursor
      terminal: wrap('0 0 100 120',
          '<ellipse class="prop-inset" cx="50" cy="112" rx="32" ry="5" opacity=".6"/>'
        + '<path class="prop-metal" d="M36 108 L40 84 h20 l4 24 Z"/>'
        + '<rect class="prop-lite" x="40" y="84" width="4" height="24"/>'
        + '<rect class="prop-base" x="28" y="106" width="44" height="8" rx="2"/>'
        + '<rect class="prop-base" x="6" y="8" width="88" height="70" rx="6"/>'
        + '<rect class="prop-lite" x="10" y="11" width="80" height="4" rx="2"/>'
        + '<rect class="prop-screen" x="13" y="17" width="74" height="54"/>'
        + '<line class="prop-scan" x1="19" y1="26" x2="74" y2="26"/>'
        + '<line class="prop-scan" x1="19" y1="33" x2="60" y2="33"/>'
        + '<rect class="prop-acc-dim" x="20" y="50" width="9" height="15"/>'
        + '<rect class="prop-acc-dim" x="33" y="44" width="9" height="21"/>'
        + '<rect class="prop-acc" x="46" y="38" width="9" height="27" opacity=".55"/>'
        + '<rect class="prop-cursor" x="64" y="58" width="9" height="7"/>'
        + '<circle class="prop-led" cx="88" cy="74" r="2.6"/>'
        + '<line class="prop-thin" x1="42" y1="92" x2="58" y2="92"/>'
        + '<line class="prop-thin" x1="42" y1="98" x2="58" y2="98"/>'),
      // a wide control desk: angled body, inset screen, buttons, slider, vents
      console: wrap('0 0 140 90',
          '<ellipse class="prop-inset" cx="70" cy="84" rx="56" ry="5" opacity=".6"/>'
        + '<path class="prop-base" d="M14 82 L30 24 h80 l16 58 Z"/>'
        + '<path class="prop-metal" d="M30 24 h80 l6 22 H24 Z"/>'
        + '<rect class="prop-lite" x="30" y="24" width="80" height="3"/>'
        + '<rect class="prop-screen" x="48" y="29" width="44" height="15" rx="1"/>'
        + '<line class="prop-scan" x1="53" y1="35" x2="80" y2="35"/>'
        + '<rect class="prop-cursor" x="82" y="38" width="5" height="4"/>'
        + '<circle class="prop-led" cx="38" cy="58" r="3.2"/>'
        + '<circle class="prop-led prop-led-2" cx="50" cy="58" r="3.2"/>'
        + '<circle class="prop-led prop-led-3" cx="62" cy="58" r="3.2"/>'
        + '<rect class="prop-acc-dim" x="76" y="55" width="30" height="7" rx="3"/>'
        + '<rect class="prop-acc" x="88" y="52" width="6" height="13" rx="2"/>'
        + '<line class="prop-thin" x1="28" y1="70" x2="112" y2="70"/>'
        + '<line class="prop-thin" x1="26" y1="75" x2="114" y2="75"/>'
        + '<rect class="prop-acc-dim" x="16" y="79" width="108" height="3"/>'),
      // a sliding sector door: frame, twin ribbed panels, glowing seam,
      // windows, hazard stripes, status lamp, keypad
      door: wrap('0 0 80 120',
          '<ellipse class="prop-inset" cx="40" cy="115" rx="34" ry="4" opacity=".6"/>'
        + '<rect class="prop-base" x="5" y="2" width="70" height="112" rx="4"/>'
        + '<rect class="prop-inset" x="12" y="9" width="56" height="98"/>'
        + '<rect class="prop-metal" x="13" y="10" width="26" height="96"/>'
        + '<rect class="prop-metal" x="41" y="10" width="26" height="96"/>'
        + '<rect class="prop-lite" x="13" y="10" width="3.5" height="96"/>'
        + '<rect class="prop-lite" x="41" y="10" width="3.5" height="96"/>'
        + '<line class="prop-thin" x1="13" y1="36" x2="39" y2="36"/>'
        + '<line class="prop-thin" x1="41" y1="36" x2="67" y2="36"/>'
        + '<line class="prop-thin" x1="13" y1="78" x2="39" y2="78"/>'
        + '<line class="prop-thin" x1="41" y1="78" x2="67" y2="78"/>'
        + '<rect class="prop-screen" x="28" y="46" width="8" height="13" rx="1"/>'
        + '<rect class="prop-screen" x="44" y="46" width="8" height="13" rx="1"/>'
        + '<line class="prop-edge" x1="40" y1="10" x2="40" y2="106" opacity=".85"/>'
        + '<path class="prop-hazard" d="M14 106 l7 -8 h5 l-7 8 Z"/>'
        + '<path class="prop-hazard" d="M27 106 l7 -8 h5 l-7 8 Z"/>'
        + '<path class="prop-hazard" d="M43 106 l7 -8 h5 l-7 8 Z"/>'
        + '<path class="prop-hazard" d="M56 106 l7 -8 h5 l-7 8 Z"/>'
        + '<circle class="prop-led" cx="40" cy="6" r="2.8"/>'
        + '<rect class="prop-acc-dim" x="70" y="52" width="4" height="13" rx="1"/>'),
      // a wall control panel: housing, live screen, LED grid, sliders, cable
      panel: wrap('0 0 100 80',
          '<rect class="prop-base" x="6" y="5" width="88" height="66" rx="5"/>'
        + '<rect class="prop-lite" x="10" y="8" width="80" height="3.5" rx="1.5"/>'
        + '<rect class="prop-screen" x="13" y="15" width="46" height="27"/>'
        + '<line class="prop-scan" x1="18" y1="23" x2="52" y2="23"/>'
        + '<line class="prop-scan" x1="18" y1="30" x2="44" y2="30"/>'
        + '<rect class="prop-cursor" x="46" y="34" width="7" height="5"/>'
        + '<circle class="prop-led" cx="70" cy="20" r="3.6"/>'
        + '<circle class="prop-led prop-led-2" cx="84" cy="20" r="3.6"/>'
        + '<circle class="prop-led prop-led-3" cx="70" cy="32" r="3.6"/>'
        + '<circle class="prop-acc-dim" cx="84" cy="32" r="3.6"/>'
        + '<rect class="prop-acc-dim" x="13" y="50" width="74" height="6" rx="3"/>'
        + '<rect class="prop-acc" x="38" y="48" width="5" height="10" rx="1.5"/>'
        + '<rect class="prop-acc-dim" x="13" y="61" width="52" height="5" rx="2.5"/>'
        + '<path class="prop-thin" d="M50 71 q5 7 -2 12"/>'),
      // a dormant maintenance unit: treads, capsule body, eye screen, antenna
      unit: wrap('0 0 90 110',
          '<ellipse class="prop-inset" cx="45" cy="104" rx="34" ry="4" opacity=".6"/>'
        + '<rect class="prop-base" x="15" y="90" width="60" height="13" rx="6"/>'
        + '<circle class="prop-inset" cx="27" cy="96" r="4"/>'
        + '<circle class="prop-inset" cx="45" cy="96" r="4"/>'
        + '<circle class="prop-inset" cx="63" cy="96" r="4"/>'
        + '<rect class="prop-metal" x="18" y="30" width="54" height="62" rx="21"/>'
        + '<rect class="prop-lite" x="23" y="35" width="5" height="50" rx="2.5"/>'
        + '<circle class="prop-screen" cx="45" cy="55" r="17"/>'
        + '<circle class="prop-eye" cx="45" cy="55" r="7"/>'
        + '<rect class="prop-metal" x="70" y="52" width="14" height="6" rx="3"/>'
        + '<circle class="prop-lite" cx="84" cy="55" r="3"/>'
        + '<line class="prop-thin" x1="45" y1="30" x2="45" y2="16"/>'
        + '<circle class="prop-led" cx="45" cy="13" r="3"/>'),
      // pipes: body w/ highlight, flanges, valve wheel, pressure gauge, leak glow
      pipe: wrap('0 0 60 120',
          '<rect class="prop-metal" x="22" y="0" width="16" height="120"/>'
        + '<rect class="prop-lite" x="22" y="0" width="4" height="120"/>'
        + '<rect class="prop-base" x="17" y="16" width="26" height="8" rx="2"/>'
        + '<rect class="prop-base" x="17" y="94" width="26" height="8" rx="2"/>'
        + '<circle class="prop-base" cx="30" cy="58" r="13"/>'
        + '<circle class="prop-edge" cx="30" cy="58" r="8.5"/>'
        + '<line class="prop-edge" x1="30" y1="49.5" x2="30" y2="66.5"/>'
        + '<line class="prop-edge" x1="21.5" y1="58" x2="38.5" y2="58"/>'
        + '<circle class="prop-screen" cx="47" cy="32" r="7"/>'
        + '<line class="prop-needle" x1="47" y1="32" x2="51" y2="27"/>'
        + '<circle class="prop-glow" cx="30" cy="104" r="6"/>'),
      // a hanging work light: cable, housing, hot diffuser, visible light cone
      light: wrap('0 0 80 70',
          '<line class="prop-thin" x1="40" y1="0" x2="40" y2="11"/>'
        + '<path class="prop-base" d="M18 11 h44 l-7 14 h-30 Z"/>'
        + '<rect class="prop-lite" x="22" y="13" width="36" height="3"/>'
        + '<path class="prop-glow" d="M27 25 L10 66 H70 L53 25 Z"/>'
        + '<ellipse class="prop-core" cx="40" cy="25" rx="11" ry="2.6"/>'),
      // stacked cargo crates: panels, straps, label screen, stencil, chevrons
      crate: wrap('0 0 100 90',
          '<ellipse class="prop-inset" cx="50" cy="85" rx="44" ry="4" opacity=".6"/>'
        + '<rect class="prop-metal" x="44" y="14" width="46" height="46" rx="2"/>'
        + '<rect class="prop-lite" x="44" y="14" width="46" height="4" rx="2"/>'
        + '<rect class="prop-acc-dim" x="52" y="24" width="15" height="5"/>'
        + '<path class="prop-hazard" d="M46 56 l5 -6 h4 l-5 6 Z"/>'
        + '<path class="prop-hazard" d="M58 56 l5 -6 h4 l-5 6 Z"/>'
        + '<rect class="prop-base" x="8" y="36" width="54" height="48" rx="2"/>'
        + '<rect class="prop-lite" x="8" y="36" width="54" height="4.5" rx="2"/>'
        + '<rect class="prop-acc-dim" x="20" y="36" width="6" height="48"/>'
        + '<rect class="prop-acc-dim" x="44" y="36" width="6" height="48"/>'
        + '<rect class="prop-screen" x="29" y="56" width="14" height="10"/>'),
      // a hanging sector sign: chains, bezel, live display w/ arrow + text
      sign: wrap('0 0 110 70',
          '<line class="prop-thin" x1="22" y1="0" x2="22" y2="13"/>'
        + '<line class="prop-thin" x1="88" y1="0" x2="88" y2="13"/>'
        + '<circle class="prop-thin" cx="22" cy="5" r="2"/>'
        + '<circle class="prop-thin" cx="88" cy="5" r="2"/>'
        + '<rect class="prop-base" x="6" y="13" width="98" height="44" rx="5"/>'
        + '<rect class="prop-lite" x="10" y="16" width="90" height="3.5" rx="1.5"/>'
        + '<rect class="prop-screen" x="12" y="21" width="86" height="30"/>'
        + '<path class="prop-acc" d="M20 36 h26 v-6 l14 9 -14 9 v-6 h-26 Z" opacity=".85"/>'
        + '<rect class="prop-acc-dim" x="68" y="28" width="22" height="4"/>'
        + '<rect class="prop-acc-dim" x="68" y="38" width="15" height="4"/>'
        + '<circle class="prop-led" cx="100" cy="60" r="2.4"/>'),
      // a glowing reactor core: housing, segmented ring, bolts, pulsing core
      reactor: wrap('0 0 100 100',
          '<circle class="prop-base" cx="50" cy="50" r="44"/>'
        + '<circle class="prop-thin" cx="50" cy="50" r="36" stroke-dasharray="8 5"/>'
        + '<circle class="prop-inset" cx="50" cy="50" r="27"/>'
        + '<circle class="prop-lite" cx="50" cy="11" r="2.6"/>'
        + '<circle class="prop-lite" cx="50" cy="89" r="2.6"/>'
        + '<circle class="prop-lite" cx="11" cy="50" r="2.6"/>'
        + '<circle class="prop-lite" cx="89" cy="50" r="2.6"/>'
        + '<circle class="prop-glow" cx="50" cy="50" r="19"/>'
        + '<circle class="prop-core" cx="50" cy="50" r="10"/>'),
      // generic isometric cube: shaded faces, glowing edges + node
      cube: wrap('0 0 100 100',
          '<ellipse class="prop-inset" cx="50" cy="95" rx="38" ry="4" opacity=".6"/>'
        + '<path class="prop-lite" d="M50 8 L88 30 L50 52 L12 30 Z"/>'
        + '<path class="prop-metal" d="M12 30 L50 52 L50 92 L12 70 Z"/>'
        + '<path class="prop-inset" d="M88 30 L50 52 L50 92 L88 70 Z"/>'
        + '<path class="prop-edge" d="M50 8 L88 30 L50 52 L12 30 Z" opacity=".75"/>'
        + '<path class="prop-edge" d="M12 30 L50 52 L50 92 L12 70 Z" opacity=".4"/>'
        + '<path class="prop-edge" d="M88 30 L50 52 L50 92 L88 70 Z" opacity=".4"/>'
        + '<circle class="prop-core" cx="50" cy="30" r="5"/>'),
      // archive shelving: frame, boards, crowded varied contents
      shelf: wrap('0 0 90 120',
          '<rect class="prop-base" x="6" y="4" width="78" height="112"/>'
        + '<rect class="prop-metal" x="6" y="32" width="78" height="4"/>'
        + '<rect class="prop-metal" x="6" y="60" width="78" height="4"/>'
        + '<rect class="prop-metal" x="6" y="88" width="78" height="4"/>'
        + '<rect class="prop-acc-dim" x="12" y="13" width="9" height="19"/>'
        + '<rect class="prop-lite" x="24" y="17" width="12" height="15"/>'
        + '<rect class="prop-metal" x="40" y="11" width="8" height="21"/>'
        + '<rect class="prop-acc-dim" x="52" y="19" width="17" height="13"/>'
        + '<rect class="prop-lite" x="13" y="42" width="8" height="18" transform="rotate(7 17 51)"/>'
        + '<rect class="prop-acc-dim" x="26" y="44" width="10" height="16"/>'
        + '<rect class="prop-metal" x="42" y="40" width="14" height="20"/>'
        + '<rect class="prop-lite" x="60" y="46" width="9" height="14"/>'
        + '<rect class="prop-metal" x="14" y="68" width="16" height="20"/>'
        + '<rect class="prop-acc-dim" x="36" y="72" width="11" height="16"/>'
        + '<rect class="prop-lite" x="52" y="70" width="8" height="18"/>'
        + '<rect class="prop-acc-dim" x="16" y="96" width="20" height="16"/>'
        + '<rect class="prop-metal" x="44" y="98" width="12" height="14"/>'
        + '<circle class="prop-led" cx="74" cy="76" r="2.4"/>'),

      // ── FLAT / ARCHITECTURAL (these give invisible hotspots a real body) ──
      // painted floor marking — drawn in perspective so it reads as "on the floor"
      decal: wrap('0 0 120 60',
          '<path class="prop-acc-dim" d="M18 52 L34 10 H86 L102 52 Z"/>'
        + '<path class="prop-edge" d="M18 52 L34 10 H86 L102 52 Z" opacity=".55" stroke-dasharray="7 5"/>'
        + '<path class="prop-hazard" d="M52 40 V22 h-7 l15 -13 l15 13 h-7 v18 Z" opacity=".5"/>'),
      // a deliberate scratch carved into concrete: starts sharp, goes wobbly, stops
      scratch: wrap('0 0 100 70',
          '<path class="prop-inset" d="M10 26 h74 v6 h-74 Z" opacity=".5"/>'
        + '<path class="prop-thin" d="M10 30 H44 q6 4 12 -1 q7 5 13 -2 q6 6 11 0 l6 2" stroke-width="2.4"/>'
        + '<path class="prop-lite" d="M10 33 H42" opacity=".5"/>'
        + '<circle class="prop-inset" cx="86" cy="31" r="2.5"/>'),
      // dark passage mouth — depth lines receding into black
      opening: wrap('0 0 100 120',
          '<path class="prop-base" d="M8 118 V34 q42 -30 84 0 v84 Z"/>'
        + '<path class="prop-inset" d="M18 118 V40 q32 -22 64 0 v78 Z"/>'
        + '<path class="prop-thin" d="M30 118 V50 q20 -13 40 0 v68 Z" opacity=".45"/>'
        + '<path class="prop-thin" d="M42 118 V62 q8 -6 16 0 v56 Z" opacity=".3"/>'
        + '<rect class="prop-lite" x="8" y="30" width="84" height="5" rx="2"/>'),
      // wall poster, faded, one corner curling
      poster: wrap('0 0 90 110',
          '<path class="prop-metal" d="M8 6 H82 V96 L64 104 H8 Z"/>'
        + '<path class="prop-inset" d="M82 96 L64 104 V92 Z"/>'
        + '<rect class="prop-acc-dim" x="18" y="18" width="54" height="7"/>'
        + '<rect class="prop-acc-dim" x="18" y="34" width="44" height="5" opacity=".5"/>'
        + '<rect class="prop-acc-dim" x="18" y="45" width="50" height="5" opacity=".5"/>'
        + '<rect class="prop-acc-dim" x="18" y="56" width="36" height="5" opacity=".4"/>'
        + '<rect class="prop-lite" x="18" y="72" width="26" height="14"/>'),
      // grated vent, dark behind the slats
      vent: wrap('0 0 90 80',
          '<rect class="prop-base" x="6" y="6" width="78" height="68" rx="3"/>'
        + '<rect class="prop-inset" x="13" y="13" width="64" height="54"/>'
        + '<rect class="prop-metal" x="15" y="17" width="60" height="5"/>'
        + '<rect class="prop-metal" x="15" y="27" width="60" height="5"/>'
        + '<rect class="prop-metal" x="15" y="37" width="60" height="5"/>'
        + '<rect class="prop-metal" x="15" y="47" width="60" height="5"/>'
        + '<rect class="prop-metal" x="15" y="57" width="60" height="5"/>'
        + '<circle class="prop-lite" cx="11" cy="11" r="2"/><circle class="prop-lite" cx="79" cy="11" r="2"/>'
        + '<circle class="prop-lite" cx="11" cy="69" r="2"/><circle class="prop-lite" cx="79" cy="69" r="2"/>'),
      // faceted ice sculpture
      sculpture: wrap('0 0 90 120',
          '<ellipse class="prop-inset" cx="45" cy="114" rx="30" ry="5" opacity=".6"/>'
        + '<path class="prop-base" d="M26 112 h38 l-5 -12 h-28 Z"/>'
        + '<path class="prop-lite" d="M45 8 L64 52 L56 100 H34 L26 52 Z" opacity=".55"/>'
        + '<path class="prop-edge" d="M45 8 L64 52 L56 100 H34 L26 52 Z" opacity=".8"/>'
        + '<path class="prop-edge" d="M45 8 V100 M26 52 H64" opacity=".4"/>'
        + '<path class="prop-glow" d="M45 20 L57 54 L52 92 H38 L33 54 Z"/>'),
      // basin fountain with a low column
      fountain: wrap('0 0 120 90',
          '<ellipse class="prop-inset" cx="60" cy="80" rx="48" ry="8" opacity=".6"/>'
        + '<path class="prop-base" d="M14 62 q46 16 92 0 l-6 16 q-40 12 -80 0 Z"/>'
        + '<ellipse class="prop-metal" cx="60" cy="62" rx="46" ry="11"/>'
        + '<ellipse class="prop-glow" cx="60" cy="62" rx="38" ry="8"/>'
        + '<rect class="prop-base" x="52" y="26" width="16" height="34" rx="3"/>'
        + '<ellipse class="prop-lite" cx="60" cy="26" rx="14" ry="4"/>'),

      // ── SET DRESSING (fills the room; decorative only) ──
      railing: wrap('0 0 160 70',
          '<rect class="prop-metal" x="4" y="10" width="152" height="5" rx="2"/>'
        + '<rect class="prop-lite" x="4" y="10" width="152" height="2" rx="1"/>'
        + '<rect class="prop-metal" x="4" y="36" width="152" height="4" rx="2"/>'
        + '<rect class="prop-base" x="10" y="12" width="6" height="54" rx="2"/>'
        + '<rect class="prop-base" x="60" y="12" width="6" height="54" rx="2"/>'
        + '<rect class="prop-base" x="110" y="12" width="6" height="54" rx="2"/>'
        + '<rect class="prop-base" x="146" y="12" width="6" height="54" rx="2"/>'),
      cables: wrap('0 0 90 130',
          '<path class="prop-thin" d="M12 0 q10 46 -2 84 q-4 20 8 44" stroke-width="3"/>'
        + '<path class="prop-thin" d="M32 0 q-8 52 4 92 q4 16 -4 36" stroke-width="2.4"/>'
        + '<path class="prop-thin" d="M54 0 q12 40 0 78 q-6 22 6 50" stroke-width="3.4" opacity=".8"/>'
        + '<path class="prop-thin" d="M74 0 q-6 44 2 80" stroke-width="2"/>'
        + '<rect class="prop-metal" x="6" y="30" width="74" height="7" rx="3"/>'
        + '<rect class="prop-metal" x="6" y="86" width="74" height="7" rx="3"/>'),
      barrel: wrap('0 0 80 110',
          '<ellipse class="prop-inset" cx="40" cy="104" rx="28" ry="5" opacity=".6"/>'
        + '<rect class="prop-base" x="10" y="14" width="60" height="88" rx="6"/>'
        + '<ellipse class="prop-metal" cx="40" cy="16" rx="30" ry="7"/>'
        + '<rect class="prop-lite" x="14" y="18" width="6" height="82" rx="3"/>'
        + '<rect class="prop-metal" x="10" y="36" width="60" height="6"/>'
        + '<rect class="prop-metal" x="10" y="72" width="60" height="6"/>'
        + '<path class="prop-hazard" d="M32 52 h16 l-8 16 Z" opacity=".65"/>'),
      column: wrap('0 0 80 140',
          '<rect class="prop-base" x="16" y="0" width="48" height="140"/>'
        + '<rect class="prop-lite" x="20" y="0" width="8" height="140" opacity=".7"/>'
        + '<rect class="prop-metal" x="10" y="10" width="60" height="9" rx="2"/>'
        + '<rect class="prop-metal" x="10" y="120" width="60" height="11" rx="2"/>'
        + '<circle class="prop-inset" cx="24" cy="15" r="2"/><circle class="prop-inset" cx="56" cy="15" r="2"/>'
        + '<circle class="prop-inset" cx="24" cy="125" r="2"/><circle class="prop-inset" cx="56" cy="125" r="2"/>'),
      monitors: wrap('0 0 130 90',
          '<rect class="prop-base" x="4" y="4" width="60" height="40" rx="3"/>'
        + '<rect class="prop-screen" x="9" y="9" width="50" height="30"/>'
        + '<line class="prop-scan" x1="14" y1="18" x2="48" y2="18"/><line class="prop-scan" x1="14" y1="26" x2="40" y2="26"/>'
        + '<rect class="prop-base" x="68" y="4" width="58" height="40" rx="3"/>'
        + '<rect class="prop-screen" x="73" y="9" width="48" height="30"/>'
        + '<rect class="prop-cursor" x="78" y="28" width="7" height="5"/>'
        + '<rect class="prop-base" x="4" y="50" width="58" height="36" rx="3"/>'
        + '<rect class="prop-screen" x="9" y="55" width="48" height="26"/>'
        + '<line class="prop-scan" x1="14" y1="64" x2="46" y2="64"/>'
        + '<rect class="prop-base" x="68" y="50" width="58" height="36" rx="3"/>'
        + '<rect class="prop-inset" x="73" y="55" width="48" height="26"/>'
        + '<circle class="prop-led" cx="118" cy="47" r="2.4"/>'),
      ladder: wrap('0 0 60 140',
          '<rect class="prop-metal" x="8" y="0" width="7" height="140" rx="2"/>'
        + '<rect class="prop-metal" x="45" y="0" width="7" height="140" rx="2"/>'
        + '<rect class="prop-lite" x="8" y="0" width="2.5" height="140"/>'
        + '<rect class="prop-metal" x="8" y="16" width="44" height="5" rx="2"/>'
        + '<rect class="prop-metal" x="8" y="44" width="44" height="5" rx="2"/>'
        + '<rect class="prop-metal" x="8" y="72" width="44" height="5" rx="2"/>'
        + '<rect class="prop-metal" x="8" y="100" width="44" height="5" rx="2"/>'
        + '<rect class="prop-metal" x="8" y="128" width="44" height="5" rx="2"/>'),
      ivy: wrap('0 0 100 130',
          '<path class="prop-vine" d="M20 0 q8 34 -2 60 q-8 22 4 48"/>'
        + '<path class="prop-vine" d="M52 0 q-10 40 2 70 q6 18 -2 44"/>'
        + '<path class="prop-vine" d="M80 0 q6 30 -4 56 q-6 18 2 40"/>'
        + '<ellipse class="prop-leaf" cx="14" cy="24" rx="9" ry="5" transform="rotate(-25 14 24)"/>'
        + '<ellipse class="prop-leaf" cx="28" cy="46" rx="8" ry="4.5" transform="rotate(20 28 46)"/>'
        + '<ellipse class="prop-leaf" cx="16" cy="76" rx="9" ry="5" transform="rotate(-15 16 76)"/>'
        + '<ellipse class="prop-leaf" cx="46" cy="30" rx="8" ry="4.5" transform="rotate(15 46 30)"/>'
        + '<ellipse class="prop-leaf" cx="58" cy="60" rx="9" ry="5" transform="rotate(-20 58 60)"/>'
        + '<ellipse class="prop-leaf" cx="48" cy="94" rx="8" ry="4.5" transform="rotate(25 48 94)"/>'
        + '<ellipse class="prop-leaf" cx="86" cy="26" rx="8" ry="4.5" transform="rotate(-18 86 26)"/>'
        + '<ellipse class="prop-leaf" cx="74" cy="58" rx="9" ry="5" transform="rotate(22 74 58)"/>'
        + '<ellipse class="prop-leaf" cx="84" cy="92" rx="8" ry="4.5" transform="rotate(-12 84 92)"/>'),
      debris: wrap('0 0 130 60',
          '<ellipse class="prop-inset" cx="65" cy="52" rx="58" ry="7" opacity=".5"/>'
        + '<path class="prop-metal" d="M12 50 l14 -20 l18 8 l-6 12 Z"/>'
        + '<path class="prop-base" d="M40 50 l10 -26 l22 6 l-4 20 Z"/>'
        + '<path class="prop-metal" d="M74 50 l8 -14 l20 4 l2 10 Z"/>'
        + '<rect class="prop-lite" x="52" y="30" width="14" height="4" transform="rotate(-12 59 32)"/>'
        + '<rect class="prop-metal" x="98" y="40" width="22" height="6" rx="2" transform="rotate(8 109 43)"/>'),
      duct: wrap('0 0 170 60',
          '<rect class="prop-base" x="0" y="12" width="170" height="34" rx="4"/>'
        + '<rect class="prop-lite" x="0" y="14" width="170" height="5"/>'
        + '<rect class="prop-metal" x="24" y="10" width="9" height="38" rx="2"/>'
        + '<rect class="prop-metal" x="72" y="10" width="9" height="38" rx="2"/>'
        + '<rect class="prop-metal" x="120" y="10" width="9" height="38" rx="2"/>'
        + '<rect class="prop-inset" x="140" y="20" width="22" height="18"/>'),
    };

    function svg(type) { return SVG[type] || SVG.panel; }

    // Build a positioned prop element. With onClick it becomes an interactive,
    // visible hotspot; otherwise it's decorative (no pointer events).
    function el(type, cfg) {
      cfg = cfg || {};
      const interactive = typeof cfg.onClick === 'function';
      const e = document.createElement(interactive ? 'button' : 'div');
      e.className = 'scene-prop' + (interactive ? ' prop-interactive' : '') + (cfg.anim ? ' ' + cfg.anim : '') + (cfg.cls ? ' ' + cfg.cls : '');
      e.dataset.prop = type;
      const x = +cfg.x || 0, y = +cfg.y || 0, w = +(cfg.w || 12), h = +(cfg.h || 16);
      e.style.cssText = `left:${x}%;top:${y}%;width:${w}%;height:${h}%;`;
      fit(e, type, x, y, w, h);
      e.innerHTML = '<span class="prop-shadow" aria-hidden="true"></span>' + svg(type);
      if (cfg.label) {
        const l = document.createElement('span');
        l.className = 'prop-label'; l.textContent = cfg.label; e.appendChild(l);
        requestAnimationFrame(() => clampLabel(l));   // appended by then, in every chapter
      }
      if (interactive) { e.setAttribute('aria-label', cfg.aria || cfg.label || type); e.addEventListener('click', cfg.onClick); }
      return e;
    }

    /**
     * A label is centred on its object. At the edge of a phone screen that
     * put its first or last letters off-screen ("ARNTAFEL", "ARCHIVTERM") —
     * pin it to that edge of the object instead. Re-run on resize.
     */
    function clampLabel(l) {
      try {
        l.style.left = ''; l.style.right = ''; l.style.transform = '';
        const r = l.getBoundingClientRect(), vw = document.documentElement.clientWidth;
        if (!r.width || !vw) return;
        if (r.left < 4)           { l.style.left = '0';    l.style.right = 'auto'; l.style.transform = 'none'; }
        else if (r.right > vw - 4) { l.style.left = 'auto'; l.style.right = '0';    l.style.transform = 'none'; }
      } catch (_) {}
    }
    try {
      window.addEventListener('resize', () => document.querySelectorAll('.prop-label, .hotspot-label').forEach(clampLabel));
    } catch (_) {}

    /**
     * A box is placed in percent of the room and tuned for one screen shape.
     * On another shape the SVG letterboxes inside it and the box ends up far
     * taller (portrait phone) or wider than the drawing — so the beacon that
     * says "clickable" floated up to 60px below an object and most of its hit
     * area was empty wall. Shrink the box to the art on that axis and
     * re-centre it: the art stays exactly where the layout put it, while the
     * hit area, beacon, label and shadow now sit on the object. Every chapter's
     * room is the whole viewport, so a percent of it is a vw / vh. Browsers
     * without min() simply keep the plain percentages set above.
     */
    function fit(e, type, x, y, w, h) {
      const m  = /viewBox="([^"]+)"/.exec(svg(type));
      const vb = m ? m[1].trim().split(/[\s,]+/).map(Number) : [];
      if (vb.length !== 4 || !(vb[2] > 0 && vb[3] > 0)) return;
      const f = n => +n.toFixed(3);
      const artH = w * vb[3] / vb[2];   // in vw — the art's height when the box's width binds
      const artW = h * vb[2] / vb[3];   // in vh — the art's width when the box's height binds
      e.style.height = `min(${h}%, ${f(artH)}vw)`;
      e.style.top    = `calc(${f(y + h / 2)}% - min(${f(h / 2)}%, ${f(artH / 2)}vw))`;
      e.style.width  = `min(${w}%, ${f(artW)}vh)`;
      e.style.left   = `calc(${f(x + w / 2)}% - min(${f(w / 2)}%, ${f(artW / 2)}vh))`;
    }

    /**
     * Register chapter-local artwork. The shared set above is deliberately
     * generic — a crate is a crate in every sector. Anything a chapter wants
     * the player to actually LOOK at gets drawn for that chapter and
     * registered here, so no two sectors furnish themselves alike.
     *
     * Pass raw inner SVG markup plus its viewBox; the wrapper, sizing and
     * material classes are applied for you, so chapter art inherits the same
     * lighting language as the shared props.
     */
    function register(defs) {
      Object.entries(defs || {}).forEach(([name, d]) => {
        if (!name || !d) return;
        SVG[name] = typeof d === 'string' ? d : wrap(d.vb || '0 0 100 100', d.art || '');
      });
    }

    return { svg, el, register, clampLabel, types: () => Object.keys(SVG) };
  })();


  // ═══════════════════════════════════════════════════════════════
  // PUZZLE ENGINE
  // ═══════════════════════════════════════════════════════════════
  const puzzle = (() => {
    let _current = null;

    function define(cfg) { _current = cfg; }

    function submit(answer) {
      if (!_current) return false;
      const norm = answer.trim().toLowerCase().replace(/\s+/g, '');

      // A puzzle may supply either a literal solution (string / array of
      // strings) or a `validate(answer)` predicate, for locks whose rule is
      // derived rather than memorised.
      const ok = typeof _current.validate === 'function'
        ? !!_current.validate(answer)
        : (Array.isArray(_current.solution) ? _current.solution : [_current.solution])
            .map(s => String(s).toLowerCase().replace(/\s+/g, ''))
            .includes(norm);

      if (ok) {
        state.markPuzzleSolved(_current.id);
        if (_current.achievementId) achievements.unlock(_current.achievementId);
        if (_current.onSolve) _current.onSolve();
        return true;
      }
      if (_current.onFail) _current.onFail();
      return false;
    }

    function hint()     { return _current?.hint || 'Kein Hinweis verfügbar.'; }
    function isSolved() { return _current ? state.isPuzzleSolved(_current.id) : false; }

    return { define, submit, hint, isSolved };
  })();


  // ═══════════════════════════════════════════════════════════════
  // AUDIO ENGINE — procedural Web Audio, no files
  // ═══════════════════════════════════════════════════════════════
  const audio = (() => {
    let ctx = null, master = null, muted = false;

    // How loud the interface sounds are. Every blip, click and jingle below is
    // written at a small level and then lifted by SFX_GAIN. Measured against
    // the shipped soundtrack (mastered hot, about -10 dBFS RMS, played at
    // music VOL = 0.2, so about -24 dBFS): the blips used to peak at -22 to
    // -27 dBFS, 11-18 dB UNDER the music. At 2.5 they peak at about -8 to
    // -13 dBFS, clearly on top of it. One number to tune; the voices keep
    // their balance against each other. (tests/test_sound_levels.js guards it.)
    const SFX_GAIN = 2.5;

    // A soft ceiling instead of a hard clip: transparent for a single blip
    // (slope 1 near zero), bending gently towards 0.89 so that a chord of
    // several tones can never overload the output.
    function softCeiling(c) {
      const sh = c.createWaveShaper(), N = 2049, k = 0.6, L = 0.89, curve = new Float32Array(N);
      for (let i = 0; i < N; i++) curve[i] = L * Math.tanh(k * ((i / (N - 1)) * 2 - 1)) / Math.tanh(k);
      sh.curve = curve;
      try { sh.oversample = '2x'; } catch (_) {}
      return sh;
    }

    function ensure() {
      if (ctx) return ctx;
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = SFX_GAIN;
        try { master.connect(softCeiling(ctx)).connect(ctx.destination); }
        catch (_) { master.connect(ctx.destination); }
      } catch (_) { ctx = null; }
      return ctx;
    }
    // iOS also leaves a context 'interrupted' (a call, the lock screen), not
    // only 'suspended'; and a refused resume must never surface as an error.
    function resume() {
      const c = ensure();
      if (c && c.state !== 'running' && c.state !== 'closed') {
        try { const r = c.resume(); if (r && r.catch) r.catch(() => {}); } catch (_) {}
      }
    }

    function tone(o) {
      if (muted) return;
      const c = ensure(); if (!c) return;
      const { freq = 440, type = 'sine', dur = 0.08, vol = 0.25, glideTo = null, delay = 0 } = o || {};
      const t0 = c.currentTime + delay;
      const osc = c.createOscillator(), g = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (glideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, glideTo), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(vol, t0 + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g).connect(master);
      osc.start(t0); osc.stop(t0 + dur + 0.02);
    }

    // Per-character speech voice — Portal-style chirps, one per few letters.
    // vol balances perceived loudness (square/sawtooth read louder than sine).
    const VOICE = {
      'R-3MI':     { base: 520, type: 'square',   spread: 70,  vol: 0.10 },
      'V-TGM':     { base: 340, type: 'triangle', spread: 90,  vol: 0.17 }, // brighter, cheerful, louder
      'SYSTEM':    { base: 300, type: 'triangle', spread: 0,   vol: 0.09 },
      'F-RØ5CHI':  { base: 430, type: 'sine',     spread: 110, vol: 0.12 },
      'L-UX':      { base: 720, type: 'square',   spread: 150, vol: 0.10 },
      'B-RADF1SH': { base: 372, type: 'sine',     spread: 46,  vol: 0.13 }, // older, warm, not bassy
      'T-FLON14':  { base: 470, type: 'sawtooth', spread: 80,  vol: 0.11 },
      'ASP-1024':  { base: 176, type: 'sine',     spread: 16,  vol: 0.16 }, // soft + low, but audible
      'AGN-H3R':   { base: 96,  type: 'sine',     spread: 14,  vol: 0.14 }, // deep, ominous (skull)
      'FAX-N':     { base: 610, type: 'square',   spread: 200, vol: 0.12 }, // manic, playful, wide
    };
    function blip(speaker) {
      const v = VOICE[speaker] || VOICE['SYSTEM'];
      tone({ freq: v.base + (Math.random() * 2 - 1) * v.spread, type: v.type, dur: 0.045, vol: v.vol != null ? v.vol : 0.10 });
    }
    function click()       { tone({ freq: 660, type: 'square',   dur: 0.025, vol: 0.10 }); }
    function solve()       { [523, 659, 784, 1047].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.2, vol: 0.16, delay: i * 0.085 })); }
    function fail()        { tone({ freq: 180, type: 'sawtooth', dur: 0.22, vol: 0.16, glideTo: 80 }); }
    function achievement() { [659, 880, 1318].forEach((f, i) => tone({ freq: f, type: 'sine', dur: 0.34, vol: 0.18, delay: i * 0.11 })); }

    // Chapter-clear jingle — three rising "dings" then a bright major resolve.
    function fanfare() {
      // five tones stack in the chord, so the whole jingle is trimmed to keep
      // its peak near -6 dBFS instead of crowding the ceiling
      const T = 0.55;
      [784, 988, 1175].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.14, vol: 0.19 * T, delay: i * 0.16 }));
      // resolving chord (C-E-G-C) blooming after the dings
      [523, 659, 784, 1047].forEach((f) => tone({ freq: f, type: 'triangle', dur: 0.9, vol: 0.13 * T, delay: 0.56 }));
      tone({ freq: 1568, type: 'sine', dur: 0.9, vol: 0.10 * T, delay: 0.6 });
    }

    // Signalnische discovery — a creepy numbers-station/SSTV sting.
    function signal() {
      tone({ freq: 150, type: 'sawtooth', dur: 1.4, vol: 0.11, glideTo: 84 });   // descending drone
      tone({ freq: 154, type: 'sine',     dur: 1.4, vol: 0.07 });                 // detuned beat against it
      [672, 700, 612, 700].forEach((f, i) => tone({ freq: f, type: 'square', dur: 0.07, vol: 0.05, delay: 0.18 + i * 0.22 })); // dissonant pips
    }

    function setMuted(m) { muted = !!m; }
    function isMuted()   { return muted; }

    // One-shot sound file (chapter sfx). HTMLAudioElement.play() rejects
    // ASYNCHRONOUSLY when the file is missing or autoplay is blocked, so a
    // plain try/catch never sees it — that produced unhandled rejections in
    // the console for every not-yet-recorded sfx. Swallow it properly.
    function sfx(src, base) {
      if (muted) return;
      try {
        const a = new Audio((base || 'audio/') + src);
        a.volume = 0.6;
        const p = a.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
        a.addEventListener('error', () => {}, { once: true });
      } catch (_) {}
    }

    function toggleMute() {
      muted = !muted;
      try { state.setting('muted', muted); } catch (_) {}
      try { music.setMuted(muted); } catch (_) {}   // music is defined just below; live at call time
      if (!muted) click();
      return muted;
    }

    return { ensure, resume, tone, blip, click, solve, fail, achievement, fanfare, signal, sfx, setMuted, isMuted, toggleMute };
  })();


  // ═══════════════════════════════════════════════════════════════
  // MUSIC — background soundtrack loader, one track per chapter
  // Crossfades looping tracks from assets/music/. The files are
  // placeholders for now; a missing or autoplay-blocked track fails
  // silently and retries on the next user gesture. Respects the mute
  // toggle. One track per chapter, plus the main menu and the credits —
  // nothing else. Slots are documented in assets/music/MUSIC.md; drop real
  // .mp3s in to bring it to life.
  // ═══════════════════════════════════════════════════════════════
  const music = (() => {
    const BASE = (/\/chapter\d/.test(location.pathname) ? '../' : '') + 'assets/music/';

    // id → filename. Up to ~60 slots; compose freely. (See MUSIC.md.)
    const TRACKS = {
      title:        'title_theme.mp3',      // main menu
      ch0_ambient:  'ch0_rueckkehr.mp3',
      ch1_ambient:  'ch1_wartung.mp3',
      ch2_ambient:  'ch2_garten.mp3',
      ch3_ambient:  'ch3_beobachtung.mp3',
      ch4_ambient:  'ch4_werkstatt.mp3',
      ch5_ambient:  'ch5_langstrecke.mp3',
      ch6_ambient:  'ch6_versuchskammer.mp3',
      ch7_ambient:  'ch7_vexier.mp3',
      ch8_ambient:  'ch8_archiv.mp3',
      ch9_ambient:  'ch9_bonus.mp3',
      credits:      'credits_theme.mp3',
    };

    let cur = null, curId = null, pending = null;
    // Music sits under the interface blips and the character voices (those run
    // through the Web-Audio master at audio SFX_GAIN). One number to tune the
    // soundtrack.
    const VOL = 0.2;

    // iPhones and iPads never honour HTMLMediaElement.volume (it is fixed at
    // 1), so there the soundtrack would play at full file level, some 25 dB
    // over the interface sounds, whatever VOL says. Where the volume cannot be
    // set, a track is routed through a Web-Audio gain instead. Everywhere else
    // (desktop, Android) nothing changes: the element's own volume is used.
    // If the routing cannot be set up, the track simply plays as before.
    const VOLUME_SETTABLE = (() => {
      try { const t = new Audio(); t.volume = 0.5; return Math.abs(t.volume - 0.5) < 0.01; }
      catch (_) { return true; }
    })();
    function _gainOf(a) {
      if (a._gain !== undefined) return a._gain;       // null = plain element
      a._gain = null;
      if (VOLUME_SETTABLE) return null;
      try {
        const c = audio.ensure(); if (!c) return null;
        const src = c.createMediaElementSource(a), g = c.createGain();
        g.gain.value = 0;                              // starts silent, like volume 0
        src.connect(g); g.connect(c.destination);      // the music bus: not through the SFX gain
        a._gain = g;
      } catch (_) { a._gain = null; }
      return a._gain;
    }
    function _getVol(a) { const g = a._gain; return g ? g.gain.value : a.volume; }
    function _vol(a, v) {
      const x = Math.max(0, Math.min(1, v));
      try { const g = _gainOf(a); if (g) g.gain.value = x; else a.volume = x; } catch(_){}
    }
    function _fade(a, to, ms, done){
      const steps = Math.max(1, Math.round(ms / 40)); let i = 0; const from = _getVol(a);
      const t = setInterval(() => { i++; _vol(a, from + (to - from) * i / steps); if (i >= steps) { clearInterval(t); if (done) done(); } }, 40);
    }
    function play(id, opts) {
      opts = opts || {};
      if (!TRACKS[id]) return;
      if (curId === id && cur && !cur.paused) return;
      pending = id;
      if (audio.isMuted()) { curId = id; return; }   // remember the choice, stay silent
      const a = new Audio(BASE + TRACKS[id]);
      a.loop = opts.loop !== false;
      _vol(a, 0);
      if (a._gain) audio.resume();      // routed through Web Audio: it has to be running
      // A missing file errors on load → stop retrying it (no 404 spam while the
      // soundtrack is still placeholders). Autoplay-blocked files don't error,
      // so they stay pending and start on the next gesture.
      a.addEventListener('error', () => { if (pending === id) pending = null; }, { once: true });
      const p = a.play();
      if (p && p.then) p.then(() => { pending = null; _fade(a, VOL, opts.fade || 900); }).catch(() => { /* blocked or missing — retry on gesture */ });
      const old = cur;
      if (old) _fade(old, 0, opts.fade || 900, () => { try { old.pause(); } catch(_){} });
      cur = a; curId = id;
    }
    function stop(fade) {
      const old = cur; cur = null; curId = null; pending = null;
      if (old) _fade(old, 0, fade || 700, () => { try { old.pause(); } catch(_){} });
    }
    function setMuted(m) {
      if (m) { const old = cur; if (old) _fade(old, 0, 300, () => { try { old.pause(); } catch(_){} }); }
      else if (curId) { const id = curId; cur = null; curId = null; play(id); }
    }
    function _retry() {   // called on user gestures: start a track that was blocked
      if (audio.isMuted()) return;
      if (pending) play(pending);
      else if (cur && cur.paused) cur.play().catch(() => {});
    }
    // what the current track is playing at (0..1), and whether it goes through Web Audio
    function level()  { return cur ? _getVol(cur) : 0; }
    function routed() { return !!(cur && cur._gain); }
    return { play, stop, setMuted, _retry, level, routed, TRACKS };
  })();


  // ═══════════════════════════════════════════════════════════════
  // FX — small reusable "juice" helpers (CSS-driven, no dependencies)
  // ═══════════════════════════════════════════════════════════════
  const fx = (() => {
    // A soft full-screen bloom, used when something important resolves.
    function flash(color, ms) {
      try {
        const el = document.createElement('div');
        el.className = 'fx-flash';
        if (color) el.style.setProperty('--fx-color', color);
        document.body.appendChild(el);
        setTimeout(() => el.remove(), ms || 900);
      } catch (_) {}
    }
    // Shake any element (wrong answer, refused input).
    function shake(target) {
      try {
        const el = typeof target === 'string' ? document.querySelector(target) : target;
        if (!el) return;
        el.classList.remove('fx-shake');
        void el.offsetWidth;              // restart the animation
        el.classList.add('fx-shake');
        setTimeout(() => el.classList.remove('fx-shake'), 420);
      } catch (_) {}
    }
    // Brief green pulse on a solved object.
    function pulse(target) {
      try {
        const el = typeof target === 'string' ? document.querySelector(target) : target;
        if (!el) return;
        el.classList.add('fx-pulse');
        setTimeout(() => el.classList.remove('fx-pulse'), 900);
      } catch (_) {}
    }
    // Fade the page out before navigating (used by chapter exit links).
    function leave(href) {
      try {
        document.body.classList.add('fx-leaving');
        setTimeout(() => { window.location.href = href; }, 420);
      } catch (_) { window.location.href = href; }
    }
    return { flash, shake, pulse, leave };
  })();


  // ═══════════════════════════════════════════════════════════════
  // CHAPTER SCAFFOLD
  // Builds the chrome every chapter shares (sys-bar, title card, scene
  // wrapper, robot icons, choice overlay, hint bar, chapter-complete) from
  // one config, and provides the behaviours each chapter used to re-implement
  // (scene/hotspots, choices, title-card timing, modal-safe dialogue, hints,
  // completion). A chapter supplies its own puzzle markup + puzzle logic only.
  // ═══════════════════════════════════════════════════════════════
  const chapter = (() => {
    let _modalIds   = [];
    let _onStart    = null;
    let _hints      = null;   // { counts, max, banks, names, empty }
    let _completeId = null;   // e.g. 'ch7'
    let _completeAch= null;   // e.g. 'ch7_complete'

    const el = id => document.getElementById(id);

    // ---- BUILD ------------------------------------------------------
    function build(c) {
      _modalIds     = c.modals || [];
      _onStart      = c.onStart || null;
      _completeId   = c.completeId  || null;
      _completeAch  = c.completeAch || null;
      if (c.title) document.title = c.title;
      document.body.classList.add('chapter-page');
      try { music.play(c.music || ('ch' + parseInt(c.num, 10) + '_ambient')); } catch (_) {}

      const g        = c.guest || {};
      const guestNm  = g.name || 'GAST';
      const reactPct = c.reactPct != null ? c.reactPct : 0;
      const deco     = c.emblemDeco || '';
      const sPh      = (c.scene && c.scene.ph)  || '';
      const next     = c.next || null;

      const frag = document.createElement('div');
      frag.innerHTML = `
        <div class="bg-scanlines" aria-hidden="true"></div>

        <header class="sys-bar">
          <span class="sys-text">KAPITEL ${c.num} // <span class="accent-system">${c.sector}</span></span>
          <span class="sys-text" id="reactProgress">REAKTIVIERUNG: ${reactPct} %</span>
        </header>

        <div class="ch-title-card" id="titleCard">
          <div class="ch-emblem" aria-hidden="true">
            <div class="ch-ring ch-ring-1"></div>
            <div class="ch-ring ch-ring-2"></div>
            ${deco}
            <span class="ch-num">${c.num}</span>
          </div>
          <div class="ch-title-text">
            <p class="ch-label sys-text">KAPITEL ${c.num}</p>
            <h1 class="ch-name">${c.name}</h1>
            <p class="ch-subline">${c.subline || ''}</p>
          </div>
        </div>

        <div class="scene-wrapper" id="sceneWrapper">
          <div class="scene-bg-layer" id="sceneBgLayer">
            <!-- Rooms are drawn in code: scene-ph lighting + perspective floor + props -->
            <div class="scene-ph" id="scenePh" data-scene="${sPh}"></div>
            <div class="scene-room" aria-hidden="true"><div class="room-ceil"></div><div class="room-wall room-wall-l"></div><div class="room-wall room-wall-r"></div><div class="room-back"></div></div>
            <div class="scene-floor" aria-hidden="true"></div>
          </div>
          <div class="scene-hotspots" id="sceneHotspots"></div>

          <div class="robot-icons hidden" id="robotIcons">
            <button class="robot-icon r3mi-icon" data-who="r3mi" aria-label="R-3MI">
              <div class="ri-eye ri-eye-r"></div><span class="ri-label sys-text">R-3MI</span>
            </button>
            <button class="robot-icon vtgm-icon" data-who="vtgm" aria-label="V-TGM">
              <div class="ri-eye ri-eye-g"></div><span class="ri-label sys-text">V-TGM</span>
            </button>
            <button class="robot-icon guest-icon hidden" id="guestIcon" data-who="guest" aria-label="${guestNm}">
              <div class="ri-eye ri-eye-guest"></div><span class="ri-label sys-text">${guestNm}</span>
            </button>
          </div>
        </div>

        <div class="choice-overlay hidden" id="choiceOverlay">
          <div class="choice-panel" tabindex="-1">
            <div class="choice-prompt sys-text" id="choicePrompt"></div>
            <div class="choice-buttons" id="choiceButtons"></div>
            <div class="choice-hint sys-text" id="choiceHint"></div>
          </div>
        </div>

        <div class="hint-bar hidden" id="hintBar">
          <span class="sys-text hint-label" id="hintCount">HINWEISE</span>
          <button class="ka-btn small" id="hintBtnR3MI" data-who="r3mi"><span class="accent-r3mi">[ R-3MI ]</span></button>
          <button class="ka-btn small" id="hintBtnVTGM" data-who="vtgm"><span class="accent-vtgm">[ V-TGM ]</span></button>
          <button class="ka-btn small" id="hintBtnGuest" data-who="guest"><span class="accent-guest">[ ${guestNm} ]</span></button>
        </div>

        ${c.puzzleHTML || ''}

        <div class="chapter-complete hidden" id="chapterComplete">
          <div class="cc-card">
            <div class="cc-header sys-text">KAPITEL ${c.num} ABGESCHLOSSEN</div>
            <div class="cc-title">${next ? next.title : 'SEKTOR FREIGEGEBEN'}</div>
            <div class="cc-next">${next ? next.label : ''}</div>
            <div class="cc-progress sys-text" id="ccProgress"></div>
            <a class="ka-btn primary" href="${next ? next.href : '../index.html'}">[ ${next ? (next.enter || 'EINTRETEN') : 'HAUPTMENÜ'} ]</a>
            <a class="ka-btn small" href="../index.html">[ HAUPTMENÜ ]</a>
          </div>
        </div>
      `;
      while (frag.firstChild) document.body.appendChild(frag.firstChild);
      try { progress.menuLink(); } catch (_) {}

      document.querySelectorAll('#robotIcons .robot-icon').forEach(b =>
        b.addEventListener('click', () => {
          if (choicesOpen() && !choicesDismissable()) return;   // a story choice is up (keyboard can still reach the icons)
          if (c.onRobot) c.onRobot(b.dataset.who);
        }));
      [['hintBtnR3MI','r3mi'], ['hintBtnVTGM','vtgm'], ['hintBtnGuest','guest']].forEach(([id]) => {
        const b = el(id); if (b) b.addEventListener('click', () => useHint(b.dataset.who));
      });
    }

    // ---- SCENE ------------------------------------------------------
    function setScene(key) {
      // Rooms are drawn entirely in code — this switches the lighting key.
      const ph = el('scenePh');
      if (ph) ph.dataset.scene = key;
    }
    function clearHotspots() { const h = el('sceneHotspots'); if (h) h.innerHTML = ''; }
    function addHotspot(cfg) {
      // A prop hotspot is a visible, code-drawn object you click directly.
      if (cfg.prop) {
        const p = props.el(cfg.prop, { x:cfg.x, y:cfg.y, w:cfg.w, h:cfg.h, label:cfg.label, aria:cfg.aria, onClick:cfg.fn, cls:cfg.cls, anim:cfg.anim });
        el('sceneHotspots').appendChild(p);
        return p;
      }
      const e = document.createElement('button');
      e.className = 'hotspot' + (cfg.cls ? ' ' + cfg.cls : '');
      e.setAttribute('aria-label', cfg.aria || cfg.label || 'Interagieren');
      e.style.cssText = `left:${cfg.x}%;top:${cfg.y}%;width:${cfg.w || 7}%;height:${cfg.h || 7}%;`;
      if (cfg.label) {
        const l = document.createElement('span');
        l.className = 'hotspot-label'; l.textContent = cfg.label; e.appendChild(l);
      }
      e.addEventListener('click', cfg.fn);
      el('sceneHotspots').appendChild(e);
      return e;
    }
    // Decorative (non-interactive) code-drawn scenery.
    function addProp(cfg) {
      const p = props.el(cfg.prop, { x:cfg.x, y:cfg.y, w:cfg.w, h:cfg.h, cls:cfg.cls, anim:cfg.anim });
      el('sceneHotspots').appendChild(p);
      return p;
    }
    function showRobots(v) { el('robotIcons')?.classList.toggle('hidden', !v); }
    function showGuest(v)  { el('guestIcon')?.classList.toggle('hidden', !v); }
    function setProgress(pct) { const e = el('reactProgress'); if (e) e.textContent = `REAKTIVIERUNG: ${pct} %`; }

    // ---- CHOICES ----------------------------------------------------
    function showChoices(cfg) {
      const overlay = el('choiceOverlay'), btns = el('choiceButtons');
      const prompt = el('choicePrompt'), hint = el('choiceHint');
      prompt.textContent = cfg.prompt || 'WÄHLE EINE ANTWORT:';
      hint.textContent   = cfg.hint   || '';
      // an optional talk menu gives way to the room; a story choice does not
      overlay.dataset.kind = cfg.dismissable ? 'talk' : 'story';
      btns.innerHTML     = '';
      cfg.choices.forEach(c => {
        const btn = document.createElement('button');
        btn.className   = 'choice-btn' + (c.seen ? ' seen' : '');
        btn.textContent = c.label;
        btn.addEventListener('click', () => {
          // a pick over a running line would replace that line's continuation
          if (dialogueUp()) { try { dialogue.advance(); } catch (_) {} return; }
          if (btn.dataset.used) return;
          btn.dataset.used = '1';
          c.seen = true; hideChoices();
          if (c.fn) { c.fn(); return; }
          dialogue.load(c.lines, () => { if (cfg.onAfterChoice) cfg.onAfterChoice(c.key, cfg); });
        });
        btns.appendChild(btn);
      });
      clearTimeout(_choiceHideTimer);   // a menu re-opened mid-fade must not vanish
      overlay.classList.remove('hidden');
      requestAnimationFrame(() => {
        overlay.classList.add('visible');
        // the panel, not its first button: Tab reaches the options next and
        // one Space too many (the strip's own key) picks nothing
        overlay.querySelector('.choice-panel')?.focus({ preventScroll: true });
      });
    }
    let _choiceHideTimer = null;
    function hideChoices() {
      const overlay = el('choiceOverlay');
      overlay.classList.remove('visible');
      clearTimeout(_choiceHideTimer);
      _choiceHideTimer = setTimeout(() => overlay.classList.add('hidden'), 410);
    }
    function dialogueUp() { const c = document.querySelector('.dlg-container'); return !!(c && c.classList.contains('visible')); }
    /** True while a choice menu is up (including its short fade-out). */
    function choicesOpen() { const o = el('choiceOverlay'); return !!(o && !o.classList.contains('hidden')); }
    /** True when the open menu is an optional conversation, not a story beat. */
    function choicesDismissable() { return el('choiceOverlay')?.dataset.kind === 'talk'; }
    function allSeen(choices) { return choices.every(c => c.seen); }

    // ---- TITLE CARD -------------------------------------------------
    function start(firstScene, delay) {
      const card = el('titleCard');
      const fn = firstScene || _onStart;
      // A title card is cinematic the first time and an obstacle every time
      // after that, so a finished chapter gets a short one.
      if (delay == null && _completeId) {
        try { if (progress.isRevisit(_completeId)) delay = 900; } catch (_) {}
      }
      setTimeout(() => {
        card.classList.add('fading');
        setTimeout(() => { card.style.display = 'none'; if (fn) fn(); }, 700);
      }, delay || 3000);
    }

    // ---- MODAL-SAFE DIALOGUE ---------------------------------------
    // Hide any open puzzle modal while a dialogue plays, then restore it,
    // so dialogue (z-50) is never trapped behind a modal (z-200).
    function withModalDialogue(lines, after) {
      // The dialogue box sits at z-index 210, ABOVE puzzle modals (200), so it
      // no longer needs the old hide/re-show workaround. Hiding the modal made
      // the puzzle visibly vanish mid-solve (and re-render), so we just play
      // the dialogue over the top and leave the puzzle exactly as it was.
      dialogue.load(lines, after);
    }

    // ---- HINTS ------------------------------------------------------
    function initHints(opts) {
      _hints = {
        counts:  { ...opts.counts },
        max:     { ...opts.counts },
        banks:   opts.banks || {},
        names:   { r3mi: 'R-3MI', vtgm: 'V-TGM', guest: 'GAST', ...(opts.names || {}) },
        empty:   opts.empty || {},
        onOpen:  opts.onHintOpen  || null,   // e.g. pause a timer while reading
        onClose: opts.onHintClose || null,   // …resume it afterwards
      };
      showHintBar(true);
      updateHintBar();
    }
    function useHint(who) {
      if (!_hints) return;
      // A tap while a line is up advances it. Starting a hint here would
      // replace the running line's one continuation (a stage change, an
      // ending), and a double tap would spend two hints for one read.
      if (dialogueUp()) { try { dialogue.advance(); } catch (_) {} return; }
      const name = _hints.names[who] || who;
      const done = () => { if (_hints.onClose) _hints.onClose(); };
      if (_hints.onOpen) _hints.onOpen();
      if (_hints.counts[who] <= 0) {
        withModalDialogue([ _hints.empty[who] || { speaker: name, text: '…' } ], done);
        return;
      }
      const bank = _hints.banks[who] || [];
      const idx  = Math.min(_hints.max[who] - _hints.counts[who], bank.length - 1);
      _hints.counts[who]--;
      updateHintBar();
      const entry = bank[idx];
      if (!entry) { done(); return; }
      withModalDialogue([ typeof entry === 'string' ? { speaker: name, text: entry } : entry ], done);
    }
    function updateHintBar() {
      if (!_hints) return;
      const t = _hints.counts.r3mi + _hints.counts.vtgm + _hints.counts.guest;
      const c = el('hintCount'); if (c) c.textContent = `HINWEISE: ${t} VERFÜGBAR`;
      [['hintBtnR3MI','r3mi'], ['hintBtnVTGM','vtgm'], ['hintBtnGuest','guest']].forEach(([id, w]) => {
        const b = el(id); if (b) b.disabled = _hints.counts[w] <= 0;
      });
    }
    function showHintBar(v) { el('hintBar')?.classList.toggle('hidden', !v); }

    // ---- COMPLETION -------------------------------------------------
    function complete() {
      if (_completeId)  state.markChapterComplete(_completeId);
      if (_completeAch) { try { achievements.unlock(_completeAch); } catch (_) {} }
      try { audio.fanfare(); } catch (_) {}
      try { fx.flash('rgba(46,207,98,0.30)', 1100); } catch (_) {}
      try { achievements.checkPlatinum(); } catch (_) {}
      el('chapterComplete')?.classList.remove('hidden');
      const p = el('ccProgress');
      if (p) { const m = progress.mainProgress(); p.textContent = `FORTSCHRITT: ${m.done} / ${m.total} SEKTOREN`; }
    }

    return {
      build, start,
      setScene, clearHotspots, addHotspot, addProp, showRobots, showGuest, setProgress,
      showChoices, hideChoices, allSeen, choicesOpen, choicesDismissable,
      withModalDialogue,
      initHints, useHint, updateHintBar, showHintBar,
      complete,
    };
  })();


  // ═══════════════════════════════════════════════════════════════
  // OVERLAY UTILITIES
  // ═══════════════════════════════════════════════════════════════
  let _overlayOpener = null;

  function closeOverlay() {
    const open = document.querySelector('.overlay-panel:not(.hidden)');
    document.querySelectorAll('.overlay-panel').forEach(el => el.classList.add('hidden'));
    document.getElementById('overlayBackdrop')?.classList.add('hidden');
    // Put the keyboard back where the player left it.
    if (open && _overlayOpener && document.contains(_overlayOpener)) {
      try { _overlayOpener.focus(); } catch (_) {}
    }
    _overlayOpener = null;
  }

  // Every overlay opens the same way: remember who opened it, move focus in,
  // and let Escape put it away again.
  function _openOverlay(panel, back) {
    _overlayOpener = document.activeElement;
    panel.classList.remove('hidden');
    if (back) back.classList.remove('hidden');
    // The panel covers the backdrop, so clicking "outside the card" lands here
    // rather than on the backdrop. Close on it, once.
    if (!panel.dataset.dismissWired) {
      panel.dataset.dismissWired = '1';
      panel.addEventListener('click', ev => { if (ev.target === panel) closeOverlay(); });
    }
    const first = panel.querySelector('button, a[href], input, [tabindex]:not([tabindex="-1"])');
    if (first) { try { first.focus(); } catch (_) {} }
  }

  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (document.querySelector('.overlay-panel:not(.hidden)')) { e.preventDefault(); closeOverlay(); }
  });

  // Confirmed beta testers — one name per entry; add more here as they are confirmed.
  const BETA_TESTERS = ['hihatzz', 'TeamReiselustigen'];

  function showCredits() {
    // Built fresh every time so it works on chapter pages too, and so the guest
    // thanks only appear once the player has reached the end of the story.
    let back = document.getElementById('overlayBackdrop');
    if (!back) {
      back = document.createElement('div');
      back.className = 'overlay-backdrop hidden';
      back.id = 'overlayBackdrop';
      back.addEventListener('click', closeOverlay);
      document.body.appendChild(back);
    }
    let panel = document.getElementById('creditsOverlay');
    if (!panel) {
      panel = document.createElement('div');
      panel.className = 'overlay-panel hidden';
      panel.id = 'creditsOverlay';
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-label', 'Abspann');
      document.body.appendChild(panel);
    }

    const endgame = state.isChapterComplete('ch8');

    const role = (name, cls, roles, body) => `
      <section class="cr-role">
        <h3 class="cr-name ${cls}">${name}</h3>
        <p class="cr-roles sys-text">${roles}</p>
        <p class="cr-body">${body}</p>
      </section>`;

    const guests = endgame ? `
      <section class="cr-block">
        <h3 class="cr-head sys-text">GASTROBOTER-INSPIRATION</h3>
        <p class="cr-guests">
          <span class="cr-g1">F-RØ5CHI</span> · <span class="cr-g2">L-UX</span> · <span class="cr-g4">B-RADF1SH</span> ·
          <span class="cr-g5">T-FLON14</span> · <span class="cr-g6">ASP-1024</span> · <span class="cr-g8">FAX-N</span> ·
          <span class="cr-g7">AGN-H3R</span>
        </p>
        <p class="cr-body">Mit freundlicher Genehmigung der Avatare. Die Gasteinheiten sind
          liebevolle Erfindungen der Anlage — keine Abbildungen der Personen dahinter.</p>
      </section>` : '';

    panel.innerHTML = `
      <div class="overlay-card credits-card">
        <h2 class="overlay-title">${endgame ? 'ABSPANN' : 'CREDITS'}</h2>
        <div class="overlay-content credits-content">

          <section class="cr-block cr-title-block">
            <p class="cr-game">DIE KALIBRIERUNGSANLAGE II</p>
            <p class="cr-sub sys-text">„Die Reaktivierung"</p>
          </section>

          <section class="cr-block">
            <h3 class="cr-head sys-text">EIN PROJEKT VON</h3>
            <p class="cr-team"><span class="cr-team-a">Team</span><span class="cr-team-b">_Aperture</span></p>
          </section>

          ${role('R-3MI', 'accent-r3mi',
            'Rätseldesign · Geschichte · Dialoge · Musik · Kreative Leitung',
            'Verantwortlich für die Konzeption der Testkammern, den Aufbau und die Mechaniken ' +
            'der Rätsel, große Teile der Geschichte und Dialoge sowie die musikalische und ' +
            'kreative Ausrichtung der Anlage.')}

          ${role('V-TGM', 'accent-vtgm',
            'Geschichte · Dialoge · Kreatives Design',
            'Mitverantwortlich für Geschichte und Charaktere, Dialoge, kreative Ideen sowie die ' +
            'Gestaltung der Atmosphäre und Identität der Anlage.')}

          ${role('NOVA — CHATGPT VON OPENAI', 'cr-neutral',
            'Code-Entwicklung · Technisches Design · Systeme &amp; Umsetzung',
            'Unterstützung bei der technischen Umsetzung der kreativen Ideen von Team_Aperture: ' +
            'Aufbau und Entwicklung des Codes, Spiellogik, interaktive Systeme, Benutzerführung ' +
            'sowie die Übersetzung von Rätsel- und Geschichtskonzepten in funktionierende ' +
            'Spielmechaniken.')}

          ${role('CLAUDE — ANTHROPIC', 'cr-neutral',
            'Implementierung · Integration · Produktionsumsetzung',
            'Verantwortlich für die praktische Umsetzung und Integration großer Teile des ' +
            'entwickelten Codes in das Projekt, umfangreiche Revisionen sowie die technische ' +
            'Zusammenführung der einzelnen Kapitel zu einer spielbaren Gesamtanlage.')}

          <section class="cr-block">
            <h3 class="cr-head sys-text">ÜBER DIE ENTWICKLUNG</h3>
            <p class="cr-body">Die Kalibrierungsanlage II entstand aus der gemeinsamen kreativen
              Arbeit von R-3MI und V-TGM / Team_Aperture. Die Ideen, Rätsel, Geschichten,
              Charaktere und finalen kreativen Entscheidungen wurden von Team_Aperture entwickelt
              und geleitet.</p>
            <p class="cr-body">Für die technische Realisierung wurden ChatGPT (Nova) und Claude als
              KI-gestützte Entwicklungswerkzeuge eingesetzt. Sie halfen dabei, Ideen in Code zu
              übersetzen, Systeme aufzubauen, Varianten umzusetzen, Fehler zu beheben und die
              Anlage technisch zum Leben zu erwecken.</p>
            <p class="cr-body">KI war dabei Werkzeug und Entwicklungspartner – nicht Ursprung des
              Projekts.</p>
          </section>

          ${guests}

          <section class="cr-block">
            <h3 class="cr-head sys-text">BETA-TESTS // TEST &amp; FEEDBACK</h3>
            <p class="cr-guests cr-testers">${BETA_TESTERS.map(n => `<span>${String(n).replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]))}</span>`).join('<br>')}</p>
            <p class="cr-body">Vielen Dank fürs Testen, für Rückmeldungen und dafür, die Anlage
              vor der Veröffentlichung auf die Probe zu stellen.</p>
          </section>

          <section class="cr-block cr-foot">
            <p class="sys-text">Ein Team_Aperture Geocaching-Projekt.</p>
            <p class="sys-text">Dieses Spiel speichert keine personenbezogenen Daten.<br>
              Spielfortschritt wird lokal gespeichert.</p>
          </section>

        </div>
        <button class="ka-btn" onclick="GameEngine.closeOverlay()">[ SCHLIESSEN ]</button>
      </div>`;
    _openOverlay(panel, back);
    panel.querySelector('.credits-content').scrollTop = 0;
  }


  // ═══════════════════════════════════════════════════════════════
  // SPIELSTAND
  // Everything the player can do to their own save, in one place: see what
  // it holds, carry it to another device, and — spelled out rather than
  // implied — erase it.
  // ═══════════════════════════════════════════════════════════════
  function showSaveManager() {
    let back = document.getElementById('overlayBackdrop');
    if (!back) {
      back = document.createElement('div');
      back.className = 'overlay-backdrop hidden';
      back.id = 'overlayBackdrop';
      back.addEventListener('click', closeOverlay);
      document.body.appendChild(back);
    }
    let panel = document.getElementById('saveOverlay');
    if (!panel) {
      panel = document.createElement('div');
      panel.className = 'overlay-panel hidden';
      panel.id = 'saveOverlay';
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-label', 'Spielstand verwalten');
      document.body.appendChild(panel);
    }

    const mp       = progress.mainProgress();
    const chapters = mp.done, chTotal = mp.total;
    const sigs     = (state.get('signalsFound') || []).length;
    let achs = 0, achTotal = 0;
    try { const l = achievements.listed(); achTotal = l.length; achs = l.filter(a => achievements.isUnlocked(a.id)).length; } catch (_) {}
    const zst      = zentral.status();

    const warn = state.canPersist() ? '' : `
      <p class="sv-warn">Dieser Browser lässt zurzeit keine Speicherung zu — vermutlich
        privates Fenster oder blockierte Website-Daten. Du kannst weiterspielen, aber der
        Fortschritt ist beim Schließen des Tabs verloren. Sichere ihn unten als Code.</p>`;

    panel.innerHTML = `
      <div class="overlay-card save-card">
        <h2 class="overlay-title">SPIELSTAND</h2>
        <p class="overlay-subtitle sys-text">LOKALE ABLAGE // NUR IN DIESEM BROWSER</p>
        <div class="overlay-content save-content">
          ${warn}

          <section class="sv-block">
            <h3 class="sv-head sys-text">GESPEICHERT IST</h3>
            <ul class="sv-list">
              ${state.get('provenance') === 'beta'
                ? '<li>Herkunft: <b>TESTSUBJEKT · VORAB-LAUF</b></li>' : ''}
              <li>Abgeschlossene Sektoren: <b>${chapters} / ${chTotal}</b></li>
              <li>Gefundene Fremdsignale: <b>${sigs} / 5</b></li>
              <li>Freigeschaltete Erfolge: <b>${achs}${achTotal ? ' / ' + achTotal : ''}</b></li>
              <li>Zieldaten: <b>${{ bestaetigt: 'bestätigt', ausstehend: 'warten auf das Zentralsystem', neu: 'in Sektor 08 neu bestätigen', keine: 'noch nicht' }[zst]}</b></li>
            </ul>
          </section>

          <section class="sv-block">
            <h3 class="sv-head sys-text">SICHERN</h3>
            <p class="sv-note">Dieser Code enthält deinen gesamten Fortschritt. Kopiere ihn,
              um ihn auf einem anderen Gerät fortzusetzen.</p>
            <textarea class="sv-field" id="svExport" readonly rows="3"
                      aria-label="Sicherungscode">${state.exportSave()}</textarea>
            <button class="ka-btn" id="svCopy">[ CODE KOPIEREN ]</button>
          </section>

          <section class="sv-block">
            <h3 class="sv-head sys-text">WIEDERHERSTELLEN</h3>
            <p class="sv-note">Einen gesicherten Code einsetzen. Der aktuelle Fortschritt in
              diesem Browser wird dabei ersetzt.</p>
            <textarea class="sv-field" id="svImport" rows="3"
                      aria-label="Sicherungscode einsetzen"
                      placeholder="Code hier einfügen"></textarea>
            <button class="ka-btn" id="svLoad">[ EINSPIELEN ]</button>
            <p class="sv-msg" id="svMsg" role="status" aria-live="polite"></p>
          </section>

          <section class="sv-block sv-danger">
            <h3 class="sv-head sys-text">LÖSCHEN</h3>
            <p class="sv-note">Gelöscht werden: alle abgeschlossenen Sektoren, alle gefundenen
              Fremdsignale, alle Erfolge und die Zieldaten. Die Anlage
              startet danach wieder bei null. Das lässt sich nicht rückgängig machen — sichere
              vorher oben den Code.</p>
            <button class="ka-btn danger" id="svWipe">[ SPIELSTAND LÖSCHEN ]</button>
          </section>

        </div>
        <button class="ka-btn" onclick="GameEngine.closeOverlay()">[ SCHLIESSEN ]</button>
      </div>`;

    const msg = t => { const m = panel.querySelector('#svMsg'); if (m) m.textContent = t; };

    panel.querySelector('#svCopy')?.addEventListener('click', () => {
      const f = panel.querySelector('#svExport');
      f.select(); f.setSelectionRange(0, f.value.length);
      let done = false;
      try { done = document.execCommand('copy'); } catch (_) {}
      if (navigator.clipboard) {
        navigator.clipboard.writeText(f.value).then(
          () => msg('Code kopiert.'),
          () => msg(done ? 'Code kopiert.' : 'Kopieren nicht möglich — bitte von Hand markieren.'));
      } else {
        msg(done ? 'Code kopiert.' : 'Kopieren nicht möglich — bitte von Hand markieren.');
      }
    });

    panel.querySelector('#svLoad')?.addEventListener('click', () => {
      const t = panel.querySelector('#svImport').value;
      if (!t.trim()) { msg('Kein Code eingegeben.'); return; }
      const r = state.importSave(t);
      if (!r || !r.ok) { msg('Dieser Code ist unlesbar. Bitte vollständig einfügen.'); return; }
      // Say what actually arrived, including anything the consistency check
      // had to drop. A code that claims more than it can account for is
      // imported at the point it can account for — never at its own word.
      const parts = [`Übernommen: ${r.chapters} Sektoren, ${r.signals} Fremdsignale.`];
      if (r.dropped && r.dropped.length) {
        parts.push(`Nicht übernommen, weil der Spielstand dazu keinen Fortschritt enthält: ${r.dropped.join(', ')}.`);
      }
      if (r.edited) parts.push('Hinweis: Dieser Code wurde nach dem Export verändert.');
      msg(parts.join(' ') + ' Die Anlage startet neu …');
      setTimeout(() => location.reload(), r.dropped && r.dropped.length ? 2600 : 900);
    });

    // Two taps, and the second one only counts while the warning is on screen.
    const wipe = panel.querySelector('#svWipe');
    if (wipe) {
      let armed = false, timer = null;
      wipe.addEventListener('click', () => {
        if (armed) {
          try { state.reset(); } catch (_) {}
          try { sessionStorage.removeItem('ka2_session_boot_seen'); } catch (_) {}
          wipe.textContent = '[ GELÖSCHT … ]';
          setTimeout(() => location.reload(), 400);
          return;
        }
        armed = true;
        wipe.textContent = '[ WIRKLICH ALLES LÖSCHEN? NOCHMAL TIPPEN ]';
        clearTimeout(timer);
        timer = setTimeout(() => { armed = false; wipe.textContent = '[ SPIELSTAND LÖSCHEN ]'; }, 5000);
      });
    }

    _openOverlay(panel, back);
    panel.querySelector('.save-content').scrollTop = 0;
  }

  // A browser keeps a page silent until the player does something; the first
  // key press or touch counts as much as a click. Space/Enter through the
  // opening lines used to leave a chapter's track blocked for good.
  ['keydown', 'pointerdown'].forEach(ev => document.addEventListener(ev, () => {
    audio.resume();
    try { music._retry(); } catch (_) {}
  }, { passive: true }));
  document.addEventListener('click', e => {
    audio.resume();
    try { music._retry(); } catch (_) {}
    if (e.target?.id === 'overlayBackdrop') { closeOverlay(); return; }
    const btn = e.target.closest && e.target.closest('button');
    if (btn && !btn.disabled) audio.click();
  });


  // ═══════════════════════════════════════════════════════════════
  // INIT
  // ═══════════════════════════════════════════════════════════════
  (function init() {
    // Now that every module exists, let a finished save rebuild anything it
    // is missing (calibration lives below state, so this cannot run earlier).
    try { state.repair(); state.save(); } catch (_) {}
    audio.setMuted(!!state.setting('muted'));

    // §138: a browser that refuses to store anything is survivable, but the
    // player has to know before they spend an evening on it. Once per session.
    if (!state.canPersist()) {
      let told = false;
      try { told = !!sessionStorage.getItem('ka2_storage_warned'); } catch (_) {}
      if (!told) {
        try { sessionStorage.setItem('ka2_storage_warned', '1'); } catch (_) {}
        setTimeout(() => toasts.push(() => {
          const t = document.createElement('div');
          t.className = 'achievement-toast toast-warn';
          t.innerHTML = `
            <div class="toast-label">SPEICHER NICHT VERFÜGBAR</div>
            <div class="toast-title">⚠ Fortschritt wird nicht behalten</div>
            <div class="toast-desc">Dieser Browser lässt keine Website-Daten zu. Du kannst
              spielen, aber der Fortschritt bleibt nur in diesem Tab erhalten — beim
              Schließen ist alles weg. Unter [ SPIELSTAND ] gibt es einen
              Sicherungscode.</div>`;
          return t;
        }, 7000), 2000);
      }
    }
    const wake = () => audio.resume();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { try { progress.menuLink(); } catch (_) {} });
    else { try { progress.menuLink(); } catch (_) {} }
    document.addEventListener('pointerdown', wake);
    document.addEventListener('keydown', wake);

    // A page the browser kept alive (the back/forward cache) comes back with
    // its old copy of the save, and with whatever state its fade-out left on
    // it (a black screen after a door); the next write from it would put old
    // progress back over newer. Load it afresh instead — every sector resumes
    // from its checkpoint. A second tab that saves takes effect here as well.
    window.addEventListener('pageshow', e => { if (e.persisted) { try { location.reload(); } catch (_) {} } });
    window.addEventListener('storage', e => { if (e.key === null || e.key === SAVE_KEY) { try { state.refresh(); } catch (_) {} } });
    // "Erstkontakt — das System erwacht" belongs to the moment the player
    // actually enters the facility, not to the access page, where it used to
    // greet them before they had even signed in.
    if (state.get('firstPlay') && !/access\.html$/.test(location.pathname)) {
      state.set('firstPlay', false);
      setTimeout(() => achievements.unlock('first_boot'), 1200);
    }
  })();


  // ─── Public API ───────────────────────────────────────────────
  return {
    VERSION,
    SCHEMA,
    state,
    calibration,
    zentral,
    progress,
    toasts,
    achievements,
    signals,
    dialogue,
    scene,
    props,
    fx,
    puzzle,
    audio,
    music,
    chapter,
    closeOverlay,
    showCredits,
    showSaveManager,
  };

})();

// Top-level `const` lives in the global lexical scope but is NOT a property of
// `window`. Some call sites (and any inline on* handlers) look the engine up as
// `window.GameEngine`, so publish it explicitly.
if (typeof window !== 'undefined') window.GameEngine = GameEngine;
