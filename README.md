# Kassenbuch

Kassenbuch im Stil des gedruckten A5-Kassenbuchs, ein Blatt pro Monat, für PC und iPhone. Die App läuft auf GitHub Pages. Die Buchungen liegen im privaten Repo `bntysx/notizen` in der Datei `.kassenbuch/kassenbuch.json`. Dieses Repo enthält nur den Programmcode, keine Buchungen und keine Schlüssel.

App-Adresse: https://bntysx.github.io/kassabuch/

## Einmalig einrichten

### 1. GitHub Pages einschalten

1. In diesem Repo auf **Settings → Pages** gehen.
2. Bei **Source** „Deploy from a branch“ wählen.
3. Branch `main`, Ordner `/ (root)`, dann **Save**.
4. Nach ein bis zwei Minuten ist die App unter der Adresse oben erreichbar.

### 2. Verbinden

- **PC:** Im selben Browser, in dem das Notepad verbunden ist, übernimmt das Kassenbuch die Verbindung automatisch. Sonst Konto `bntysx`, Repo `notizen` und den Token eintragen.
- **iPhone:** Adresse in Safari öffnen, Teilen → **Zum Home-Bildschirm**, App vom Home-Bildschirm starten und den Token eintragen (derselbe wie beim Notepad).
- Beim ersten Start fragt das Kassenbuch nach Unternehmen, erstem Monat und Anfangsbestand der Kassa.

## Token

- Fine-grained Token mit Zugriff auf das Repo `notizen`, Recht **Contents: Read and write** (derselbe wie fürs Notepad).
- Er wird nur auf dem jeweiligen Gerät gespeichert.

## Bedienung

- **Buchung eintragen** oder auf eine leere Zeile tippen. Die Belegnummer wird automatisch fortlaufend vergeben (1, 2, 3 …) und beginnt jedes Jahr wieder bei 1.
- Auf eine Buchung tippen: Details, **Stornieren** (Gegenbuchung, Original bleibt stehen) oder **Löschen**.
- **Einstellungen → Alle Buchungen löschen** leert das ganze Kassenbuch.
- **Übersicht:** alle Monate mit Anzahl der Buchungen, Einnahmen, Ausgaben, Kassastand und Jahressumme. Auf einen Monat tippen öffnet das Blatt.
- Pfeile ‹ › oder Pfeiltasten: Monat wechseln. **CSV** lädt den Monat für Excel herunter.
- **Drucken:** Das Monatsblatt passt immer auf eine A4-Seite. Bei vielen Buchungen werden Zeilen und Schrift kleiner.
- Ohne Netz bleiben neue Buchungen auf dem Gerät („noch nicht gespeichert“) und werden beim nächsten Verbinden hochgeladen. Tragen PC und iPhone gleichzeitig ein, gehen keine Buchungen verloren.
- Jede Änderung ist ein Commit im Repo `notizen`, auch Löschungen. Der Link „Verlauf auf GitHub“ unter dem Blatt zeigt alle Stände.
