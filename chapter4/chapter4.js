/**
 * ═══════════════════════════════════════════════════════════════
 * KAPITEL 04 — RÄTSELSEKTOR
 * Guest: B-RADF1SH — Verschlussprüfer. Calm, practical, patient.
 *        His authority is never claimed, only demonstrated: he has
 *        taken enough mechanisms apart to know how they usually fail.
 *
 * GROSS HEISST NICHT KOMPLIZIERT.
 *
 * The chapter is one continuous problem, not a chain of scenes. The
 * player walks into a workshop that is already running and inspects a
 * single large mechanism — DAS VIERFACH-SCHLOSS — made of four
 * subsystems that can be worked in almost any order:
 *
 *   MUSTER        the marking strip that feeds the rings' symbol wheel
 *   GEWICHT       the four counterweights the rings hang from
 *   TAKT          the four pistons that drive the rings
 *   AUSRICHTUNG   the gear train that decides which way they turn
 *
 * Each ring has exactly one plate, one counterweight, one piston and a
 * share of the train — that is what makes the four modules one machine.
 * Every subsystem hands the central lock a single reference value; the
 * final alignment is deliberately tiny once all four are in hand.
 *
 * Every instance is generated at runtime and rerolled until the shown
 * evidence forces exactly one reading. Nothing here is timed, nothing
 * punishes reading, and no optional object or conversation gates
 * progress.
 * ═══════════════════════════════════════════════════════════════
 */

