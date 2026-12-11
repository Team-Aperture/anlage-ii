# Zentralsystem — Einrichtung

Das Zentralsystem ist ein kleiner **Cloudflare Worker** (kostenloser Tarif).
Er ist die einzige Stelle, die die Zieldaten kennt. Das Spiel selbst bleibt auf
GitHub Pages; der Worker beantwortet nur drei Fragen:

| Adresse | Was passiert |
|---|---|
| `POST /v1/rekonstruktion` | gibt eine Kapitel-8-Rekonstruktion aus dem privaten Vorrat aus (ohne Lösung) und ein signiertes Ticket |
| `POST /v1/abschluss` | prüft das gelegte Brett; nur ein richtiges Brett ergibt die Zieldaten und einen signierten Schlüssel |
| `POST /v1/zieldaten` | liest die Zieldaten mit diesem Schlüssel wieder aus (Titel, Kapitel 9) |
| `GET /v1/status` | `{"ok":true}`, wenn alles eingerichtet ist |

Der Worker braucht **keine Datenbank** und **kein Konto für Spieler**. Tickets
und Schlüssel sind mit `SIGNING_KEY` signiert; gespeichert wird nichts.

## Was nie ins Repository darf

| Was | Wo es hingehört |
|---|---|
| die Zieldaten (`COORDS`) | Cloudflare → Secret |
| der Signierschlüssel (`SIGNING_KEY`) | Cloudflare → Secret |
| `pool.json` (enthält die Lösungen) | nur auf deinem Rechner, wird beim Deployment mit hochgeladen |

`.gitignore` in diesem Ordner schließt `pool.json` und `.dev.vars` aus. Bitte
trotzdem vor jedem Commit kurz `git status` ansehen.

---

## Einrichtung (einmalig, ca. 20 Minuten)

### Weg A — mit Node.js (empfohlen)

