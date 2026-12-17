# Versandkostenrechner

Vergleicht Versandkosten innerhalb Deutschlands vom Standardbrief bis zum Sperrgut, mit Haftung, Versicherung und Express. Läuft vollständig im Browser, ohne fremde Bibliotheken, Cookies oder Tracking.

## Veröffentlichen

1. `app/impressum.html` ausfüllen. Solange dort Platzhalter stehen, bricht die Veröffentlichung ab.
2. Öffentliches Repository auf GitHub anlegen und den Inhalt dieses Ordners auf den Branch `main` übertragen, einschließlich des Ordners `.github`.
3. Unter **Settings → Pages → Build and deployment** als Quelle **GitHub Actions** wählen.
4. Unter **Actions** den Ablauf „Seite prüfen und veröffentlichen“ erneut starten, falls er schon vor Schritt 3 lief.

Ins Netz gelangt als Webseite nur der Ordner `app/`. Im öffentlichen Repository sind aber alle Dateien einsehbar.

## Lokal ansehen und prüfen

Der Rechner braucht einen Webserver, ein Doppelklick auf die Datei genügt nicht. Nötig sind Python ab 3.10 und Node ab 22, zu installieren ist sonst nichts.

```bash
uv run --no-project python -m http.server 8000 --bind 127.0.0.1 --directory app
node --test tests/*.test.mjs
uv run --no-project python research/pruefungen/daten_gegen_kb.py
uv run --no-project python research/pruefungen/fehlerprobe.py
uv run --no-project python research/pruefungen/gegenrechnung.py
```

## Preise

Jeder Preis steht zweimal: in `app/daten/tarife.json` für die Seite und in `kbs/versandtarife/daten/` als Referenz mit Beleg. Weichen beide voneinander ab, wird nicht veröffentlicht. Gepflegt werden die Preise im Projektarchiv, dieses Repository ist dessen geprüftes Ergebnis.

Alle Angaben ohne Gewähr. Es gilt der Preis, den der Anbieter beim Kauf zeigt.

## Lizenz

AGPL-3.0, siehe [LICENSE](LICENSE).