const Chapter4 = (() => {
  'use strict';

  const CHAPTER_ID = 'ch4';
  const HINT_MAX   = 3;          // one shared ladder per module
  const WEIGH_MAX  = 5;          // balance runs before the beam must settle
  const TRAIN_LEN  = 5;          // couplings between drive and Laufring
  const PLATES     = 8;          // marking plates on the strip

  const SYM   = ['◆', '▲', '■', '●'];
  const SYMN  = ['RAUTE', 'DREIECK', 'QUADRAT', 'KREIS'];
  const ROMAN = ['I', 'II', 'III', 'IV'];

  const ORDER = ['pattern', 'weight', 'timing', 'orient'];
  const MOD = {
    pattern: { name:'MUSTER',      sub:'MARKIERSTRECKE',   out:'LEITZEICHEN'  },
    weight:  { name:'GEWICHT',     sub:'PRÜFWAAGE',        out:'LEITRING'     },
    timing:  { name:'TAKT',        sub:'KOLBENSTEUERUNG',  out:'KOLBENFOLGE'  },
    orient:  { name:'AUSRICHTUNG', sub:'GETRIEBEZUG',      out:'LAUFRICHTUNG' },
  };

  // ═══════════════════════════════════════════════════════════════
  // STATE
  // ═══════════════════════════════════════════════════════════════
  const S = {
    modules: {
      pattern: { solved:false, output:null, opened:0, fails:0 },
      weight:  { solved:false, output:null, opened:0, fails:0 },
      timing:  { solved:false, output:null, opened:0, fails:0 },
      orient:  { solved:false, output:null, opened:0, fails:0 },
    },
    finalSolved: false,
    finalFails:  0,
    sigFound:    false,
    froschiMentioned: false,
    started:     false,          // room is live
    ended:       false,
    revisit:     false,          // second visit: never re-run the ending
    seen:        {},             // hotspot examine counts
    talkSeen:    {},
    coaching:    { pool:{}, lastModule:null, switches:0 },
    hints:       { step:0, active:null, used:0, spent:{} },
    praise:      0,
    excuse:      0,
  };

  // live puzzle instances — built on first open, kept until solved
  const inst = { pattern:null, weight:null, timing:null, orient:null, final:null };

  let openModal = null;          // module key | 'final' | null
  let timers = [];
  let busy = false;

  function clearTimers() { timers.forEach(clearTimeout); timers = []; busy = false; }
  function later(fn, ms) { timers.push(setTimeout(fn, ms)); }

  // ═══════════════════════════════════════════════════════════════
  // SCENE HELPERS
  // ═══════════════════════════════════════════════════════════════
  function setScene(key) {
    const ph = document.getElementById('scenePh');
    if (ph) ph.dataset.scene = key;
  }
  function clearHotspots() { document.getElementById('sceneHotspots').innerHTML = ''; }

  function dialogueBusy() {
    const c = document.querySelector('.dlg-container');
    return !!(c && c.classList.contains('visible'));
  }

  /**
   * While dialogue runs, a tap in the scene advances it instead of starting a
   * new interaction — the dialogue box only covers the bottom strip and the
   * engine keeps a single completion callback, so a line started here would
   * silently discard whatever the running dialogue was going to do.
   */
  function guarded(fn) {
    return (...args) => {
      if (dialogueBusy()) { try { GameEngine.dialogue.advance(); } catch(_) {} return; }
      // a story choice is a question the room waits for; an optional talk
      // menu simply closes when the player turns to the room instead
      if (choicesOpen()) { if (!choicesDismissable()) return; hideChoices(); }
      return fn(...args);
    };
  }

  /** True while a choice menu is up (including its short fade-out). */
  function choicesOpen() {
    const o = document.getElementById('choiceOverlay');
    return !!(o && !o.classList.contains('hidden'));
  }
  /** True when the open menu is an optional conversation, not a story beat. */
  function choicesDismissable() {
    return document.getElementById('choiceOverlay')?.dataset.kind === 'talk';
  }

  function addHotspot(cfg) {
    if (cfg.prop && window.GameEngine && GameEngine.props) {
      const p = GameEngine.props.el(cfg.prop, {
        x:cfg.x, y:cfg.y, w:cfg.w, h:cfg.h,
        label:cfg.label, aria:cfg.aria, onClick:guarded(cfg.fn), cls:cfg.cls, anim:cfg.anim,
      });
      document.getElementById('sceneHotspots').appendChild(p);
      return p;
    }
    const el = document.createElement('button');
    el.className = 'hotspot' + (cfg.cls ? ' ' + cfg.cls : '');
    el.setAttribute('aria-label', cfg.aria || cfg.label || 'Interagieren');
    el.style.cssText = `left:${cfg.x}%;top:${cfg.y}%;width:${cfg.w||7}%;height:${cfg.h||7}%;`;
    if (cfg.label) {
      const lbl = document.createElement('span');
      lbl.className = 'hotspot-label'; lbl.textContent = cfg.label; el.appendChild(lbl);
    }
    el.addEventListener('click', guarded(cfg.fn));
    document.getElementById('sceneHotspots').appendChild(el);
    return el;
  }

  function addProp(cfg) {
    if (!(window.GameEngine && GameEngine.props)) return;
    document.getElementById('sceneHotspots').appendChild(
      GameEngine.props.el(cfg.prop, { x:cfg.x, y:cfg.y, w:cfg.w, h:cfg.h, cls:cfg.cls, anim:cfg.anim }));
  }

  function showRobots(v)   { document.getElementById('robotIcons').classList.toggle('hidden', !v); }
  function showBradfish(v) { document.getElementById('bradfishIcon').classList.toggle('hidden', !v); }
  function setProgress(pct){ const el = document.getElementById('reactProgress'); if (el) el.textContent = `REAKTIVIERUNG: ${pct} %`; }
  function playSound(src)  { try { GameEngine.audio.sfx(src); } catch(_) {} }
  function tone(o)         { try { GameEngine.audio.tone(o); } catch(_) {} }
  function say(lines, after) { GameEngine.dialogue.load(lines, after); }

  function bump(key) { S.seen[key] = (S.seen[key] || 0) + 1; return S.seen[key]; }
  function pick(bucket, n) {
    if (!bucket) return null;
    const keys = Object.keys(bucket).map(Number).sort((a,b) => a-b);
    if (!keys.length) return null;
    return bucket[keys.filter(k => k <= n).pop() ?? keys[0]];
  }
  function randInt(lo, hi) { return lo + Math.floor(Math.random() * (hi - lo + 1)); }
  function shuffle(a) {
    const r = a.slice();
    for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random()*(i+1)); [r[i],r[j]] = [r[j],r[i]]; }
    return r;
  }
  function solvedCount() { return ORDER.filter(k => S.modules[k].solved).length; }

  // ── RESUME ──────────────────────────────────────────────────
  // A reload in the middle of the workshop must not cost four subsystems.
  // Only what the player has actually earned is written down; the live puzzle
  // instances are cheap and get rebuilt the next time a module is opened.
  function saveState() {
    // Nothing to resume once the chapter is over, and a Nachsuche must not
    // leave a "finished" record behind for a save that has no such chapter.
    if (S.ended || S.finalSolved) return;
    try {
      const mods = {};
      ORDER.forEach(k => {
        const m = S.modules[k];
        mods[k] = { solved: m.solved, output: m.output, opened: m.opened, fails: m.fails };
      });
      GameEngine.state.chapter(CHAPTER_ID, {
        modules: mods,
        finalSolved: S.finalSolved,
        sigFound: S.sigFound,
        froschiMentioned: S.froschiMentioned,
        seen: S.seen,
        talkSeen: S.talkSeen,
        praise: S.praise,
        hints: S.hints.spent,
      });
    } catch (_) {}
  }

  function clearSavedState() {
    try { GameEngine.state.chapter(CHAPTER_ID, null); } catch (_) {}
  }

  // Returns true when there is something worth resuming.
  function restoreState() {
    let d = null;
    try { d = GameEngine.state.chapter(CHAPTER_ID); } catch (_) {}
    if (!d || typeof d !== 'object') return false;
    ORDER.forEach(k => {
      const m = d.modules && d.modules[k];
      if (!m) return;
      S.modules[k].solved = !!m.solved;
      S.modules[k].output = m.output === undefined ? null : m.output;
      S.modules[k].opened = m.opened | 0;
      S.modules[k].fails  = m.fails | 0;
    });
    S.finalSolved      = !!d.finalSolved;
    S.sigFound         = !!d.sigFound;
    S.froschiMentioned = !!d.froschiMentioned;
    S.seen             = (d.seen && typeof d.seen === 'object') ? d.seen : {};
    S.talkSeen         = (d.talkSeen && typeof d.talkSeen === 'object') ? d.talkSeen : {};
    S.praise           = d.praise | 0;
    S.hints.spent      = readSpent(d.hints);
    // A module that claims to be solved but kept no reference value would
    // leave the central lock unsolvable — treat it as unsolved instead.
    ORDER.forEach(k => { if (S.modules[k].solved && S.modules[k].output == null) S.modules[k].solved = false; });
    // saveState() only ever runs once the room is live, so a record proves the
    // introductions happened — a reload must not replay 29 lines of arrival
    // over a room that already shows the module that was opened
    return true;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }

  // ═══════════════════════════════════════════════════════════════
  // CHOICE — one shot, never an exhaust-all list
  // ═══════════════════════════════════════════════════════════════
  function askOnce(cfg) {
    const overlay = document.getElementById('choiceOverlay');
    const btns    = document.getElementById('choiceButtons');
    const prompt  = document.getElementById('choicePrompt');
    const hint    = document.getElementById('choiceHint');

    prompt.textContent = cfg.prompt || 'DEINE REAKTION:';
    hint.textContent   = cfg.hint   || '';
    overlay.dataset.kind = cfg.dismissable ? 'talk' : 'story';
    btns.innerHTML     = '';

    cfg.choices.forEach(c => {
      const btn = document.createElement('button');
      btn.className   = 'choice-btn' + (c.seen ? ' seen' : '');
      btn.textContent = c.label;
      btn.addEventListener('click', () => {
        // the same guard as every hotspot — a pick over a running line would
        // replace that line's continuation
        if (dialogueBusy()) { try { GameEngine.dialogue.advance(); } catch(_) {} return; }
        if (btn.dataset.used) return;
        btn.dataset.used = '1';
        c.seen = true;
        hideChoices();
        say(c.lines || [], () => { if (cfg.onPick) cfg.onPick(c.key); });
      });
      btns.appendChild(btn);
    });

    clearTimeout(choiceHideTimer);   // a menu re-opened mid-fade must not vanish
    overlay.classList.remove('hidden');
    requestAnimationFrame(() => {
      overlay.classList.add('visible');
      // the panel, not its first button: Tab reaches the options next and
      // one Space too many (the strip's own key) picks nothing
      overlay.querySelector('.choice-panel')?.focus({ preventScroll: true });
    });
  }
  let choiceHideTimer = null;
  function hideChoices() {
    const overlay = document.getElementById('choiceOverlay');
    overlay.classList.remove('visible');
    clearTimeout(choiceHideTimer);
    choiceHideTimer = setTimeout(() => overlay.classList.add('hidden'), 410);
  }

  // ═══════════════════════════════════════════════════════════════
  // TITLE CARD
  // ═══════════════════════════════════════════════════════════════
  function showTitleCard() {
    const card = document.getElementById('titleCard');
    const revisit = GameEngine.progress.isRevisit(CHAPTER_ID);
    const resume  = !revisit && restoreState();
    setTimeout(() => {
      card.classList.add('fading');
      setTimeout(() => {
        card.style.display = 'none';
        if (revisit) nachsuche();
        else if (resume) resumeWork();
        else arrival();
      }, 700);
    }, (revisit || resume) ? 900 : 3000);
  }

  // Back at the bench after a reload. The introductions already happened, so
  // the room simply picks up where it stood.
  function resumeWork() {
    S.started = true;
    setScene(sceneKey());
    showRobots(true);
    showBradfish(true);
    try { GameEngine.music.play('ch4_ambient'); } catch (_) {}
    loadRoom();
    const n = solvedCount();
    say([
      { speaker:'SYSTEM', text:`SEKTOR 04 — RÄTSELSEKTOR. ZENTRALVERSCHLUSS: ${n} / 4 REFERENZWERTE VERFÜGBAR.` },
      { speaker:'B-RADF1SH', text: n >= 3 ? '„Da bist du ja wieder. Fast fertig."' : '„Da bist du ja wieder. Steht alles noch."' },
    ]);
  }

  // Coming back to a workshop that is already running. The lock stands open,
  // the four subsystems are done, and the things worth a second look — the
  // bench, the drawings, that brown box nobody has claimed — are still here.
  function nachsuche() {
    S.revisit = true;
    Object.keys(S.modules).forEach(k => { S.modules[k].solved = true; S.modules[k].opened = 1; });
    S.finalSolved = true;
    S.started = true;
    try { S.sigFound = GameEngine.signals.isFound('sig_02'); } catch (_) {}
    setScene(sceneKey());
    showRobots(true);
    showBradfish(true);
    try { GameEngine.music.play('ch4_ambient'); } catch (_) {}
    loadRoom();
    GameEngine.progress.returnBar(CHAPTER_ID);
    say([
      { speaker:'SYSTEM', text:'SEKTOR 04 — RÄTSELSEKTOR. Der Zentralverschluss steht offen. In der Werkstatt läuft wieder das gleichmäßige Klacken von vorher.' },
      { speaker:'B-RADF1SH', text:'„Na? Was vergessen?"' },
      { speaker:'R-3MI', text:'„Wir schauen nur."' },
      { speaker:'B-RADF1SH', text:'„Machts nur. Ich bin eh da."' },
    ]);
  }

  // ═══════════════════════════════════════════════════════════════
  // ARRIVAL — the workshop is already running. No introduction scene,
  // no reaction gate, no question menu. He barely looks up.
  // ═══════════════════════════════════════════════════════════════
  function arrival() {
    setScene('werk-dim');
    clearHotspots();
    showRobots(true);
    showBradfish(false);
    try { GameEngine.music.play('ch4_ambient'); } catch(_) {}

    say([
      { speaker:'SYSTEM', text:'SEKTOR 04 — RÄTSELSEKTOR.' },
      { speaker:'SYSTEM', text:'*KLACK.*' },
      { speaker:'SYSTEM', text:'*KLACK.*' },
      { speaker:'SYSTEM', text:'*…KLACK.*' },
      { speaker:'R-3MI',  text:'„Oh."' },
      { speaker:'V-TGM',  text:'"He is still doing it."', subtitle:'Er macht es immer noch.' },
      { speaker:'SYSTEM', text:'Der Sektor ist keine Halle, sondern eine Werkstatt. Werkbänke, aufgeschraubte Gehäuse, Ersatzzahnräder nach Größe sortiert. An den Wänden hängen Risszeichnungen, jede zweite mit Korrekturen überklebt.' },
      { speaker:'SYSTEM', text:'In der Mitte steht ein Verschluss, der zu groß für den Raum wirkt. Vier Ringe, vier Kolben, vier Gegengewichte, ein Getriebezug, der einmal um alles herumläuft.' },
      { speaker:'SYSTEM', text:'Davor kniet eine Einheit mit einem Prüfhaken in der Hand. Sie dreht sich nicht um.' },
      { speaker:'B-RADF1SH', text:'„Wenn ihr durch die Tür wollt: zwei Minuten."' },
      { speaker:'R-3MI',  text:'„Das sagst du seit Jahren."' },
      { speaker:'B-RADF1SH', text:'„Dann war die Schätzung schlecht."' },
    ], competence);
  }

  function competence() {
    playSound('ch4_bradfish.mp3');
    say([
      { speaker:'SYSTEM', text:'Irgendwo im Verschluss setzt etwas aus. Ein Prüflauf startet von selbst.' },
      { speaker:'SYSTEM', text:'PRÜFLAUF 4-A. ANALYSE—' },
      { speaker:'B-RADF1SH', text:'„Feder links ist gebrochen."' },
      { speaker:'SYSTEM', text:'ANALYSE ABGESCHLOSSEN. FEDER L-02 DEFEKT.' },
      { speaker:'R-3MI',  text:'„Macht ihr das jetzt ALLE?!"' },
      { speaker:'B-RADF1SH', text:'„Was?"' },
      { speaker:'R-3MI',  text:'„Dinge wissen, bevor das System sie sagt."' },
      { speaker:'B-RADF1SH', text:'„Die Feder klingt seit letzter Woche falsch. Ist kein Kunststück."' },
      { speaker:'SYSTEM', text:'Er richtet sich auf. Jetzt sieht er dich an — kurz, freundlich, ohne Aufwand.' },
      { speaker:'B-RADF1SH', text:'„B-RADF1SH. Verschlussprüfer."' },
      { speaker:'B-RADF1SH', text:'„Das da ist das Vierfach-Schloss. Vier Teilsysteme. Ich hab drei davon schon mal auseinandergehabt."' },
      { speaker:'R-3MI',  text:'„Und?"' },
      { speaker:'B-RADF1SH', text:'„Und wieder zusammen. Falsch herum. Zweimal."' },
      { speaker:'SYSTEM', text:'Pause.' },
      { speaker:'B-RADF1SH', text:'„Nimm dir eins. Egal welches."' },
      { speaker:'R-3MI',  text:'„Das war überraschend wenig Widerstand."' },
      { speaker:'B-RADF1SH', text:'„Vier stehen vor einem Schloss. Wär dumm, nur zwei Hände zu benutzen."' },
    ], () => { S.started = true; showBradfish(true); loadRoom(); });
  }

  // ═══════════════════════════════════════════════════════════════
  // THE ROOM — everything is reachable from here, in any order.
  // ═══════════════════════════════════════════════════════════════
  function sceneKey() {
    if (S.finalSolved) return 'werk-open';
    const n = solvedCount();
    return n >= 4 ? 'werk-lit' : n >= 2 ? 'werk-warm' : 'werk-dim';
  }

  function loadRoom() {
    saveState();
    clearHotspots();
    setScene(sceneKey());
    setProgress(S.finalSolved ? 51 : 37 + solvedCount() * 3);

    // ── set dressing: a workshop, not a vault
    addProp({ prop:'light',   x:44, y:1,  w:12, h:8 });
    addProp({ prop:'light',   x:12, y:2,  w:10, h:7, cls:'prop-far' });
    addProp({ prop:'duct',    x:16, y:0,  w:52, h:6, cls:'prop-far' });
    addProp({ prop:'column',  x:0,  y:10, w:7,  h:58 });
    addProp({ prop:'column',  x:93, y:10, w:7,  h:58 });
    addProp({ prop:'cables',  x:64, y:4,  w:8,  h:20, cls:'prop-far' });
    addProp({ prop:'shelf',   x:22, y:26, w:10, h:30, cls:'prop-far' });
    addProp({ prop:'ladder',  x:67, y:8,  w:6,  h:38, cls:'prop-far' });
    addProp({ prop:'barrel',  x:2,  y:66, w:8,  h:15 });
    addProp({ prop:'crate',   x:88, y:70, w:12, h:14 });
    addProp({ prop:'debris',  x:52, y:86, w:15, h:8 });

    // ── the machine
    addHotspot({ prop:'c4_lock', cls:'prop-guest hs-lock' + (S.finalSolved ? ' hs-open' : ''),
      x:41, y:31, w:19, h:27,
      label: lockLabel(), aria:'Zentralverschluss untersuchen', fn:() => clickLock() });

    // ── the four subsystems, all present from the start
    addHotspot({ prop:'c4_muster',   cls:modCls('pattern'), x:7,  y:30, w:15, h:14,
      label: modLabel('pattern'), aria:'Markierstrecke untersuchen', fn:() => openModule('pattern') });
    addHotspot({ prop:'c4_waage',    cls:modCls('weight'),  x:4,  y:57, w:22, h:14,
      label: modLabel('weight'),  aria:'Prüfwaage untersuchen',      fn:() => openModule('weight') });
    addHotspot({ prop:'c4_takt',     cls:modCls('timing'),  x:73, y:27, w:18, h:15,
      label: modLabel('timing'),  aria:'Kolbensteuerung untersuchen',fn:() => openModule('timing') });
    addHotspot({ prop:'c4_getriebe', cls:modCls('orient'),  x:74, y:52, w:15, h:15,
      label: modLabel('orient'),  aria:'Getriebezug untersuchen',    fn:() => openModule('orient') });

    // ── things to look at while you think
    addHotspot({ prop:'c4_bench', x:30, y:62, w:17, h:14,
      label:'WERKBANK', aria:'Werkbank untersuchen', fn:() => examine('bank') });
    addHotspot({ prop:'c4_risse',  x:34, y:9,  w:10, h:15,
      label:'RISSZEICHNUNGEN', aria:'Risszeichnungen ansehen', fn:() => examine('plan') });
    addHotspot({ prop:'c4_hebel',  x:62, y:52, w:7,  h:24,
      label:'HEBEL', aria:'Unbeschrifteten Hebel untersuchen', fn:() => examine('hebel') });
    addHotspot({ prop:'c4_box',   cls:'prop-brown', x:13, y:76, w:13, h:15,
      label:'BRAUNER KASTEN', aria:'Braunen Kasten untersuchen', fn:() => examine('kasten') });

    // Once the lock is open the way on is an object in the room, so the
    // ending stays reachable whatever happened to the dialogue.
    if (S.finalSolved) {
      // on a Nachsuche the door simply leads on — the ending and its card
      // belong to the first walk-through
      addHotspot({ prop:'door', x:44, y:62, w:13, h:32,
        label:'SEKTOR 05', aria:'Sektor 05 betreten', fn: () => S.revisit ? onward('ch5') : finishChapter() });
    }
  }

  function onward(id) {
    const href = (() => {
      try { return GameEngine.progress.href(id); } catch (_) {
        const n = id.replace('ch', '');
        return `../chapter${n}/chapter${n}.html`;
      }
    })();
    try { GameEngine.fx.leave(href); } catch (_) { location.href = href; }
  }

  function lockLabel() {
    if (S.finalSolved) return 'ZENTRALVERSCHLUSS · OFFEN';
    return `ZENTRALVERSCHLUSS · ${solvedCount()} / 4`;
  }
  function modCls(key) {
    const m = S.modules[key];
    return 'hs-mod ' + (m.solved ? 'hs-done' : m.opened ? 'hs-work' : 'hs-idle');
  }
  function modLabel(key) {
    const m = S.modules[key];
    const mark = m.solved ? '✔' : m.opened ? '◐' : '○';
    return `${mark} ${MOD[key].name}`;
  }

  // ═══════════════════════════════════════════════════════════════
  // LOOKING AROUND — investigation and puzzle are the same phase
  // ═══════════════════════════════════════════════════════════════
  const SCENE_LINES = {
    bank: {
      1: [
        { speaker:'SYSTEM', text:'Eine Werkbank. Prüfhaken, Fühlerlehren, drei verschiedene Schraubenschlüssel in derselben Größe. Alles liegt so, wie es jemand hinlegt, der es gleich wieder braucht.' },
        { speaker:'B-RADF1SH', text:'„Kannst alles anfassen. Kaputtmachen kannst du hier nichts mehr."' },
      ],
      2: [
        { speaker:'SYSTEM', text:'In einer Ecke der Bank liegt ein Zahnrad mit abgebrochenen Zähnen. Daneben ein zweites, gleich groß, offensichtlich neu.' },
        { speaker:'B-RADF1SH', text:'„Das alte hab ich noch. Man vergleicht besser mit was."' },
      ],
      4: [
        { speaker:'R-3MI',  text:'„Warum liegt hier so viel herum?"' },
        { speaker:'B-RADF1SH', text:'„Weil ich noch nicht fertig bin."' },
      ],
    },
    plan: {
      1: [
        { speaker:'SYSTEM', text:'Risszeichnungen des Verschlusses, mehrfach überklebt. Auf der obersten steht in großer Handschrift: JEDER RING HAT GENAU EIN VON ALLEM.' },
        { speaker:'B-RADF1SH', text:'„Eine Platte, ein Gewicht, ein Kolben, ein Stück Getriebe. Vier Ringe, vier Mal dasselbe. Wenn du einen verstanden hast, verstehst du alle."' },
      ],
      2: [
        { speaker:'SYSTEM', text:'Auf einem der überklebten Blätter schimmert eine ältere Fassung durch: der halbe Verschluss, dreimal durchgestrichen.' },
        { speaker:'B-RADF1SH', text:'„Erste Idee. War zu klug."' },
        { speaker:'R-3MI',  text:'„Zu klug ist doch gut?"' },
        { speaker:'B-RADF1SH', text:'„Nicht, wenn es keiner mehr reparieren kann."' },
      ],
      3: [
        { speaker:'V-TGM', text:'"Every correction is in the same hand."', subtitle:'Jede Korrektur ist von derselben Hand.' },
        { speaker:'B-RADF1SH', text:'„War ja keiner da."' },
      ],
    },
    hebel: {
      1: [
        { speaker:'SYSTEM', text:'Ein unbeschrifteter Hebel an der Seitenwand. Frisch geölt.' },
        { speaker:'R-3MI',  text:'„Was passiert, wenn ich den Hebel ziehe?"' },
        { speaker:'B-RADF1SH', text:'„Weiß ich nicht."' },
        { speaker:'R-3MI',  text:'„Du bist hier der Experte!"' },
        { speaker:'B-RADF1SH', text:'„Deshalb zieh ich ihn nicht."' },
      ],
      2: [
        { speaker:'R-3MI',  text:'„Ich könnte ihn ganz kurz—"' },
        { speaker:'B-RADF1SH', text:'„Nein."' },
        { speaker:'R-3MI',  text:'„Du hast nicht mal hingeschaut."' },
        { speaker:'B-RADF1SH', text:'„Muss ich nicht."' },
      ],
      3: [
        { speaker:'V-TGM',  text:'"It is not connected to anything."', subtitle:'Er ist an nichts angeschlossen.' },
        { speaker:'B-RADF1SH', text:'„Doch."' },
        { speaker:'R-3MI',  text:'„AN WAS?"' },
        { speaker:'B-RADF1SH', text:'„Weiß ich nicht."' },
      ],
      5: [
        { speaker:'SYSTEM', text:'Der Hebel ist immer noch geölt. Er wartet, wie alles hier.' },
      ],
    },
  };

  function examine(key) {
    if (key === 'kasten') return examineKasten();
    const n = bump(key);
    const lines = pick(SCENE_LINES[key], n);
    if (lines) say(lines);
  }

  // sig_02 — optional, never gated, and not his property
  function examineKasten() {
    const n = bump('kasten');
    if (S.sigFound) {
      say([
        { speaker:'SYSTEM', text:'Der braune Kasten sendet weiter. Kurz, gleichmäßig, an niemanden.' },
        { speaker:'B-RADF1SH', text:'„Lass ihn."' },
      ]);
      return;
    }
    // Latch before any dialogue runs — a lost callback must not lose the find.
    S.sigFound = true;
    saveState();
    try { GameEngine.signals.find('sig_02'); } catch(_) {}
    say([
      { speaker:'SYSTEM', text:'Unter der Werkbank, halb hinter Geröll: eine braune Plastikbox. Kratzer, alte Wasserflecken, kein Werkstattzeichen.' },
      { speaker:'B-RADF1SH', text:'„Hm."' },
      { speaker:'R-3MI',  text:'„Kennst du das?"' },
      { speaker:'B-RADF1SH', text:'„Nein."' },
      { speaker:'V-TGM',  text:'"Leave it."', subtitle:'Lass es.' },
      { speaker:'R-3MI',  text:'„Sieht alt aus."' },
      { speaker:'B-RADF1SH', text:'„Ist es."' },
      { speaker:'SYSTEM', text:'Im Inneren blinkt schwach ein Sender.' },
      { speaker:'V-TGM',  text:'"…the brown box still transmits. internal clearance expired. from the inside this no longer works…"', subtitle:'…der braune Kasten sendet noch. Interne Freigabe erloschen. Von innen geht das nicht mehr.' },
      { speaker:'SYSTEM', text:'Stille in der Werkstatt.' },
      { speaker:'B-RADF1SH', text:'„Nicht meins."' },
      { speaker:'SYSTEM', text:'Dann greift er wieder nach dem Prüfhaken.' },
    ]);
  }

  // ═══════════════════════════════════════════════════════════════
  // THE CENTRAL LOCK
  // ═══════════════════════════════════════════════════════════════
  function clickLock() {
    const n = bump('lock');
    if (S.revisit) {
      say([
        { speaker:'SYSTEM', text:'ZENTRALVERSCHLUSS: 4 / 4 REFERENZWERTE VERFÜGBAR. SYNCHRONISATION ABGESCHLOSSEN.' },
        { speaker:'B-RADF1SH', text:'„Steht. Bleibt auch."' },
        { speaker:'R-3MI',  text:'„Du klingst fast zufrieden."' },
        { speaker:'B-RADF1SH', text:'„Fast."' },
      ]);
      return;
    }
    if (S.finalSolved) { finishChapter(); return; }
    if (solvedCount() === 4) { openFinal(); return; }

    if (n === 1) {
      say([
        { speaker:'SYSTEM', text:'DAS VIERFACH-SCHLOSS. Vier Ringe übereinander, jeder mit vier Zeichen auf dem Kranz. Darum herum alles, was die Ringe bewegt: eine Markierstrecke, vier Gegengewichte, vier Kolben, ein Getriebezug.' },
        { speaker:'R-3MI',  text:'„Das ist unmöglich."' },
        { speaker:'B-RADF1SH', text:'„Nein."' },
        { speaker:'R-3MI',  text:'„Du hast noch gar nicht hingeschaut."' },
        { speaker:'B-RADF1SH', text:'„Unmöglich sieht anders aus."' },
        { speaker:'SYSTEM', text:'ZENTRALVERSCHLUSS: 0 / 4 REFERENZWERTE VERFÜGBAR. SYNCHRONISATION UNVOLLSTÄNDIG.' },
        { speaker:'B-RADF1SH', text:'„Jedes Teilsystem spuckt einen Wert aus. Vier Werte, dann redet der Verschluss mit dir."' },
        { speaker:'B-RADF1SH', text:'„Vorher nicht. Ist keine Bosheit, ist Bauart."' },
      ]);
      return;
    }

    const have = solvedCount();
    const status = { speaker:'SYSTEM', text:`ZENTRALVERSCHLUSS: ${have} / 4 REFERENZWERTE VERFÜGBAR. SYNCHRONISATION UNVOLLSTÄNDIG.` };
    const tail = {
      0: [{ speaker:'B-RADF1SH', text:'„Nicht hier. Da drüben."' }],
      1: [{ speaker:'B-RADF1SH', text:'„Einer steht. Der Rest steht deshalb noch nicht."' }],
      2: [{ speaker:'R-3MI',  text:'„Halb!"' },
          { speaker:'B-RADF1SH', text:'„Halb."' }],
      3: [{ speaker:'B-RADF1SH', text:'„Einer fehlt."' },
          { speaker:'R-3MI',  text:'„Welcher?"' },
          { speaker:'B-RADF1SH', text:'„Der, der noch dunkel ist."' }],
    }[have] || [];
    say([status, ...tail]);
  }

  // ═══════════════════════════════════════════════════════════════
  // MODULE FRAME — one modal, four faces, always closable
  // ═══════════════════════════════════════════════════════════════
  function el(id) { return document.getElementById(id); }

  function closeModal() {
    clearTimers();
    if (inst.timing) inst.timing.firing = -1;   // a STEUERLAUF cut short must not stay lit
    openModal = null;
    el('modModal').classList.add('hidden');
    el('hintBar').classList.add('hidden');
    S.hints.active = null;
    if (S.started) loadRoom();
  }

  function openModule(key) {
    if (openModal) closeModal();
    const m = S.modules[key];

    if (S.coaching.lastModule && S.coaching.lastModule !== key && !m.solved) S.coaching.switches++;
    S.coaching.lastModule = key;

    if (m.solved) { showSolvedModule(key); return; }

    m.opened++;
    if (!inst[key]) inst[key] = buildInstance(key);
    if (!inst[key]) {                       // generator gave up — never dead-end
      say([{ speaker:'B-RADF1SH', text:'„Das Teil hakt gerade. Nimm ein anderes, ich schau mir das an."' }]);
      return;
    }

    openModal = key;
    S.hints.active = key;
    S.hints.step   = S.hints.spent[key] | 0;
    updateHintBar();

    el('modModal').classList.remove('hidden');
    el('hintBar').classList.remove('hidden');
    el('modLabel').textContent = `TEILSYSTEM ${ROMAN[ORDER.indexOf(key)]} — ${MOD[key].sub}`;
    el('modTitle').textContent = MOD[key].name;
    el('modSub').textContent   = `LIEFERT: ${MOD[key].out}`;
    setStatus('', '');   // the last module's status (a green "solved", a running check) is not this one's
    render();
    if (m.opened === 1) introLines(key);
  }

  function showSolvedModule(key) {
    openModal = key;
    el('modModal').classList.remove('hidden');
    el('hintBar').classList.add('hidden');
    el('modLabel').textContent = `TEILSYSTEM ${ROMAN[ORDER.indexOf(key)]} — ${MOD[key].sub}`;
    el('modTitle').textContent = MOD[key].name;
    el('modSub').textContent   = 'ABGESCHLOSSEN';
    el('modBody').innerHTML =
      `<div class="vs-done">
         <p class="vs-done-mark sys-text">TEILSYSTEM STEHT</p>
         <p class="vs-done-out sys-text">${MOD[key].out}</p>
         ${S.modules[key].output == null ? '' : `<p class="vs-done-val">${esc(outputText(key))}</p>`}
       </div>`;
    setStatus('DER WERT IST IM ZENTRALVERSCHLUSS HINTERLEGT.', 'ok');
    el('modActions').innerHTML = `<button class="ka-btn small" data-act="close">[ ZURÜCK ]</button>`;
  }

  function setStatus(text, type) {
    const s = el('modStatus');
    if (!s) return;
    s.textContent = text;
    s.className = 'puzzle-status sys-text' + (type ? ' ' + type : '');
  }

  function buildInstance(key) {
    if (key === 'pattern') return buildPattern();
    if (key === 'weight')  return buildWeight();
    if (key === 'timing')  return buildTiming();
    if (key === 'orient')  return buildOrient();
    return null;
  }

  const INTRO = {
    pattern: [
      { speaker:'SYSTEM', text:'Die Markierstrecke. Acht Prüfplatten in einer Reihe, gestempelt von zwei Markierköpfen, die abwechselnd zuschlagen. Drei Platten sind nicht mehr zu lesen.' },
      { speaker:'B-RADF1SH', text:'„Eine davon ist die Abnahmeplatte. Was da draufsteht, geht an den Zeichenkranz."' },
      { speaker:'R-3MI',  text:'„Und die anderen zwei?"' },
      { speaker:'B-RADF1SH', text:'„Sind kaputt. Kommt vor."' },
    ],
    weight: [
      { speaker:'SYSTEM', text:'Die Prüfwaage. Vier Gegengewichte, für jeden Ring eines. Alle sehen gleich aus. Keines wiegt gleich viel.' },
      { speaker:'B-RADF1SH', text:'„Der Ring am schwersten Gegengewicht ist der Leitring. Der Verschluss will wissen, welcher das ist."' },
      { speaker:'B-RADF1SH', text:'„Die Waage setzt sich nach fünf Läufen. Danach muss sie sich beruhigen."' },
      { speaker:'R-3MI',  text:'„Wie lange?"' },
      { speaker:'B-RADF1SH', text:'„Länger als du."' },
    ],
    timing: [
      { speaker:'SYSTEM', text:'Die Kolbensteuerung. Vier Kolben, vier Takte, jeder Kolben genau einmal pro Umlauf. Die Steuerkurve ist ausgeschlagen — die Reihenfolge ist ihr nicht mehr anzusehen.' },
      { speaker:'B-RADF1SH', text:'„Steht aber im Protokoll. Nicht als Reihenfolge. Als Bemerkungen."' },
      { speaker:'R-3MI',  text:'„Warum nicht einfach als Reihenfolge?"' },
      { speaker:'B-RADF1SH', text:'„Weil das Protokoll aufschreibt, was auffällt. Nicht, was praktisch wäre."' },
    ],
    orient: [
      { speaker:'SYSTEM', text:'Der Getriebezug. Vom Antrieb bis zum Laufring, sechs Glieder, dazwischen Zahneingriffe und Riemen. Ein Glied ist so abgenutzt, dass man nicht mehr sieht, was es ist.' },
      { speaker:'B-RADF1SH', text:'„Dafür hat jemand eine Prüfmarke eingeschlagen. Weiter hinten. Die stimmt."' },
      { speaker:'R-3MI',  text:'„Woher weißt du das?"' },
      { speaker:'B-RADF1SH', text:'„Weil ich sie eingeschlagen hab."' },
    ],
  };
  function introLines(key) { say(INTRO[key]); }

  function outputText(key) {
    const v = S.modules[key].output;
    if (v === null || v === undefined) return '—';
    if (key === 'pattern') return `${SYM[v]}  ${SYMN[v]}`;
    if (key === 'weight')  return `RING ${ROMAN[v]}`;
    if (key === 'timing')  return v.map(r => ROMAN[r]).join('  →  ');
    if (key === 'orient')  return v > 0 ? '↻  IM UHRZEIGERSINN' : '↺  GEGEN DEN UHRZEIGERSINN';
    return '—';
  }

  // ═══════════════════════════════════════════════════════════════
  // MODULE A — MUSTER
  // Two marking heads take turns on one strip. Five readable plates,
  // one blank output slot, two ruined plates — and the blank never sits
  // next to only readable neighbours, so the strip has to be read as a
  // rule rather than copied from next door.
  // Both heads step the same amount along the Zeichenkranz. A strip ships
  // only if every fair way to read "two heads, taking turns" that fits the
  // five readable plates names the same symbol for the Abnahme.
  // ═══════════════════════════════════════════════════════════════
  const STRIP_READINGS = (() => {
    const r = [], P = Array.from({ length: PLATES }, (_, i) => i);
    for (let e = 0; e < 4; e++) for (let c1 = 0; c1 < 4; c1++)          // each head its own steady step
      for (let o = 0; o < 4; o++) for (let c2 = 0; c2 < 4; c2++)        // (c1 === c2 is the strip's real rule)
        r.push(P.map(i => i % 2 ? (o + c2 * (i >> 1)) % 4 : (e + c1 * (i >> 1)) % 4));
    for (let m = 0; m < 64; m++)  r.push(P.map(i => (m >> 2 * (i % 3)) & 3));   // a motif of three, repeated
    for (let m = 0; m < 256; m++) r.push(P.map(i => (m >> 2 * (i % 4)) & 3));   // a motif of four, repeated
    for (let s = 0; s < 4; s++) for (let d = 0; d < 4; d++) for (let g = 0; g < 4; g++)
      r.push(P.map(i => (s + d * i + g * i * (i - 1) / 2) % 4));                // a jump that grows by g each time
    return r;
  })();

  function strip(s0, a, b, n) {
    const r = [s0];
    for (let i = 1; i < n; i++) r.push((r[i-1] + (i % 2 === 1 ? a : b)) % 4);
    return r;
  }

  function buildPattern() {
    for (let t = 0; t < 500; t++) {
      const a = randInt(0, 3), b = randInt(0, 3);
      if (a === b) continue;
      const seq = strip(randInt(0, 3), a, b, PLATES);

      const out = randInt(3, 6);
      const rest = [];
      for (let i = 1; i < PLATES; i++) if (i !== out) rest.push(i);
      const dmg = shuffle(rest).slice(0, 2);
      if (!dmg.includes(out - 1) && !dmg.includes(out + 1)) continue;

      const hidden = new Set([out, ...dmg]);
      const vis = [];
      for (let i = 0; i < PLATES; i++) if (!hidden.has(i)) vis.push(i);

      const fits = new Set();
      for (const q of STRIP_READINGS) if (vis.every(i => q[i] === seq[i])) fits.add(q[out]);
      if (fits.size !== 1) continue;

      return { seq, out, dmg, pickSym: null };
    }
    // ~47 % of tries pass, so 500 misses never happen — but if they did, a
    // checked strip beats a dead module. Every symbol shifted keeps it clean.
    return { seq: strip(randInt(0, 3), 1, 2, PLATES), out: 4, dmg: [3, 6], pickSym: null };
  }

  function renderPattern() {
    const p = inst.pattern;
    const cells = [];
    for (let i = 0; i < PLATES; i++) {
      if (i === p.out) {
        const s = p.pickSym;
        cells.push(
          `<div class="mus-plate mus-out${s === null ? '' : ' set'}">
             <span class="mus-idx sys-text">${i + 1}</span>
             <span class="mus-glyph">${s === null ? '▽' : SYM[s]}</span>
             <span class="mus-name sys-text">${s === null ? 'ABNAHME' : SYMN[s]}</span>
           </div>`);
      } else if (p.dmg.includes(i)) {
        cells.push(
          `<div class="mus-plate mus-dmg">
             <span class="mus-idx sys-text">${i + 1}</span>
             <span class="mus-glyph">▨</span>
             <span class="mus-name sys-text">UNLESERLICH</span>
           </div>`);
      } else {
        cells.push(
          `<div class="mus-plate">
             <span class="mus-idx sys-text">${i + 1}</span>
             <span class="mus-glyph">${SYM[p.seq[i]]}</span>
             <span class="mus-name sys-text">${SYMN[p.seq[i]]}</span>
           </div>`);
      }
    }
    return `
      <p class="vs-note sys-text">MARKIERSTRECKE — ZWEI KÖPFE, ABWECHSELND. PLATTE ${p.out + 1} IST DIE ABNAHME.</p>
      <div class="mus-strip">${cells.join('')}</div>
      <p class="vs-note sys-text">ZEICHEN EINSETZEN:</p>
      <div class="vs-chiprow">` +
      SYM.map((g, i) =>
        `<button class="vs-chip vs-chip-sym${p.pickSym === i ? ' on' : ''}" data-act="pat-sym" data-sym="${i}">
           <span class="vs-chip-glyph">${g}</span><span class="vs-chip-name sys-text">${SYMN[i]}</span>
         </button>`).join('') +
      `</div>
      <p class="vs-kranz sys-text">ZEICHENKRANZ: ◆ → ▲ → ■ → ● → ◆</p>`;
  }

  // ═══════════════════════════════════════════════════════════════
  // MODULE B — GEWICHT
  // Four counterweights, all different, five runs of the balance. The
  // beam re-tares after a wrong ranking, so a wrong answer costs nothing
  // but the walk back.
  // ═══════════════════════════════════════════════════════════════
  function buildWeight() {
    const order = shuffle([0, 1, 2, 3]);        // heaviest first
    const rankOf = [];
    order.forEach((ring, i) => { rankOf[ring] = i; });
    // known: every pair weighed so far → the heavier ring of the two
    return { rankOf, left: WEIGH_MAX, log: [], known: {}, sel: [], tilt: 0, rank: [null,null,null,null] };
  }

  function renderWeight() {
    const w = inst.weight;
    const pan = i => (w.sel[i] === undefined ? '—' : ROMAN[w.sel[i]]);
    return `
      <p class="vs-note sys-text">PRÜFWAAGE — LÄUFE ÜBRIG: ${w.left} / ${WEIGH_MAX}</p>
      <div class="vs-balance" data-tilt="${w.tilt}">
        <div class="vs-pan vs-pan-l"><span class="vs-pan-val">${pan(0)}</span></div>
        <div class="vs-beam"><span class="vs-fulcrum">▲</span></div>
        <div class="vs-pan vs-pan-r"><span class="vs-pan-val">${pan(1)}</span></div>
      </div>
      <div class="vs-chiprow">` +
      [0,1,2,3].map(r =>
        `<button class="vs-chip${w.sel.includes(r) ? ' on' : ''}" data-act="w-sel" data-ring="${r}">
           <span class="vs-chip-glyph">${ROMAN[r]}</span><span class="vs-chip-name sys-text">GEGENGEWICHT</span>
         </button>`).join('') +
      `</div>
      <div class="vs-inline">
        <button class="ka-btn small" data-act="w-run"${w.sel.length === 2 && (w.left > 0 || weighedBefore(w)) ? '' : ' disabled'}>[ WIEGEN ]</button>
        <button class="ka-btn small" data-act="w-clear">[ WAAGE LEEREN ]</button>
      </div>
      <ol class="vs-log">` +
      (w.log.length ? w.log.map(l => `<li>${esc(l)}</li>`).join('')
                    : `<li class="vs-log-empty">NOCH KEINE WÄGUNG.</li>`) +
      `</ol>
      <p class="vs-note sys-text">RANGFOLGE EINTRAGEN:</p>` +
      renderOrderRows(['SCHWERSTE', 'ZWEITE', 'DRITTE', 'LEICHTESTE'], w.rank, 'w-rank');
  }

  function renderOrderRows(labels, guess, act) {
    return `<div class="vs-order">` + labels.map((lab, k) =>
      `<div class="vs-order-row">
         <span class="vs-order-lab sys-text">${lab}</span>
         <div class="vs-order-opts">` +
         [0,1,2,3].map(r =>
          `<button class="vs-slot${guess[k] === r ? ' on' : ''}" data-act="${act}" data-slot="${k}" data-ring="${r}"
                   aria-label="${lab}: ${ROMAN[r]}">${ROMAN[r]}</button>`).join('') +
         `</div>
       </div>`).join('') + `</div>`;
  }

  function assignSlot(arr, slot, ring) {
    if (arr[slot] === ring) { arr[slot] = null; return; }
    for (let i = 0; i < arr.length; i++) if (arr[i] === ring) arr[i] = null;
    arr[slot] = ring;
  }

  // ═══════════════════════════════════════════════════════════════
  // MODULE C — TAKT
  // Four pistons, four beats. The log records remarks, not an order.
  // Every generated set is pruned until each remark is load-bearing.
  // ═══════════════════════════════════════════════════════════════
  const CLUE = {
    before:  { test:(p,c) => p[c.a] <  p[c.b], text:c => `KOLBEN ${ROMAN[c.a]} läuft vor KOLBEN ${ROMAN[c.b]}.` },
    imm:     { test:(p,c) => p[c.b] === p[c.a] + 1, text:c => `KOLBEN ${ROMAN[c.a]} läuft unmittelbar vor KOLBEN ${ROMAN[c.b]}.` },
    // „…liegt genau ein Takt“ read as „one beat apart“ (neighbours) to a beta tester
    gap:     { test:(p,c) => Math.abs(p[c.a] - p[c.b]) === 2, text:c => `Zwischen KOLBEN ${ROMAN[c.a]} und KOLBEN ${ROMAN[c.b]} läuft genau ein anderer Kolben.` },
    notadj:  { test:(p,c) => Math.abs(p[c.a] - p[c.b]) !== 1, text:c => `KOLBEN ${ROMAN[c.a]} und KOLBEN ${ROMAN[c.b]} laufen nicht direkt nacheinander.` },
    notbeat: { test:(p,c) => p[c.a] !== c.n, text:c => `KOLBEN ${ROMAN[c.a]} läuft nicht im ${c.n + 1}. Takt.` },
    edge:    { test:(p,c) => p[c.a] === 0 || p[c.a] === 3, text:c => `KOLBEN ${ROMAN[c.a]} läuft im ersten oder im letzten Takt.` },
    inner:   { test:(p,c) => p[c.a] === 1 || p[c.a] === 2, text:c => `KOLBEN ${ROMAN[c.a]} läuft weder zuerst noch zuletzt.` },
  };
  const PERMS = (() => {
    const out = [];
    const rec = (cur, left) => {
      if (!left.length) { out.push(cur); return; }
      left.forEach((v, i) => rec(cur.concat([v]), left.filter((_, j) => j !== i)));
    };
    rec([], [0,1,2,3]);
    return out;
  })();
  function posOf(perm) { const p = []; perm.forEach((piston, beat) => { p[piston] = beat; }); return p; }
  function holds(clues, pos) { return clues.every(c => CLUE[c.t].test(pos, c)); }
  function countFits(clues) { return PERMS.filter(pm => holds(clues, posOf(pm))).length; }

  function buildTiming() {
    for (let t = 0; t < 800; t++) {
      const perm = shuffle([0,1,2,3]);
      const pos  = posOf(perm);

      const all = [];
      for (let a = 0; a < 4; a++) {
        for (let b = 0; b < 4; b++) {
          if (a === b) continue;
          ['before','imm','gap','notadj'].forEach(kind => {
            const c = { t:kind, a, b };
            if (CLUE[kind].test(pos, c)) all.push(c);
          });
        }
        for (let n = 0; n < 4; n++) {
          const c = { t:'notbeat', a, n };
          if (CLUE.notbeat.test(pos, c)) all.push(c);
        }
        ['edge','inner'].forEach(kind => {
          const c = { t:kind, a };
          if (CLUE[kind].test(pos, c)) all.push(c);
        });
      }

      const bag = shuffle(all);
      const chosen = [];
      for (const c of bag) {
        chosen.push(c);
        if (countFits(chosen) === 1) break;
      }
      if (countFits(chosen) !== 1) continue;

      for (let i = chosen.length - 1; i >= 0; i--) {
        const trial = chosen.filter((_, k) => k !== i);
        if (trial.length && countFits(trial) === 1) chosen.splice(i, 1);
      }
      if (chosen.length < 3 || chosen.length > 5) continue;

      return { perm, clues: shuffle(chosen), order: [null,null,null,null], firing: -1 };
    }
    return null;
  }

  function renderTiming() {
    const t = inst.timing;
    return `
      <p class="vs-note sys-text">TAKTPROTOKOLL — VIER KOLBEN, VIER TAKTE, JEDER GENAU EINMAL.</p>
      <ol class="vs-log vs-clues">` +
      t.clues.map(c => `<li>${esc(CLUE[c.t].text(c))}</li>`).join('') +
      `</ol>
      <div class="vs-pistons">` +
      [0,1,2,3].map(i =>
        `<div class="vs-piston${t.firing === i ? ' fire' : ''}">
           <span class="vs-piston-rod"></span>
           <span class="vs-piston-lab sys-text">${ROMAN[i]}</span>
         </div>`).join('') +
      `</div>
      <p class="vs-note sys-text">KOLBENFOLGE EINTRAGEN:</p>` +
      renderOrderRows(['TAKT 1','TAKT 2','TAKT 3','TAKT 4'], t.order, 't-slot');
  }

  // ═══════════════════════════════════════════════════════════════
  // MODULE D — AUSRICHTUNG
  // Six elements, five couplings. The drive direction is stamped on the
  // housing and one element further down carries a test mark, so the
  // worn coupling is always reachable from both sides.
  // ═══════════════════════════════════════════════════════════════
  const LINK = {
    zahn:   { flip:-1, name:'ZAHNEINGRIFF',       glyph:'⟡⟡' },
    riemen: { flip: 1, name:'RIEMEN',             glyph:'═══' },
    kreuz:  { flip:-1, name:'RIEMEN, GEKREUZT',   glyph:'═╳═' },
  };
  const ELEM = ['ANTRIEB', 'VORGELEGE', 'ZWISCHENRAD', 'SPINDEL', 'KUPPLUNG', 'LAUFRING'];

  function buildOrient() {
    const kinds = ['zahn', 'riemen', 'kreuz'];
    const types = Array.from({ length: TRAIN_LEN }, () => kinds[randInt(0, 2)]);
    const dirs  = [1];
    types.forEach(k => dirs.push(dirs[dirs.length - 1] * LINK[k].flip));

    const worn = randInt(0, TRAIN_LEN - 2);          // never the last coupling
    const mark = randInt(worn + 1, TRAIN_LEN - 1);   // never the Laufring itself

    const guess = dirs.map((d, i) => (i === 0 || i === mark) ? d : null);
    return { types, dirs, worn, mark, guess };
  }

  function renderOrient() {
    const o = inst.orient;
    const rows = [];
    for (let i = 0; i < ELEM.length; i++) {
      const fixed = (i === 0 || i === o.mark);
      const d = o.guess[i];
      const badge = i === 0 ? 'ANTRIEBSSCHILD' : i === o.mark ? 'PRÜFMARKE' : '';
      rows.push(
        `<div class="vs-elem${fixed ? ' fixed' : ''}">
           <span class="vs-elem-name sys-text">${ELEM[i]}${badge ? ` <em>${badge}</em>` : ''}</span>
           <div class="vs-elem-dir">` +
           (fixed
             ? `<span class="vs-dir on locked">${d > 0 ? '↻' : '↺'}</span>`
             : `<button class="vs-dir${d === 1 ? ' on' : ''}" data-act="o-dir" data-idx="${i}" data-dir="1"  aria-label="${ELEM[i]} im Uhrzeigersinn">↻</button>
                <button class="vs-dir${d === -1 ? ' on' : ''}" data-act="o-dir" data-idx="${i}" data-dir="-1" aria-label="${ELEM[i]} gegen den Uhrzeigersinn">↺</button>`) +
           `</div>
         </div>`);
      if (i < TRAIN_LEN) {
        const worn = i === o.worn;
        rows.push(
          `<div class="vs-link${worn ? ' worn' : ''}">
             <span class="vs-link-glyph">${worn ? '?' : LINK[o.types[i]].glyph}</span>
             <span class="vs-link-name sys-text">${worn ? 'ABGENUTZT — NICHT LESBAR' : LINK[o.types[i]].name}</span>
           </div>`);
      }
    }
    return `
      <p class="vs-note sys-text vs-tafel-mini">MERKTAFEL — ZAHNEINGRIFF KEHRT DIE DREHRICHTUNG UM · RIEMEN BEHÄLT SIE · GEKREUZTER RIEMEN KEHRT SIE UM</p>
      <div class="vs-train">${rows.join('')}</div>`;
  }

  // ═══════════════════════════════════════════════════════════════
  // ZENTRALABGLEICH — the small step at the end of the big machine
  // ═══════════════════════════════════════════════════════════════
  function finalRings() {
    const sym  = S.modules.pattern.output;
    const lead = S.modules.weight.output;
    const seq  = S.modules.timing.output;
    const dir  = S.modules.orient.output;
    const start = seq.indexOf(lead);
    const rings = [null, null, null, null];
    for (let k = 0; k < 4; k++) {
      const ring = seq[(start + k) % 4];
      rings[ring] = (((sym + dir * k) % 4) + 4) % 4;
    }
    return rings;
  }

  function openFinal() {
    if (openModal) closeModal();
    if (solvedCount() < 4) return;
    if (!inst.final) inst.final = { set: [0,0,0,0] };

    openModal = 'final';
    S.hints.active = 'final';
    S.hints.step   = S.hints.spent.final | 0;
    updateHintBar();

    el('modModal').classList.remove('hidden');
    el('hintBar').classList.remove('hidden');
    el('modLabel').textContent = 'ZENTRALVERSCHLUSS';
    el('modTitle').textContent = 'ZENTRALABGLEICH';
    el('modSub').textContent   = 'ALLE TEILSYSTEME STABIL';
    setStatus('', '');
    render();

    if (!S.seen.finalIntro) {
      S.seen.finalIntro = 1;
      say([
        { speaker:'SYSTEM', text:'ALLE TEILSYSTEME STABIL. ZENTRALABGLEICH MÖGLICH.' },
        { speaker:'SYSTEM', text:'Der halbe Raum hört auf zu rappeln. Vier Ringe stehen still und warten.' },
        { speaker:'R-3MI',  text:'„Und jetzt kommt das große Ding, ja? Jetzt kommt das RICHTIG große Ding."' },
        { speaker:'B-RADF1SH', text:'„Jetzt kommt die Verschlusstafel."' },
        { speaker:'R-3MI',  text:'„Das klingt nach einem großen Ding."' },
        { speaker:'B-RADF1SH', text:'„Es sind vier Zeilen."' },
      ]);
    }
  }

  function renderFinal() {
    const f = inst.final;
    const ref = [
      ['LEITZEICHEN',  outputText('pattern')],
      ['LEITRING',     outputText('weight')],
      ['KOLBENFOLGE',  outputText('timing')],
      ['LAUFRICHTUNG', outputText('orient')],
    ];
    return `
      <div class="vs-tafel">
        <p class="vs-tafel-h sys-text">VERSCHLUSSTAFEL</p>
        <ol class="vs-tafel-list">
          <li>Der <b>LEITRING</b> trägt das <b>LEITZEICHEN</b>.</li>
          <li>Von dort weiter in der <b>KOLBENFOLGE</b>, Ring für Ring — jeder Kolben sitzt an dem Ring mit seiner Nummer (Kolben II an Ring II).</li>
          <li>Jeder Schritt rückt <b>ein</b> Zeichen im Zeichenkranz weiter.</li>
          <li>Die <b>LAUFRICHTUNG</b> sagt wohin: ↻ vorwärts, ↺ rückwärts.</li>
        </ol>
        <p class="vs-kranz sys-text">ZEICHENKRANZ: ◆ → ▲ → ■ → ● → ◆</p>
      </div>
      <div class="vs-ref">` +
      ref.map(([k, v]) => `<div class="vs-ref-row"><span class="sys-text">${k}</span><span class="vs-ref-val">${esc(v)}</span></div>`).join('') +
      `</div>
      <p class="vs-note sys-text">RINGE STELLEN — ANTIPPEN SCHALTET WEITER:</p>
      <div class="vs-rings">` +
      [0,1,2,3].map(r =>
        `<button class="vs-ring" data-act="f-ring" data-ring="${r}" aria-label="Ring ${ROMAN[r]}: ${SYMN[f.set[r]]}">
           <span class="vs-ring-num sys-text">RING ${ROMAN[r]}</span>
           <span class="vs-ring-glyph">${SYM[f.set[r]]}</span>
           <span class="vs-ring-name sys-text">${SYMN[f.set[r]]}</span>
         </button>`).join('') +
      `</div>`;
  }

  // ═══════════════════════════════════════════════════════════════
  // RENDER + INPUT
  // ═══════════════════════════════════════════════════════════════
  function render() {
    if (!openModal) return;
    const body = el('modBody');
    const acts = el('modActions');

    if (openModal === 'final') {
      body.innerHTML = renderFinal();
      acts.innerHTML =
        `<button class="ka-btn primary" data-act="f-check">[ ABGLEICH ]</button>
         <button class="ka-btn small" data-act="f-reset">[ RINGE NULLEN ]</button>
         <button class="ka-btn small" data-act="close">[ ZURÜCK ]</button>`;
      return;
    }

    const key = openModal;
    body.innerHTML =
      key === 'pattern' ? renderPattern() :
      key === 'weight'  ? renderWeight()  :
      key === 'timing'  ? renderTiming()  : renderOrient();

    const check = { pattern:'pat-check', weight:'w-check', timing:'t-check', orient:'o-check' }[key];
    const reset = { pattern:'pat-reset', weight:'w-reset', timing:'t-reset', orient:'o-reset' }[key];
    acts.innerHTML =
      `<button class="ka-btn primary" data-act="${check}"${busy ? ' disabled' : ''}>[ PRÜFEN ]</button>
       <button class="ka-btn small" data-act="${reset}">[ ZURÜCKSETZEN ]</button>
       <button class="ka-btn small" data-act="close">[ ZURÜCK ]</button>`;
  }

  function onModalClick(ev) {
    const btn = ev.target.closest('[data-act]');
    if (!btn || btn.disabled) return;
    const act  = btn.dataset.act;
    const ring = btn.dataset.ring !== undefined ? +btn.dataset.ring : null;
    const slot = btn.dataset.slot !== undefined ? +btn.dataset.slot : null;

    if (act === 'close') { closeModal(); return; }
    if (busy) return;

    switch (act) {
      // ── MUSTER
      case 'pat-sym':
        inst.pattern.pickSym = +btn.dataset.sym;
        setStatus('', '');
        render();
        break;
      case 'pat-reset':
        inst.pattern.pickSym = null;
        setStatus('ABNAHMEPLATTE GELEERT.', '');
        render();
        break;
      case 'pat-check': checkPattern(); break;

      // ── GEWICHT
      case 'w-sel': {
        const w = inst.weight;
        const at = w.sel.indexOf(ring);
        if (at >= 0) w.sel.splice(at, 1);
        else if (w.sel.length < 2) w.sel.push(ring);
        else w.sel = [w.sel[1], ring];
        w.tilt = 0;
        render();
        break;
      }
      case 'w-clear': inst.weight.sel = []; inst.weight.tilt = 0; render(); break;
      case 'w-run':   runBalance(); break;
      case 'w-rank':  assignSlot(inst.weight.rank, slot, ring); setStatus('', ''); render(); break;
      case 'w-reset': inst.weight.rank = [null,null,null,null]; setStatus('RANGFOLGE GELEERT. DIE WÄGUNGEN BLEIBEN.', ''); render(); break;
      case 'w-check': checkWeight(); break;

      // ── TAKT
      case 't-slot':  assignSlot(inst.timing.order, slot, ring); setStatus('', ''); render(); break;
      case 't-reset': inst.timing.order = [null,null,null,null]; setStatus('KOLBENFOLGE GELEERT. DAS PROTOKOLL BLEIBT.', ''); render(); break;
      case 't-check': checkTiming(); break;

      // ── AUSRICHTUNG
      case 'o-dir':
        inst.orient.guess[+btn.dataset.idx] = +btn.dataset.dir;
        setStatus('', '');
        render();
        break;
      case 'o-reset': {
        const o = inst.orient;
        o.guess = o.dirs.map((d, i) => (i === 0 || i === o.mark) ? d : null);
        setStatus('GETRIEBEZUG GELEERT.', '');
        render();
        break;
      }
      case 'o-check': checkOrient(); break;

      // ── ZENTRALABGLEICH
      case 'f-ring':  inst.final.set[ring] = (inst.final.set[ring] + 1) % 4; setStatus('', ''); render(); break;
      case 'f-reset': inst.final.set = [0,0,0,0]; setStatus('RINGE AUF ANFANG.', ''); render(); break;
      case 'f-check': checkFinal(); break;
    }
  }

  // ═══════════════════════════════════════════════════════════════
  // CHECKS
  // ═══════════════════════════════════════════════════════════════
  function checkPattern() {
    const p = inst.pattern;
    if (p.pickSym === null) { setStatus('DIE ABNAHMEPLATTE IST NOCH LEER.', 'warn'); return; }
    if (p.pickSym !== p.seq[p.out]) { wrong('pattern', 'DER STEMPEL PASST NICHT IN DIE REIHE.'); return; }
    solveModule('pattern', p.seq[p.out]);
  }

  // ── What the log already knows ──────────────────────────────────
  // Four rings have 24 possible orders; the log rules some of them out.
  // Five weighings always suffice with a good strategy (that is the
  // minimum for four), but a player can spend runs on pairs the log already
  // decides and end up at 0 / 5 with two orders still open. The balance
  // never makes them guess: it tracks what is still open.
  const pairKey = (x, y) => [x, y].sort().join();
  const PERMS4 = (() => { const out = []; const go = (a, rest) => { if (!rest.length) { out.push(a); return; }
    rest.forEach((v, i) => go(a.concat(v), rest.filter((_, j) => j !== i))); }; go([], [0,1,2,3]); return out; })();
  /** every order (heaviest first) that agrees with every weighing so far */
  function ordersLeft(w) {
    return PERMS4.filter(o => Object.entries(w.known).every(([k, heavier]) => {
      const [a, b] = k.split(',').map(Number), lighter = heavier === a ? b : a;
      return o.indexOf(heavier) < o.indexOf(lighter);
    }));
  }
  /** does the log already decide which of x, y is heavier (directly or by chain)? */
  function decided(w, x, y) {
    const left = ordersLeft(w);
    return left.every(o => o.indexOf(x) < o.indexOf(y)) || left.every(o => o.indexOf(y) < o.indexOf(x));
  }
  const weighedBefore = w => w.sel.length === 2 && w.known[pairKey(w.sel[0], w.sel[1])] !== undefined;

  function runBalance() {
    const w = inst.weight;
    if (w.sel.length !== 2) return;
    const [x, y] = w.sel;
    const k = pairKey(x, y);

    // The same pair again reads the log back — it costs nothing, and it is
    // also why a double tap can no longer spend two runs on one question.
    if (w.known[k] !== undefined) {
      w.tilt = w.known[k] === x ? -1 : 1;
      setStatus('SCHON GEWOGEN — STEHT IM PROTOKOLL. KOSTET KEINEN LAUF.', '');
      render();
      return;
    }
    if (w.left <= 0) return;

    const wasDecided = decided(w, x, y);
    w.left--;
    const heavier = w.rankOf[x] < w.rankOf[y] ? x : y;
    const lighter = heavier === x ? y : x;
    w.known[k] = heavier;
    w.tilt = heavier === x ? -1 : 1;
    w.log.push(`WÄGUNG ${w.log.length + 1} — ${ROMAN[heavier]} senkt sich gegen ${ROMAN[lighter]}.`);
    playSound('ch4_balance.mp3');
    tone({ freq: 190, type:'triangle', dur: 0.16, vol: 0.07 });

    const open = ordersLeft(w).length;
    if (open === 1 && !wasDecided) {
      setStatus('LAUF ABGESCHLOSSEN. DAS PROTOKOLL LEGT DIE RANGFOLGE JETZT FEST.', 'ok');
    } else if (open > 1 && w.left <= 0) {
      // Out of runs with the order still open: the beam settles and gives
      // exactly one more run, as often as needed. Never a forced guess.
      w.left = 1;
      setStatus('DIE WAAGE SETZT SICH. DAS PROTOKOLL REICHT NOCH NICHT — EIN WEITERER LAUF FREI.', 'warn');
    } else if (wasDecided) {
      setStatus(`LAUF ABGESCHLOSSEN. DAS ERGEBNIS STAND SCHON IM PROTOKOLL. ${w.left} ÜBRIG.`, 'warn');
    } else {
      setStatus(`LAUF ABGESCHLOSSEN. ${w.left} ÜBRIG.`, '');
    }
    render();
  }

  function checkWeight() {
    const w = inst.weight;
    if (w.rank.some(v => v === null)) { setStatus('DIE RANGFOLGE IST NOCH UNVOLLSTÄNDIG.', 'warn'); return; }
    const ok = w.rank.every((ring, k) => w.rankOf[ring] === k);
    if (!ok) {
      // The beam re-tares: a wrong ranking hands the runs back instead of
      // taking anything away.
      w.left = WEIGH_MAX;
      w.sel  = [];
      w.tilt = 0;
      wrong('weight', 'DIE WAAGE WIDERSPRICHT. SIE HAT SICH NEU EINGEPENDELT — LÄUFE WIEDER FREI.');
      return;
    }
    solveModule('weight', w.rank[0]);
  }

  function checkTiming() {
    const t = inst.timing;
    if (t.order.some(v => v === null)) { setStatus('DIE KOLBENFOLGE IST NOCH UNVOLLSTÄNDIG.', 'warn'); return; }
    busy = true;
    render();
    setStatus('STEUERLAUF…', '');
    t.order.forEach((piston, beat) => {
      later(() => {
        t.firing = piston;
        render();
        tone({ freq: 150 + beat * 30, type:'square', dur: 0.08, vol: 0.06 });
      }, beat * 300);
    });
    later(() => {
      t.firing = -1;
      busy = false;
      const ok = t.order.every((piston, beat) => t.perm[beat] === piston);
      if (!ok) { render(); wrong('timing', 'DIE STEUERKURVE STOLPERT. DAS PROTOKOLL WIDERSPRICHT.'); return; }
      solveModule('timing', t.perm.slice());
    }, 4 * 300 + 260);
  }

  function checkOrient() {
    const o = inst.orient;
    if (o.guess.some(v => v === null)) { setStatus('IM ZUG FEHLT NOCH EINE DREHRICHTUNG.', 'warn'); return; }
    const ok = o.guess.every((d, i) => d === o.dirs[i]);
    if (!ok) { wrong('orient', 'DER ZUG BLOCKIERT. IRGENDWO ZIEHEN ZWEI GEGENEINANDER.'); return; }
    solveModule('orient', o.dirs[TRAIN_LEN]);
  }

  function checkFinal() {
    const want = finalRings();
    const got  = inst.final.set;
    if (want.every((v, i) => v === got[i])) { solveFinal(); return; }
    S.finalFails++;
    setStatus('DIE RINGE GREIFEN NICHT INEINANDER.', 'error');
    playSound('ch4_reject.mp3');
    tone({ freq: 120, type:'sawtooth', dur: 0.2, vol: 0.07 });
    if (S.finalFails % 2 === 1) say(excuseLines());
  }

  // ═══════════════════════════════════════════════════════════════
  // OUTCOMES — respectful when wrong, understated when right
  // ═══════════════════════════════════════════════════════════════
  const EXCUSES = [
    [ { speaker:'R-3MI', text:'„Okay. Das war—"' },
      { speaker:'B-RADF1SH', text:'„Ein Versuch."' } ],
    [ { speaker:'B-RADF1SH', text:'„Lass stehen."' },
      { speaker:'SYSTEM', text:'Du wartest auf den Rest des Satzes.' },
      { speaker:'B-RADF1SH', text:'„Jetzt wissen wir wenigstens, was es nicht ist."' } ],
    [ { speaker:'V-TGM', text:'"Not that one."', subtitle:'Das nicht.' },
      { speaker:'B-RADF1SH', text:'„Auch gut."' } ],
    [ { speaker:'B-RADF1SH', text:'„Hm."' },
      { speaker:'SYSTEM', text:'Er schaut nicht mal hoch.' },
      { speaker:'B-RADF1SH', text:'„Nochmal."' } ],
  ];
  function excuseLines() { return EXCUSES[S.excuse++ % EXCUSES.length]; }

  function wrong(key, msg) {
    const m = S.modules[key];
    m.fails++;
    setStatus(msg, 'error');
    playSound('ch4_reject.mp3');
    tone({ freq: 120, type:'sawtooth', dur: 0.2, vol: 0.07 });
    render();
    if (m.fails % 2 === 1) say(excuseLines());
  }

  const PRAISE = ['„Passt."', '„Sitzt."', '„Gut."', '„Mhm."'];

  function solveModule(key, output) {
    // Latch first: the reference value must survive a lost callback.
    const m = S.modules[key];
    if (m.solved) return;
    m.solved = true;
    m.output = output;
    inst[key] = null;
    saveState();

    clearTimers();
    playSound('ch4_module.mp3');
    tone({ freq: 320, type:'sine', dur: 0.5, vol: 0.09, glideTo: 470 });
    try { GameEngine.fx.flash('rgba(243,198,35,0.13)'); } catch(_) {}

    showSolvedModule(key);
    el('hintBar').classList.add('hidden');
    S.hints.active = null;

    const n = solvedCount();
    const lines = [
      { speaker:'SYSTEM', text:`TEILSYSTEM ${MOD[key].name} STABIL. ${MOD[key].out} HINTERLEGT.` },
      { speaker:'SYSTEM', text:`ZENTRALVERSCHLUSS: ${n} / 4 REFERENZWERTE VERFÜGBAR.` },
      { speaker:'B-RADF1SH', text: PRAISE[S.praise++ % PRAISE.length] },
    ];
    if (n === 1) {
      lines.push({ speaker:'R-3MI', text:'„Du kannst ruhig beeindruckter sein."' });
      lines.push({ speaker:'B-RADF1SH', text:'„Bin ich."' });
    } else if (n === 2) {
      lines.push({ speaker:'SYSTEM', text:'Irgendwo im Verschluss legt sich ein Riegel um. Zwei Ringe stehen jetzt fest.' });
    } else if (n === 3) {
      lines.push({ speaker:'R-3MI', text:'„Drei! DREI!"' });
      lines.push({ speaker:'B-RADF1SH', text:'„Vier sind vier."' });
    } else if (n === 4) {
      lines.push({ speaker:'SYSTEM', text:'Der Getriebezug läuft zum ersten Mal ganz durch. Die vier Ringe richten sich aus und bleiben stehen.' });
      lines.push({ speaker:'B-RADF1SH', text:'„So. Jetzt ist es klein."' });
    }
    say(lines);
  }

  function solveFinal() {
    if (S.finalSolved) return;
    clearTimers();
    // Persist before anything narrative runs.
    S.finalSolved = true;
    try { GameEngine.state.markChapterComplete(CHAPTER_ID); } catch(_) {}
    // earned with the completion — a reload during the ending must not lose it
    try { GameEngine.achievements.unlock('ch4_complete'); } catch(_) {}
    clearSavedState();

    closeModal();
    inst.final = null;
    setScene('werk-open');
    setProgress(51);
    loadRoom();

    playSound('ch4_lock_open.mp3');
    try { GameEngine.fx.flash('rgba(255,224,140,0.3)'); } catch(_) {}
    tone({ freq: 200, type:'sine', dur: 1.6, vol: 0.12, glideTo: 460 });

    say([
      { speaker:'SYSTEM', text:'Die vier Ringe rasten nacheinander ein. Vier Klicks, gleichmäßig, fast leise.' },
      { speaker:'SYSTEM', text:'ZENTRALVERSCHLUSS OFFEN. SEKTOR 05 — LANGSTRECKE — FREIGEGEBEN.' },
      { speaker:'R-3MI',  text:'„Das war’s?!"' },
      { speaker:'B-RADF1SH', text:'„Mhm."' },
      { speaker:'R-3MI',  text:'„Das Ding ist DREI METER HOCH!"' },
      { speaker:'B-RADF1SH', text:'„Groß heißt nicht kompliziert."' },
    ], finalResponse);
  }

  const FINAL_REPLIES = [
    { key:'hard', label:'[ Das war schwierig. ]', lines:[
      { speaker:'B-RADF1SH', text:'„War es."' },
      { speaker:'SYSTEM', text:'Pause.' },
      { speaker:'B-RADF1SH', text:'„Sauber gemacht."' },
    ] },
    { key:'imposs', label:'[ Ich dachte kurz, das wäre unmöglich. ]', lines:[
      { speaker:'B-RADF1SH', text:'„War es nicht."' },
      { speaker:'SYSTEM', text:'Pause.' },
      { speaker:'B-RADF1SH', text:'„Nur groß."' },
    ] },
    { key:'passt', label:'[ „Passt"? Mehr kriege ich nicht? ]', lines:[
      { speaker:'B-RADF1SH', text:'„Passt ist viel."' },
      { speaker:'R-3MI',  text:'„Von ihm schon."' },
      { speaker:'B-RADF1SH', text:'„Mhm."' },
    ] },
    // it says OPTIONAL, so there is a way past it without saying anything
    { key:'go', label:'[ WEITER ]', lines:[] },
  ];

  function finalResponse() {
    askOnce({
      prompt: 'DEINE ANTWORT:',
      hint:   'OPTIONAL.',
      choices: FINAL_REPLIES,
      onPick: () => backToWork(),
    });
  }

  function backToWork() {
    say([
      ...froschiLines(true),
      { speaker:'SYSTEM', text:'Hinter dem geöffneten Verschluss liegt der Durchgang zur Langstrecke.' },
      { speaker:'R-3MI',  text:'„Kommst du nicht?"' },
      { speaker:'B-RADF1SH', text:'„Nein."' },
      { speaker:'SYSTEM', text:'*CLANK.*' },
      { speaker:'B-RADF1SH', text:'„Jetzt weiß ich, wo’s klemmt."' },
      { speaker:'V-TGM',  text:'"We just opened it."', subtitle:'Wir haben es gerade geöffnet.' },
      { speaker:'B-RADF1SH', text:'„Eben."' },
      { speaker:'SYSTEM', text:'Er kniet schon wieder vor dem Mechanismus, den Prüfhaken in der Hand. Irgendwo dahinter läuft ein Zahnrad an, das seit Jahren stillstand.' },
    ], finishChapter);
  }

  function finishChapter() {
    if (S.ended) return;
    S.ended = true;
    try { GameEngine.state.markChapterComplete(CHAPTER_ID); } catch(_) {}
    clearSavedState();
    try { GameEngine.achievements.unlock('ch4_complete'); } catch(_) {}
    try { GameEngine.audio.fanfare(); } catch(_) {}
    el('chapterComplete').classList.remove('hidden');
    el('ccProgress').textContent =
      `FORTSCHRITT: ${GameEngine.progress.mainProgress().done} / ${GameEngine.progress.mainProgress().total} SEKTOREN`;
    setTimeout(() => el('ccEnter')?.focus(), 700);
  }

  // ═══════════════════════════════════════════════════════════════
  // TALKING TO THE ROOM
  // ═══════════════════════════════════════════════════════════════
  const TALK = {
    bradfish: [
      { key:'job', label:'[ Was machst du hier eigentlich? ]', lines:[
        { speaker:'B-RADF1SH', text:'„Verschlüsse prüfen. Wenn einer klemmt, schau ich, wo."' },
        { speaker:'R-3MI',  text:'„Und wenn keiner klemmt?"' },
        { speaker:'B-RADF1SH', text:'„Dann klemmt bald einer."' },
      ] },
      { key:'built', label:'[ Hast du das Schloss gebaut? ]', lines:[
        { speaker:'B-RADF1SH', text:'„Nein."' },
        { speaker:'SYSTEM', text:'Pause.' },
        { speaker:'B-RADF1SH', text:'„Ich repariere lieber. Beim Bauen darf man sich alles ausdenken. Beim Reparieren muss man verstehen, was schon da ist."' },
        { speaker:'V-TGM',  text:'"That is harder."', subtitle:'Das ist schwerer.' },
        { speaker:'B-RADF1SH', text:'„Ist ehrlicher."' },
      ] },
      { key:'alone', label:'[ Arbeitest du immer allein? ]', lines:[
        { speaker:'B-RADF1SH', text:'„Nicht gern."' },
        { speaker:'B-RADF1SH', text:'„Vier Augen sehen manchmal wirklich mehr als zwei."' },
        { speaker:'R-3MI',  text:'„Wir haben hier technisch gesehen—"' },
        { speaker:'V-TGM',  text:'"Don’t count them."', subtitle:'Zähl sie nicht.' },
      ] },
      { key:'stuck', label:'[ Wirst du nie wütend, wenn was nicht geht? ]', lines:[
        { speaker:'B-RADF1SH', text:'„Doch."' },
        { speaker:'SYSTEM', text:'Pause.' },
        { speaker:'B-RADF1SH', text:'„Dann leg ich es hin und mach was anderes. Kommt meistens von selbst zurück."' },
        { speaker:'R-3MI',  text:'„Das ist die langweiligste Superkraft, die ich je gehört habe."' },
        { speaker:'B-RADF1SH', text:'„Funktioniert aber."' },
      ] },
    ],
    r3mi: [
      { key:'him', label:'[ Was hältst du von ihm? ]', lines:[
        { speaker:'R-3MI', text:'„Er redet ungefähr so viel wie L-UX. Aber bei L-UX klingt es nach Geheimnis und bei ihm nach Feierabend."' },
        { speaker:'R-3MI', text:'„Ich weiß nicht, was schlimmer ist."' },
      ], again:[
        { speaker:'R-3MI', text:'„Wenn ich hier irgendwas anfasse, sagt er nicht »nein«. Er sagt »kannst du machen«."' },
        { speaker:'R-3MI', text:'„Das ist viel schlimmer. Dann muss man selber nachdenken."' },
      ] },
      { key:'big', label:'[ Wie fängt man bei so einem Ding an? ]', lines:[
        { speaker:'R-3MI', text:'„Ich hab es mit »alles gleichzeitig anstarren« versucht. Hat nicht funktioniert."' },
        { speaker:'B-RADF1SH', text:'„Macht jeder einmal."' },
      ] },
    ],
    vtgm: [
      { key:'read', label:'[ Wie liest du das hier? ]', lines:[
        { speaker:'V-TGM', text:'"Four subsystems. Four values. The lock is a sentence with four blanks."', subtitle:'Vier Teilsysteme. Vier Werte. Das Schloss ist ein Satz mit vier Lücken.' },
        { speaker:'V-TGM', text:'"Fill them in any order you like."', subtitle:'Füll sie in beliebiger Reihenfolge aus.' },
      ] },
      { key:'him', label:'[ Und was hältst du von ihm? ]', lines:[
        { speaker:'V-TGM', text:'"He has been repairing this for a long time. Nobody asked him to."', subtitle:'Er repariert das hier seit Langem. Niemand hat ihn darum gebeten.' },
        { speaker:'B-RADF1SH', text:'„War ja sonst keiner da."' },
      ] },
    ],
  };

  function clickRobot(who) {
    if (dialogueBusy()) { try { GameEngine.dialogue.advance(); } catch(_) {} return; }
    if (choicesOpen() && !choicesDismissable()) return;   // a story choice is up (keyboard can still reach the icons)
    if (!S.started) return;
    if (who === 'bradfish' && froschiBeat()) return;

    const topics = TALK[who] || [];
    const choices = topics.map(t => {
      const seen = !!S.talkSeen[who + ':' + t.key];
      return { key:t.key, label:t.label, seen, lines:(seen && t.again) ? t.again : t.lines };
    });
    if (who === 'bradfish') {
      choices.unshift({ key:'__coach', label:'[ Wie geht man das an? ]', seen:false, lines: coachLines() });
    }
    choices.push({ key:'__leave', label:'[ Nichts. Weiter. ]', seen:false, lines: [] });

    const title = who === 'bradfish' ? 'B-RADF1SH ANSPRECHEN:' : who === 'r3mi' ? 'R-3MI ANSPRECHEN:' : 'V-TGM ANSPRECHEN:';
    askOnce({
      prompt: title, hint: 'OPTIONAL.', dismissable: true, choices,
      onPick: (key) => {
        if (key === '__leave' || key === '__coach') return;
        S.talkSeen[who + ':' + key] = true;
      },
    });
  }

  /**
   * A single small familiarity beat, only if Chapter 2's Eissplitter is in
   * the save. Missing flag → nothing happens, nothing is gated. It plays when
   * the player first talks to him, or — for a player who never did — at the
   * open lock, before "Kommst du nicht?". The save remembers it, so neither a
   * reload nor a revisit plays it twice.
   */
  function froschiLines(atLock) {
    if (S.froschiMentioned) return [];
    S.froschiMentioned = true;
    let has = false, told = false;
    try { has = !!GameEngine.state.hasFlag('has_eissplitter'); told = !!GameEngine.state.hasFlag('splitter_noticed'); } catch(_) {}
    if (!has || told) return [];
    try { GameEngine.state.setFlag('splitter_noticed'); } catch(_) {}
    const lines = [
      { speaker:'B-RADF1SH', text:'„Moment."' },
      { speaker:'SYSTEM', text:'Er schaut auf etwas, das du bei dir trägst. Nicht lange.' },
      { speaker:'B-RADF1SH', text:'„Wo hast’n den her?"' },
      { speaker:'R-3MI',  text:'„Garten."' },
      { speaker:'SYSTEM', text:'Pause.' },
      { speaker:'B-RADF1SH', text:'„Geht’s F-RØ5CHI gut?"' },
      { speaker:'V-TGM',  text:'"Better now."', subtitle:'Jetzt besser.' },
      { speaker:'B-RADF1SH', text:'„Gut."' },
    ];
    // at the lock he kneels back down a few lines later; no need to say it twice
    return atLock ? lines : lines.concat({ speaker:'SYSTEM', text:'Damit dreht er sich zurück zum Mechanismus.' });
  }
  function froschiBeat() {
    const lines = froschiLines(false);
    if (!lines.length) return false;
    say(lines);
    return true;
  }

  // ═══════════════════════════════════════════════════════════════
  // COACHING — unlimited, contextual, never a solution
  // ═══════════════════════════════════════════════════════════════
  const COACH = {
    start: [
      [ { speaker:'B-RADF1SH', text:'„Fang irgendwo an."' },
        { speaker:'R-3MI', text:'„Das ist dein Tipp?"' },
        { speaker:'B-RADF1SH', text:'„Ja."' },
        { speaker:'B-RADF1SH', text:'„Stillstehen löst weniger."' } ],
      [ { speaker:'B-RADF1SH', text:'„Nimm das Teil, bei dem du sofort etwas sicher erkennst. Nicht das schwerste."' } ],
      [ { speaker:'B-RADF1SH', text:'„Du musst nicht wissen, wie das Ganze funktioniert. Nur das Stück, vor dem du stehst."' } ],
    ],
    stuck: [
      [ { speaker:'B-RADF1SH', text:'„Welche Annahme hast du noch gar nicht überprüft?"' } ],
      [ { speaker:'B-RADF1SH', text:'„Wenn nichts passt, prüf zuerst die Annahme. Nicht gleich die Rechnung."' } ],
      [ { speaker:'B-RADF1SH', text:'„Was weißt du hier sicher? Fang bei dem an und arbeite dich von da aus vor."' } ],
      [ { speaker:'B-RADF1SH', text:'„Welche Information brauchst du für diesen Schritt wirklich?"' },
        { speaker:'SYSTEM', text:'Pause.' },
        { speaker:'B-RADF1SH', text:'„Und welche kannst du weglassen?"' } ],
    ],
    one: [
      [ { speaker:'B-RADF1SH', text:'„Jetzt hast du etwas Sicheres."' },
        { speaker:'B-RADF1SH', text:'„Darauf kannst du bauen."' } ],
      [ { speaker:'B-RADF1SH', text:'„Ein Teil steht. Das Schloss ist ab jetzt kleiner als vorhin."' } ],
    ],
    half: [
      [ { speaker:'B-RADF1SH', text:'„Halb offen."' },
        { speaker:'R-3MI', text:'„Es ist überhaupt nicht halb offen."' },
        { speaker:'B-RADF1SH', text:'„Gedanklich."' } ],
      [ { speaker:'B-RADF1SH', text:'„Die gelösten Teile sind jetzt Hinweise für den Rest. Guck sie ruhig nochmal an."' } ],
    ],
    switching: [
      [ { speaker:'B-RADF1SH', text:'„Ist okay."' },
        { speaker:'B-RADF1SH', text:'„Manchmal sieht man Teil B erst, nachdem man Teil D liegen gelassen hat."' } ],
      [ { speaker:'B-RADF1SH', text:'„Hin und her ist kein Fehler. Hin und her und dabei nichts aufschreiben schon."' } ],
    ],
    ready: [
      [ { speaker:'B-RADF1SH', text:'„Du hast alles. Jetzt nichts Neues mehr erfinden."' } ],
      [ { speaker:'B-RADF1SH', text:'„Vier Werte, vier Ringe. Mehr steht da nicht."' } ],
      [ { speaker:'B-RADF1SH', text:'„Du versuchst gerade wieder das ganze Schloss. Bleib bei der Tafel."' } ],
    ],
    done: [
      [ { speaker:'B-RADF1SH', text:'„Ist offen. Ich hab hier noch was."' } ],
    ],
  };

  function coachBucket() {
    if (S.finalSolved) return 'done';
    const n = solvedCount();
    if (n === 4) return 'ready';
    const m = S.coaching.lastModule;
    if (m && !S.modules[m].solved && S.modules[m].fails >= 2) return 'stuck';
    if (S.coaching.switches >= 3 && n < 4) return 'switching';
    if (n === 0) return 'start';
    if (n === 1) return 'one';
    return 'half';
  }

  function coachLines() {
    const b = coachBucket();
    const pool = COACH[b];
    const i = (S.coaching.pool[b] || 0) % pool.length;
    S.coaching.pool[b] = i + 1;
    return pool[i];
  }

  // ═══════════════════════════════════════════════════════════════
  // FORMAL HINTS — one shared 3-step ladder per module.
  // B-RADF1SH asks the question that shrinks the problem, R-3MI comes at
  // it sideways, V-TGM states the relationship. None of them name a value.
  // ═══════════════════════════════════════════════════════════════
  const HINTS = {
    pattern: [
      { b:{ t:'„Was weißt du sicher?"' },
        r:{ t:'„Acht Platten. Drei kann ich nicht lesen. Fünf schon."' },
        v:{ t:'"Five plates are readable. Everything you need is in those five."', s:'Fünf Platten sind lesbar. Alles, was du brauchst, steht in diesen fünf.' } },
      { b:{ t:'„Zwei Platten nebeneinander sagen dir nichts über die übernächste. Warum nicht?"' },
        r:{ t:'„Weil der Sprung nicht jedes Mal gleich groß ist. Glaub ich. Ziemlich sicher. Fast."' },
        v:{ t:'"From plate to plate, the strip does not advance by the same amount. Two heads take turns."', s:'Von Platte zu Platte rückt die Strecke nicht gleich weit. Zwei Köpfe wechseln sich ab.' } },
      { b:{ t:'„Jede zweite Platte ist derselbe Kopf. Beide Köpfe rücken jedes Mal gleich weit — der eine wie der andere."' },
        r:{ t:'„Erst jede zweite Platte, dann die andere Hälfte. Zwei kleine Reihen — und beide springen GENAU gleich weit. Nicht ungefähr. Genau."' },
        v:{ t:'"Read the strip in steps of two. Both halves advance by the same amount every time — one amount for both, and it may be zero."', s:'Lies die Strecke in Zweierschritten. Beide Hälften rücken jedes Mal gleich weit — ein Betrag für beide, und der darf auch null sein.' } },
    ],
    weight: [
      { b:{ t:'„Wie viele Wägungen brauchst du wirklich?"' },
        r:{ t:'„Vier Gewichte, fünf Läufe. Das ist… knapp."' },
        v:{ t:'"Four counterweights, all different. Five runs is enough — but not if you spend one on something you already know."', s:'Vier Gegengewichte, alle verschieden. Fünf Läufe reichen — aber nicht, wenn du einen für etwas ausgibst, das du schon weißt.' } },
      { b:{ t:'„Wenn I schwerer ist als II und II schwerer als III — musst du I und III noch wiegen?"' },
        r:{ t:'„Nein! …oder? Nein."' },
        v:{ t:'"Weight order carries over. Any comparison you can derive is one you should not spend."', s:'Die Gewichtsordnung überträgt sich. Jeden Vergleich, den du herleiten kannst, solltest du nicht ausgeben.' } },
      { b:{ t:'„Sortier erst zwei Paare. Dann häng sie ineinander."' },
        r:{ t:'„Zwei gegeneinander, die anderen zwei gegeneinander, dann die beiden Sieger — und den Rest einsortieren."' },
        v:{ t:'"Compare two pairs, then merge them: the winners decide the top, the remaining runs slot the rest in."', s:'Vergleiche zwei Paare und füge sie zusammen: Die Sieger entscheiden die Spitze, die restlichen Läufe sortieren den Rest ein.' } },
    ],
    timing: [
      { b:{ t:'„Welche Zeile im Protokoll schließt am meisten aus?"' },
        r:{ t:'„Ich fang immer bei der ersten an. Das ist vermutlich der Fehler."' },
        v:{ t:'"Start with the entry that leaves the fewest possibilities, not with the first one."', s:'Fang mit dem Eintrag an, der die wenigsten Möglichkeiten übrig lässt, nicht mit dem ersten.' } },
      { b:{ t:'„Was sagt dir eine Zeile über die drei Takte, von denen sie gar nicht redet?"' },
        r:{ t:'„Wenn einer NICHT im zweiten Takt läuft, ist er in einem der anderen drei. Das ist auch was."' },
        v:{ t:'"Every entry removes beats from more than one piston. Track what is left, not what is possible."', s:'Jeder Eintrag nimmt mehr als einem Kolben Takte weg. Verfolge, was übrig bleibt, nicht was möglich ist.' } },
      { b:{ t:'„Setz den fest, der am wenigsten Platz hat. Der Rest fällt dann meistens von allein."' },
        r:{ t:'„Erst den Kolben festnageln, dem nur noch ein Takt übrig bleibt. Dann alles nochmal lesen."' },
        v:{ t:'"Fix the piston with the fewest remaining beats, then re-read every entry with that one fixed."', s:'Leg den Kolben mit den wenigsten übrigen Takten fest und lies dann jeden Eintrag noch einmal mit dieser Festlegung.' } },
    ],
    orient: [
      { b:{ t:'„Welche Glieder kannst du von hier aus schon sicher sagen?"' },
        r:{ t:'„Der Antrieb. Da steht die Richtung ja drauf."' },
        v:{ t:'"The drive direction is stamped on the housing. Follow the train from there until the reading stops."', s:'Die Antriebsrichtung steht auf dem Gehäuse. Folge dem Zug von dort, bis das Lesen abreißt.' } },
      { b:{ t:'„Es gibt noch eine zweite Stelle, an der du sicher bist. Wo?"' },
        r:{ t:'„Die Prüfmarke! Da steht die Richtung DRIN. Weiter hinten im Zug."' },
        v:{ t:'"The test mark fixes one element further down the train. That is a second anchor."', s:'Die Prüfmarke legt ein Glied weiter hinten fest. Das ist ein zweiter Ankerpunkt.' } },
      { b:{ t:'„Dann arbeite von beiden Seiten auf die abgenutzte Stelle zu."' },
        r:{ t:'„Vom Antrieb vorwärts, von der Prüfmarke rückwärts. Rückwärts gilt dieselbe Regel."' },
        v:{ t:'"Propagate forward from the drive and backward from the test mark. A coupling reverses in both directions."', s:'Rechne vom Antrieb vorwärts und von der Prüfmarke rückwärts. Ein Glied kehrt in beide Richtungen gleich um.' } },
    ],
    final: [
      { b:{ t:'„Du hast alles. Es fehlt nur die Reihenfolge, in der du es benutzt."' },
        r:{ t:'„Vier Werte, vier Ringe. Irgendwo muss man anfangen."' },
        v:{ t:'"Begin with the one ring the readouts name outright."', s:'Fang mit dem einen Ring an, den die Anzeigen direkt benennen.' } },
      { b:{ t:'„Welcher Ring steht fest, bevor du irgendetwas drehst?"' },
        r:{ t:'„Der Leitring! Der kriegt das Leitzeichen. Ohne Rechnerei."' },
        v:{ t:'"The Leitring takes the Leitzeichen unchanged. Every other ring is measured from there."', s:'Der Leitring bekommt das Leitzeichen unverändert. Jeder andere Ring wird von dort aus gemessen.' } },
      { b:{ t:'„Von dort weiter — Ring für Ring in der Kolbenfolge, jedes Mal ein Zeichen weiter."' },
        r:{ t:'„Und ob vorwärts oder rückwärts durch den Kranz, sagt der Laufring."' },
        v:{ t:'"Walk the Kolbenfolge from the Leitring, one symbol per step, in the direction the Laufring turns."', s:'Geh die Kolbenfolge vom Leitring aus durch, ein Zeichen pro Schritt, in der Drehrichtung des Laufrings.' } },
    ],
  };

  // A ladder is walked once per chapter run. Leaving a puzzle and coming back,
  // a retry or a reload never hands spent steps back; a fresh run starts at 0.
  function readSpent(raw) {
    const o = {};
    if (raw && typeof raw === 'object') Object.keys(HINTS).forEach(k => {
      const n = Math.max(0, Math.min(HINT_MAX, raw[k] | 0));
      if (n) o[k] = n;
    });
    return o;
  }

  function useHint(who) {
    const ladder = HINTS[S.hints.active];
    if (!ladder) return;
    // a tap while a line is up advances it — starting a hint would replace the
    // line's continuation, and a double tap would spend two hints
    if (dialogueBusy()) { try { GameEngine.dialogue.advance(); } catch(_) {} return; }

    if (S.hints.step >= HINT_MAX) {
      const done = {
        r3mi:     { speaker:'R-3MI', text:'„Mehr habe ich nicht. Frag ihn, der hat immer noch was."' },
        vtgm:     { speaker:'V-TGM', text:'"That is all I have."', subtitle:'Mehr habe ich nicht.' },
        bradfish: null,
      };
      if (who === 'bradfish') { say(coachLines()); return; }
      say([done[who]]);
      return;
    }

    const step = ladder[S.hints.step];
    S.hints.step++;
    S.hints.used++;
    S.hints.spent[S.hints.active] = S.hints.step;
    saveState();
    updateHintBar();
    try { GameEngine.dialogue.holdNext(); } catch (_) {}   // the paid-for line is never cut off
    const entry = who === 'r3mi' ? step.r : who === 'vtgm' ? step.v : step.b;
    const speaker = who === 'r3mi' ? 'R-3MI' : who === 'vtgm' ? 'V-TGM' : 'B-RADF1SH';
    say([{ speaker, text: entry.t, subtitle: entry.s }]);
  }

  function updateHintBar() {
    const left = Math.max(0, HINT_MAX - S.hints.step);
    const c = el('hintCount');
    if (c) c.textContent = `HINWEISE: ${left} VERFÜGBAR`;
    const done = left <= 0;
    ['hintBtnR3MI', 'hintBtnVTGM'].forEach(id => {
      const b = el(id);
      if (b) b.disabled = done;
    });
    // B-RADF1SH never runs out — after the ladder he switches to coaching.
    const bb = el('hintBtnBradfish');
    if (bb) {
      bb.disabled = false;
      bb.title = done ? 'Allgemeine Hilfe' : 'Hinweis';
    }
  }

  // ═══════════════════════════════════════════════════════════════
  // INIT
  // ═══════════════════════════════════════════════════════════════

  // ─── CHAPTER ART ──────────────────────────────────────────────
  // A repair workshop. Heavy, well-used, and organised by someone who
  // intends to come back to every single thing on that bench.
  const CH4_ART = {
    // DAS VIERFACH-SCHLOSS: four concentric rings and a lot of linkage
    c4_lock: { vb:'0 0 110 110', art:
      '<ellipse class="prop-inset" cx="55" cy="104" rx="42" ry="5" opacity=".6"/>'
    + '<circle class="prop-base" cx="55" cy="52" r="48"/>'
    + '<circle class="prop-metal" cx="55" cy="52" r="40"/>'
    + '<circle class="prop-inset" cx="55" cy="52" r="33"/>'
    + '<circle class="prop-metal" cx="55" cy="52" r="26"/>'
    + '<circle class="prop-inset" cx="55" cy="52" r="19"/>'
    + '<circle class="prop-edge" cx="55" cy="52" r="44" stroke-dasharray="9 6"/>'
    + '<circle class="prop-edge" cx="55" cy="52" r="30" stroke-dasharray="6 5" opacity=".6"/>'
    + [0,1,2,3].map(i => {
        const a = i * Math.PI / 2 - Math.PI / 2;
        return `<rect class="prop-metal" x="${55 + 43*Math.cos(a) - 5}" y="${52 + 43*Math.sin(a) - 5}" width="10" height="10" rx="2"/>`
             + `<circle class="prop-acc" cx="${55 + 43*Math.cos(a)}" cy="${52 + 43*Math.sin(a)}" r="3" opacity=".85"/>`;
      }).join('')
    + '<circle class="prop-core" cx="55" cy="52" r="9"/>'
    + '<circle class="prop-glow" cx="55" cy="52" r="15"/>' },

    // the marking strip — a row of stamped test plates
    c4_muster: { vb:'0 0 120 70', art:
      '<rect class="prop-base" x="4" y="10" width="112" height="50" rx="3"/>'
    + '<rect class="prop-lite" x="8" y="13" width="104" height="2.6" rx="1"/>'
    + [0,1,2,3,4,5].map(i => `<rect class="prop-metal" x="${11 + i*17}" y="22" width="13" height="28" rx="1"/>`
                            + `<rect class="prop-inset" x="${13 + i*17}" y="26" width="9" height="9"/>`).join('')
    + '<rect class="prop-acc-dim" x="11" y="54" width="98" height="3"/>'
    + '<circle class="prop-led" cx="110" cy="17" r="2.2"/>' },

    // the test balance
    c4_waage: { vb:'0 0 160 70', art:
      '<rect class="prop-base" x="74" y="20" width="10" height="44" rx="2"/>'
    + '<rect class="prop-base" x="58" y="60" width="42" height="7" rx="3"/>'
    + '<rect class="prop-metal" x="12" y="22" width="134" height="5" rx="2"/>'
    + '<rect class="prop-lite" x="12" y="22" width="134" height="2" rx="1"/>'
    + '<path class="prop-metal" d="M22 27 v9 M136 27 v9"/>'
    + '<path class="prop-base" d="M8 36 h28 l-5 14 h-18 Z"/>'
    + '<path class="prop-base" d="M122 36 h28 l-5 14 h-18 Z"/>'
    + '<circle class="prop-acc" cx="79" cy="20" r="4"/>'
    + '<circle class="prop-edge" cx="79" cy="20" r="7" opacity=".6"/>' },

    // the piston control — four rods in a cadence
    c4_takt: { vb:'0 0 130 90', art:
      '<rect class="prop-base" x="4" y="6" width="122" height="76" rx="4"/>'
    + '<rect class="prop-inset" x="10" y="12" width="110" height="42"/>'
    + [0,1,2,3].map(i => `<rect class="prop-metal" x="${18 + i*26}" y="${16 + (i%2)*7}" width="12" height="${34 - (i%2)*7}" rx="2"/>`
                        + `<rect class="prop-lite" x="${18 + i*26}" y="${16 + (i%2)*7}" width="3" height="${34 - (i%2)*7}"/>`).join('')
    + '<rect class="prop-acc-dim" x="12" y="60" width="106" height="7" rx="2"/>'
    + [0,1,2,3].map(i => `<circle class="prop-led${i?('-'+((i%3)+1)):''}" cx="${24 + i*26}" cy="73" r="3"/>`).join('') },

    // the gear train housing
    c4_getriebe: { vb:'0 0 90 90', art:
      '<rect class="prop-base" x="5" y="5" width="80" height="80" rx="4"/>'
    + '<rect class="prop-inset" x="12" y="12" width="66" height="66"/>'
    + '<circle class="prop-metal" cx="34" cy="36" r="15"/>'
    + '<circle class="prop-inset" cx="34" cy="36" r="6"/>'
    + '<circle class="prop-metal" cx="60" cy="56" r="11"/>'
    + '<circle class="prop-inset" cx="60" cy="56" r="4"/>'
    + [0,1,2,3,4,5,6,7].map(i => { const a=i*Math.PI/4;
        return `<rect class="prop-metal" x="${34 + 15*Math.cos(a) - 2.5}" y="${36 + 15*Math.sin(a) - 2.5}" width="5" height="5"/>`; }).join('')
    + [0,1,2,3,4,5].map(i => { const a=i*Math.PI/3;
        return `<rect class="prop-metal" x="${60 + 11*Math.cos(a) - 2}" y="${56 + 11*Math.sin(a) - 2}" width="4" height="4"/>`; }).join('')
    + '<circle class="prop-led" cx="76" cy="18" r="2.4"/>' },

    // his bench: tools laid out in the order he will need them
    c4_bench: { vb:'0 0 140 86', art:
      '<ellipse class="prop-inset" cx="70" cy="80" rx="56" ry="5" opacity=".6"/>'
    + '<path class="prop-base" d="M12 78 L24 30 h92 l12 48 Z"/>'
    + '<path class="prop-metal" d="M24 30 h92 l5 12 H19 Z"/>'
    + '<rect class="prop-lite" x="24" y="30" width="92" height="2.6"/>'
    + '<rect class="prop-metal" x="34" y="20" width="30" height="4" rx="2"/>'
    + '<rect class="prop-metal" x="70" y="16" width="6" height="12" rx="2"/>'
    + '<path class="prop-thin" d="M84 26 q7 -8 14 -2" stroke-width="2"/>'
    + '<circle class="prop-inset" cx="106" cy="24" r="5"/>'
    + '<circle class="prop-inset" cx="118" cy="24" r="4"/>'
    + '<rect class="prop-acc-dim" x="30" y="52" width="80" height="4"/>'
    + '<line class="prop-thin" x1="26" y1="64" x2="114" y2="64"/>' },

    // pinned drawings, corrected over and over
    c4_risse: { vb:'0 0 90 110', art:
      '<path class="prop-metal" d="M8 6 H82 V96 L64 104 H8 Z"/>'
    + '<path class="prop-inset" d="M82 96 L64 104 V92 Z"/>'
    + '<circle class="prop-acc" cx="45" cy="10" r="3"/>'
    + '<rect class="prop-acc-dim" x="18" y="20" width="52" height="5"/>'
    + '<circle class="prop-thin" cx="34" cy="46" r="13"/>'
    + '<circle class="prop-thin" cx="34" cy="46" r="7" opacity=".6"/>'
    + '<line class="prop-thin" x1="52" y1="38" x2="72" y2="38"/>'
    + '<line class="prop-thin" x1="52" y1="46" x2="68" y2="46"/>'
    + '<line class="prop-thin" x1="52" y1="54" x2="72" y2="54"/>'
    + '<path class="prop-acc-dim" d="M16 68 h56 v3 h-56 Z" opacity=".5"/>'
    + '<path class="prop-acc" d="M20 76 L62 84" stroke-width="2" opacity=".7"/>'
    + '<path class="prop-acc" d="M62 76 L20 84" stroke-width="2" opacity=".7"/>' },

    // an unlabelled lever, freshly oiled, connected to who knows what
    c4_hebel: { vb:'0 0 60 120', art:
      '<rect class="prop-base" x="18" y="60" width="24" height="52" rx="3"/>'
    + '<rect class="prop-metal" x="22" y="64" width="16" height="44" rx="2"/>'
    + '<g transform="rotate(-18 30 60)">'
    + '  <rect class="prop-metal" x="26" y="12" width="8" height="50" rx="4"/>'
    + '  <rect class="prop-lite" x="26" y="12" width="2.4" height="50"/>'
    + '  <circle class="prop-acc" cx="30" cy="12" r="8"/>'
    + '  <circle class="prop-edge" cx="30" cy="12" r="11" opacity=".55"/>'
    + '</g>'
    + '<circle class="prop-inset" cx="30" cy="60" r="6"/>'
    + '<rect class="prop-inset" x="20" y="100" width="20" height="4"/>' },

    // a brown box that does not belong in a workshop
    c4_box: { vb:'0 0 100 80', art:
      '<ellipse class="prop-inset" cx="50" cy="74" rx="40" ry="5" opacity=".6"/>'
    + '<rect class="prop-metal" x="12" y="18" width="76" height="52" rx="3"/>'
    + '<rect class="prop-lite" x="12" y="18" width="76" height="3" rx="1.5"/>'
    + '<rect class="prop-inset" x="20" y="28" width="60" height="4" opacity=".5"/>'
    + '<rect class="prop-inset" x="20" y="60" width="60" height="4" opacity=".4"/>'
    + '<rect class="prop-base" x="40" y="14" width="20" height="8" rx="2"/>'
    + '<circle class="prop-led" cx="76" cy="62" r="2.6"/>'
    + '<path class="prop-thin" d="M24 40 q10 -4 18 2" opacity=".5"/>' },
  };

  function init() {
    try { GameEngine.props.register(CH4_ART); } catch (_) {}
    if (!GameEngine.progress.require('ch4')) return;
    setProgress(37);
    el('modBody').addEventListener('click', onModalClick);
    el('modActions').addEventListener('click', onModalClick);
    showTitleCard();
  }

  // ═══════════════════════════════════════════════════════════════
  // PUBLIC API
  // ═══════════════════════════════════════════════════════════════
  return { init, clickRobot, useHint };

})();

document.addEventListener('DOMContentLoaded', () => Chapter4.init());