Voraussetzung: [Node.js](https://nodejs.org) (LTS) auf deinem Rechner und ein
kostenloses Cloudflare-Konto.

```bash
cd zentralsystem
npm install                      # holt wrangler, das Cloudflare-Werkzeug
npm run pool                     # erzeugt pool.json (300 Rekonstruktionen, privat)
npx wrangler login               # öffnet den Browser, einmal bei Cloudflare anmelden
```

Signierschlüssel erzeugen und hinterlegen (der Wert wird nirgends sonst
gebraucht — nicht aufschreiben, nicht teilen):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
npx wrangler secret put SIGNING_KEY      # den eben ausgegebenen Wert einfügen
npx wrangler secret put COORDS           # die Zieldaten, genau wie sie im Spiel stehen sollen
```

Deployen:

```bash
npm run deploy
```

Am Ende nennt wrangler die Adresse, z. B.
`https://ka2-zentralsystem.<dein-name>.workers.dev`. Weiter mit
**„Das Spiel verbinden"**.

> Hinweis: wrangler empfiehlt in seiner Ausgabe inzwischen ein weiteres
> Cloudflare-Werkzeug (`cf`). Das ist nicht nötig; wrangler reicht.

### Weg B — nur im Browser (ohne Software)

1. Eine fertige Worker-Datei (Code + privater Vorrat in einer Datei) erzeugen
   lassen — z. B. von jemandem mit Node.js über
   `npm run pool && npx wrangler deploy --dry-run --outdir dist`
   (Ergebnis: `dist/index.js`). Diese Datei enthält die Lösungen: **privat
   halten**, nicht committen.
2. Im Cloudflare-Dashboard: **Workers & Pages → Erstellen → Worker**, Name
   `ka2-zentralsystem`, anlegen, dann **Code bearbeiten**, den Inhalt von
   `dist/index.js` vollständig einfügen, **Bereitstellen**.
3. **Einstellungen → Variablen und Geheimnisse**:
   * `ALLOWED_ORIGINS` (Text): `https://team-aperture.github.io`
   * `COORDS` (Geheimnis): die Zieldaten
   * `SIGNING_KEY` (Geheimnis): eine lange Zufallszeichenkette, z. B. aus der
     Browser-Konsole (F12): `crypto.randomUUID() + crypto.randomUUID()`
4. Die Adresse des Workers steht oben im Dashboard.

### Prüfen

Im Browser `https://<worker-adresse>/v1/status` öffnen. Erwartet:
`{"ok":true}`. Steht dort `{"ok":false}`, fehlt ein Secret oder `pool.json`.

---

## Das Spiel verbinden

1. In `js/engine.js` die Zeile

   ```js
   const ZENTRAL_URL = '';
   ```

   auf die Worker-Adresse setzen (ohne `/` am Ende):

   ```js
   const ZENTRAL_URL = 'https://ka2-zentralsystem.<dein-name>.workers.dev';
   ```

2. Cache-Stempel `?v=…` in allen HTML-Dateien erhöhen (damit Browser die neue
   `engine.js` laden).
3. **Erst jetzt** den Pull Request nach `main` mergen. Ohne Worker-Adresse
   zeigt das Spiel am Ende von Kapitel 8 nur die Meldung
   `VERBINDUNG ZUM ZENTRALSYSTEM UNTERBROCHEN` — es gibt dann keine Koordinaten.
4. Nach ein paar Minuten (GitHub Pages) die Live-Seite öffnen und Kapitel 8
   einmal lösen (ein eigener Spielstand mit abgeschlossenem Kapitel 7 genügt,
   oder ein alter fertiger Spielstand über `[ Zieldaten neu bestätigen ]`).
   Abschlusskarte, Titel und Kapitel 9 müssen denselben Wert zeigen.

## Einen Gutachter-Spielstand weitergeben

Ein Spielstand, der die Zieldaten bestätigt hat, trägt den Schlüssel des
Zentralsystems. Dessen Code (`[ SPIELSTAND ]` → kopieren) zeigt die Zieldaten
auch in einem anderen Browser. Also: einmal selbst bestätigen, dann diesen Code
weitergeben. (`tests/tools/make_reviewer_save.js` erzeugt dagegen einen
fertigen Spielstand **ohne** Schlüssel — der muss einmal in Sektor 08 bestätigen.)

## Später

* **Zieldaten ändern** (z. B. neues Versteck): `npx wrangler secret put COORDS`
  oder im Dashboard. Sofort wirksam, kein neues Release nötig.
* **`SIGNING_KEY` nicht ohne Grund ändern.** Alle gespeicherten Schlüssel
  werden dadurch ungültig; jeder Spieler müsste einmal neu bestätigen.
* **`pool.json` nicht ohne Grund neu erzeugen.** Ein neuer Vorrat hat eine neue
  Kennung; wer gerade mitten in Kapitel 8 ist, bekommt eine frische
  Rekonstruktion (der übrige Fortschritt bleibt). Neu erzeugen ist sinnvoll,
  wenn der Vorrat bekannt geworden sein könnte — dann danach `npm run deploy`.
* **Lokal testen:** `npm run dev` startet ein lokales Zentralsystem mit
  erfundenen Testkoordinaten auf `http://127.0.0.1:8787`; das Spiel benutzt es
  automatisch, wenn es über `localhost`/`127.0.0.1` geöffnet wird. Die
  Testsuite (`node tests/run.js`) startet es selbst.

## Kosten und Grenzen

* **Kosten: 0 €.** Der kostenlose Workers-Tarif reicht: 100 000 Anfragen pro Tag,
  10 ms Rechenzeit pro Anfrage. Ein Spieler braucht über das ganze Spiel nur
  einige Dutzend Anfragen; eine Anfrage braucht etwa 1 ms.
* Wird das Tageskontingent je überschritten, antwortet der Worker bis
  Mitternacht (UTC) nicht mehr. Das Spiel zeigt dann die Verbindungsmeldung mit
  `[ ERNEUT VERBINDEN ]`; Fortschritt geht nicht verloren.
* Eine einfache Bremse gegen massenhaftes Raten ist eingebaut (Anfragen pro
  Minute und Adresse, `RATE_LIMIT`, Standard 90). Sie ist „best effort“:
  Cloudflare verteilt Anfragen auf mehrere Instanzen.

## Zurückrollen

* **Worker:** Dashboard → Worker → **Bereitstellungen** → frühere Version
  wiederherstellen, oder `npx wrangler rollback`.
* **Spiel:** den Merge-Commit auf `main` mit `git revert` rückgängig machen.
  Achtung: Release 1.1 enthält die Zieldaten wieder im Spiel selbst.

## Technisches

* `src/core.js` — die gesamte Logik (läuft auf Workers und für die Tests auf
  Node). `src/index.js` — Einstiegspunkt, bindet `pool.json` ein.
* `tools/make-pool.cjs` — erzeugt den Vorrat mit dem Generator aus
  `chapter8/chapter8.js`; jede Rekonstruktion ist eindeutig lösbar.
* Das Brett wird geprüft wie im Spiel: richtige Ablage **und** durchgehende
  Kalibrierungsspur. `tests/analyse_ch8.js` beweist, dass Server und Spiel
  dasselbe Urteil fällen.
