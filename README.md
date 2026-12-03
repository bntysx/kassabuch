# Kassenbuch und Sparbuch

Zwei Bücher in einer App, ein Blatt pro Monat, für PC und iPhone. Oben wählst du zwischen **Kassenbuch** und **Sparbuch**. Aussehen: Cyberpunk (Standard) oder Buch, umschaltbar unter Einstellungen. Gedruckt wird immer das helle Blatt. Die App läuft auf GitHub Pages. Die Buchungen liegen im privaten Repo `bntysx/kassabuchdaten`: `.kassenbuch/kassenbuch.json` und `.kassenbuch/sparbuch.json`. Dieses Repo enthält nur den Programmcode, keine Buchungen und keine Schlüssel.

App-Adresse: https://bntysx.github.io/kassabuch/

## Einmalig einrichten

### 1. GitHub Pages einschalten

1. In diesem Repo auf **Settings → Pages** gehen.
2. Bei **Source** „Deploy from a branch“ wählen.
3. Branch `main`, Ordner `/ (root)`, dann **Save**.
4. Nach ein bis zwei Minuten ist die App unter der Adresse oben erreichbar.

### 2. Verbinden

- Konto `bntysx`, Repo `kassabuchdaten` und den Token eintragen, dann **Verbinden**.
- **iPhone:** Adresse in Safari öffnen, Teilen → **Zum Home-Bildschirm**, App vom Home-Bildschirm starten und dort verbinden.
- Beim ersten Start fragt das Kassenbuch nach Unternehmen, erstem Monat und Anfangsbestand der Kassa.

## PIN

- Beim Öffnen fragt das Kassenbuch nach einer 4-stelligen PIN (Ziffern oder Buchstaben). Beim ersten Start auf einem Gerät legst du sie fest.
- Nach mehr als einer Minute im Hintergrund sperrt sich das Buch wieder. Nach 5 falschen Versuchen kommt eine Pause von 30 Sekunden.
- Die PIN wird nur als Prüfsumme auf dem jeweiligen Gerät gespeichert, nicht im Programmcode und nicht auf GitHub. Auf jedem Gerät legst du sie einmal fest.
- **PIN vergessen?** löscht Verbindung und PIN auf diesem Gerät. Die Buchungen bleiben auf GitHub, danach neu verbinden und eine neue PIN festlegen.
- Die PIN ist eine Gerätesperre gegen fremde Blicke. Den eigentlichen Schutz der Buchungen bilden das private Daten-Repo und der Token.

## Token

- Fine-grained Token mit Zugriff nur auf das Repo `kassabuchdaten`, Recht **Contents: Read and write**.
- Er wird nur auf dem jeweiligen Gerät gespeichert.

## Bedienung

- **Buchung eintragen** oder auf eine leere Zeile tippen. Die Buchungen stehen immer nach Datum geordnet. Die Belegnummer ergibt sich aus dieser Reihenfolge (1, 2, 3 …) und beginnt jedes Jahr wieder bei 1. Trägst du eine Buchung nach oder löschst eine, rücken die Nummern danach automatisch nach.
- Auf eine Buchung tippen: Details, **Bearbeiten** (Datum, Bezeichnung, Betrag, Art), **Stornieren** (Gegenbuchung, Original bleibt stehen) oder **Löschen**. Jede Änderung ist ein eigener Commit, der alte Stand bleibt im GitHub-Verlauf.
- Anfangsbestand und erster Monat lassen sich unter Einstellungen jederzeit ändern.
- **Einstellungen → Alle Buchungen löschen** leert das ganze Kassenbuch.
- **Übersicht:** alle Monate mit Anzahl der Buchungen, Einnahmen, Ausgaben, Kassastand und Jahressumme. Auf einen Monat tippen öffnet das Blatt.
- Pfeile ‹ › oder Pfeiltasten: Monat wechseln. **CSV** lädt den Monat für Excel herunter.
- **Drucken:** Das Monatsblatt passt immer auf eine A4-Seite. Bei vielen Buchungen werden Zeilen und Schrift kleiner.
- Ohne Netz bleiben neue Buchungen auf dem Gerät („noch nicht gespeichert“) und werden beim nächsten Verbinden hochgeladen. Tragen PC und iPhone gleichzeitig ein, gehen keine Buchungen verloren.
- Jede Änderung ist ein Commit im Repo `kassabuchdaten`, auch Löschungen. Der Link „Verlauf auf GitHub“ unter dem Blatt zeigt alle Stände.
