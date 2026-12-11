# ZIELDATEN

Das Spiel hat **genau einen** Satz Koordinaten. Er wird am Ende von Kapitel 8
freigegeben. Kapitel 9 vergibt kein zweites Ziel — es **bestätigt dasselbe**
von außerhalb der Anlage.

**Seit Release 1.2 stehen die Zieldaten in keiner Datei des Spiels und nicht
in diesem Repository.** Es gibt sie nur an einer Stelle: als Geheimnis im
**Zentralsystem**, einem kleinen Cloudflare Worker (`zentralsystem/`, Anleitung
in `zentralsystem/README.md`). Auch diese Datei und die Tests nennen sie nicht;
die Tests arbeiten mit erfundenen Testkoordinaten.

## Wie die Zieldaten zum Spieler kommen

1. **Kapitel 8:** Der Rekonstruktionstisch holt die zehnte Rekonstruktion vom
   Zentralsystem. Sie stammt aus einem privaten Vorrat, dessen Lösungen den
   Server nie verlassen.
2. Der Spieler legt sie. Das Spiel hilft wie gewohnt (`[ PRÜFEN ]`,
   Archivkohärenz, Hinweise) — die Lösung selbst kennt es nicht.
3. Das fertige Brett geht an das Zentralsystem. **Nur ein richtig gelegtes
   Brett für eine Rekonstruktion, die der Server selbst ausgegeben hat,** ergibt
   die Zieldaten und einen signierten Schlüssel.
4. Der Spielstand behält den Schlüssel, nie die Koordinaten. Titelterminal und
   Kapitel 9 lesen sie damit beim Zentralsystem nach.

Ein Spielstand, der nur behauptet, fertig zu sein (Flags, Erfolge, ein
importierter Code), bekommt keine Koordinaten. Ohne Verbindung wird nichts
freigegeben: Das Spiel sagt `VERBINDUNG ZUM ZENTRALSYSTEM UNTERBROCHEN`, bietet
`[ ERNEUT VERBINDEN ]`, und ein gelöstes Brett wartet gespeichert, bis es
übergeben werden kann.

Läufe, die vor Release 1.2 fertig wurden, bestätigen die Zieldaten **einmal**
neu: am Rekonstruktionstisch in Sektor 08 über `[ Zieldaten neu bestätigen ]`
(eine vom Zentralsystem ausgegebene Rekonstruktion). Alles andere am
Spielstand bleibt, wie es ist.

## Koordinaten setzen oder ändern

Nur im Cloudflare-Konto, ohne Code-Änderung und ohne neues Release:

```
cd zentralsystem
npx wrangler secret put COORDS
```

Den Wert genau so eingeben, wie er im Spiel erscheinen soll, im Format
`N ##° ##.### · E ###° ##.###`. Alle Spieler, die die Zieldaten schon bestätigt
haben, sehen beim nächsten Laden den neuen Wert — ein Umzug des Verstecks
braucht also nur diesen einen Befehl.

## Was Kapitel 9 mit den Koordinaten macht

Die versteckte Kammer vergibt kein eigenes Ziel. Der Rest der Übertragung —
die Stimme aus den fünf Fremdsignalen — nennt **dieselbe Stelle**, und genau
das ist der Punkt: es ist der einzige Teil des Ziels, der nicht von R-3MI und
V-TGM kommt. Erzählerisch ist das die Bestätigung, dass die beiden das Ziel
nicht erfunden haben; spielerisch ist es eine Belohnung für Vollständigkeit,
kein zweiter Weg.

Im Titelterminal steht der Satz danach als
`ZIELDATEN · EXTERN BESTÄTIGT` statt nur `ZIELDATEN` — derselbe Wert, ein
anderes Etikett.

## Der Zugangscode aus Teil I

Teil II verlangt ihn nirgends. Er ist nur noch ein optionales Osterei: im
Titelterminal (`js/archiv.js`, acht blasse Felder neben der Versionsangabe)
kann ein ehemaliges Testsubjekt ihn eingeben und bekommt eine Feier plus den
geheimen Erfolg „Wiederholungstäter" — ohne jede Auswirkung aufs Spiel.

Kapitel 9 zeigt in der Autorisierungsakte für alle Spieler `████ · ████`.
Der Code steht in keiner ausgelieferten Datei; das Titelterminal kennt nur
seinen gesalzenen SHA-256-Wert (`js/archiv.js`). Ändert sich der Code, wird nur
`AUTH_DIGEST` dort neu berechnet.

## Wo die Zieldaten auftauchen

* **Abschlusskarte in Kapitel 8** — mit `[ KOORDINATEN KOPIEREN ]`.
* **Rekonstruktionstisch in Sektor 08** — `[ Die zehnte ansehen ]` zeigt sie
  jederzeit wieder, ohne neu zu legen.
* **Titelterminal** — nach der Bestätigung steht dort `ZIELDATEN: VERFÜGBAR`
  samt Wert, damit niemand ein Kapitel noch einmal spielen muss.
* **Abschlusskarte in Kapitel 9** — mit `[ KOORDINATEN KOPIEREN ]`, und beim
  erneuten Betreten der Kammer über `[ ZIELDATEN ]`. Derselbe Wert.
* **Spielstand** — nie: dort liegt nur der Schlüssel (`zentral.schluessel`).

`[ SPIELSTAND ]` im Hauptmenü zeigt an, ob die Zieldaten bestätigt sind.

## Checkliste vor einer Veröffentlichung

- [ ] Zentralsystem eingerichtet (`zentralsystem/README.md`), `COORDS` und
      `SIGNING_KEY` als Secrets hinterlegt, `pool.json` erzeugt und mit
      deployt (nie committet).
- [ ] `ZENTRAL_URL` in `js/engine.js` zeigt auf die Worker-Adresse (`https://…`).
- [ ] `ALLOWED_ORIGINS` in `zentralsystem/wrangler.toml` enthält die Adresse
      der Spielseite.
- [ ] `https://<worker>/v1/status` antwortet `{"ok":true}`.
- [ ] Kapitel 8 einmal mit der Live-Seite gelöst: Abschlusskarte, Titel und
      Kapitel 9 zeigen denselben Wert, `[ KOORDINATEN KOPIEREN ]` liefert genau
      diesen Text.
- [x] `KA1_LISTING_URL` und `KA1_GAME_URL` in `js/access.js` zeigen auf die
      erste Anlage (nur als optionaler Hintergrund verlinkt).
- [x] Lokal: `node tests/run.js` (die Tests starten ein lokales Zentralsystem
      mit Testkoordinaten).
