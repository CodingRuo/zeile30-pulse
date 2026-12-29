# Zeile 30 Pulse

Beobachte Builds und Tests, vergleiche die aktuellen Fehlermeldungen mit deinem Ausgangsstand und führe vor einem Commit ausgewählte Aufgaben aus.

![Pulse mit erfolgreichem Preflight in Basalt](docs/basalt.png)

[Helle Darstellung](https://github.com/CodingRuo/zeile30-pulse/blob/main/docs/kalkstein.png)

## Öffnen

Klicke in der Aktivitätsleiste auf die Pulskurve oder unten auf den Status von Pulse. Über die vier Ecken oben rechts oder **Zeile 30 · Pulse Dashboard öffnen** wechselst du zur großen Ansicht. Beide Ansichten folgen VS Code und zeigen dieselben Daten.

- **Live Heartbeat** zeigt den aktuellen Task als animierte Kurve. Bernstein steht für Builds, Lint, Typprüfungen und weitere Skripte, Blau für Tests, Grün für Erfolg und Rot für Fehler. Du kannst die Animation pausieren. Pulse beachtet reduzierte Bewegung.
- **Timeline** zeigt laufende Aufgaben und die letzten 30 abgeschlossenen Läufe dieses Fensters. Ein Klick zeigt Exit-Code, Dauer und, falls verfügbar, den Vergleich zum vorherigen Lauf derselben Aufgabe. Du kannst sie erneut ausführen. Ein Prozess ohne Exit-Code zählt als Lauf ohne Ergebnis.
- **Fehler** vergleicht die aktuell gemeldeten Fehler mit dem Stand beim ersten Öffnen oder ersten erkannten Task. Liegen beide Zeitpunkte auseinander, zählt der frühere. Mit **Stand setzen** setzt du diesen Vergleich neu. Pulse berücksichtigt Datei, Quelle, Fehlercode und Meldung. Verschobene Zeilen bleiben nach Möglichkeit zugeordnet. Neue Fehler stehen zuerst. Die vollständige Liste öffnest du über das Problemsymbol.
- **Preflight** führt deine ausgewählten Prüfungen nacheinander aus. Öffne **Prüfungen wählen**, markiere passende Einträge und bestätige mit **OK**. Kontrolliere die Liste und klicke auf **Preflight starten**. Nach einem gewöhnlichen Taskfehler folgen die weiteren Prüfungen. Bei einem fehlenden Task, Abbruch oder fehlenden Ergebnis hält die Folge an. **Preflight stoppen** beendet den aktuellen Preflight-Task und überspringt den Rest. Pulse selbst erstellt keine Commits und pusht nichts.

![Neue und bestehende TypeScript-Fehler im Editor](docs/fehler.png)

## Zusammenspiel

### Einzelne Testdateien mit Circuit

1. In der Circuit-Seitenleiste ab 2.6 kannst du eine Testdatei zur aktuellen Funktion ausführen. Alternativ öffne eine `.test.ts`-, `.spec.js`- oder entsprechende JS-/TS-Datei und wähle **Zeile 30 · Pulse · Testdatei prüfen**.
2. Bei fehlgeschlagenen Tests zeigt Pulse die vom Runner gelieferten Soll- und Ist-Werte oder die Fehlermeldung. Ein Klick auf den Test springt zur gemeldeten Zeile. **Zur Änderung** führt zurück zur Quelle.
3. **Wiederholen** startet genau einen eindeutig benannten Fall. Nach einer Änderung gilt das Ergebnis nur für die erneut geprüften Fälle. Bei gleichnamigen Fällen oder geänderter Testdatei führe die Datei erneut aus.

**Stand** zählt Änderungen zwischen Läufen. Änderungen im Editor und erkannte externe Änderungen an Code- und JSON-Dateien im Arbeitsordner können Ergebnisse vorsorglich als alt markieren. Änderst du während eines Laufs die Quelle, bleibt der neue Stand ungeprüft. Ein Abbruch verwirft die laufende Rückmeldung. Grün gilt ausschließlich für die angezeigte Testdatei. Pulse überprüft weder den gesamten Abhängigkeitsbaum noch externe Dienste oder Umgebungsvariablen.

Pulse startet nur auf deine Aktion hin einen lokalen Node.js-Prozess im nächstgelegenen Projekt mit installiertem Vitest oder Vite+. Das führt Tests und Projektkonfiguration aus und kann Nebenwirkungen haben. Die Funktion erfordert einen vertrauenswürdigen lokalen Arbeitsordner, gespeicherte Quelle und Testdatei sowie einen Runner mit Unterstützung für den Vitest-Reporter. Projektweite Vorbereitungsskripte laufen dabei nicht automatisch. Es werden keine Pakete nachinstalliert.

Der letzte Dateilauf bleibt im Speicher des Fensters. Er ist unabhängig von der Task-Timeline und dem Preflight. Nach zwei Minuten bricht Pulse den Prozess ab. Bei mehr als 1.000 Fällen oder einem nicht auswertbaren Bericht erhältst du kein grünes Ergebnis. Die Ansicht zeigt maximal 40 Fälle mit Fehlern zuerst. Lange Werte werden gekürzt.

### Ist der Test im letzten Commit auch fehlgeschlagen?

Wähle bei einem aktuellen, eindeutig benannten Fehler **Mit HEAD prüfen**. Pulse führt nur diesen Fall aus dem letzten lokalen Commit erneut aus. Die Karte nennt den untersuchten Commit und das Ergebnis neben dem aktuellen Fehler. Derselbe Fehlertext ist ein Hinweis. Ein einzelner Vergleich kann weder die Ursache noch einen sporadischen Fehler beweisen.

Pulse benötigt den Git-Stammordner als lokalen Arbeitsordner. Der Vergleich nutzt einen eigenen temporären Git-Index und ein temporäres Verzeichnis. Der aktuelle Branch, vorgemerkte Änderungen und die Arbeitsdateien bleiben bestehen. Die Kopie enthält die eingecheckten Dateien und verwendet die lokal installierten Pakete. Fehlende generierte Dateien oder eine andere Umgebung können den Lauf verhindern. Es werden keine Pakete installiert.

Die Kopie ist keine Sandbox. Tests und Konfiguration aus dem Commit können wie beim normalen Testlauf auf lokale Ressourcen und Dienste zugreifen. Starte den Vergleich nur für vertrauenswürdigen Code. Bei Abbruch und nach dem Lauf entfernt Pulse die Kopie. Bei einer erkannten Codeänderung während des Vergleichs verwirft Pulse das Ergebnis.

Bei abweichender Testdatei, erkannten Änderungen an Paketmanifesten oder Lockdateien sowie bei eingecheckten Symlinks und Submodulen bleibt der Vergleich offen. Für die Kopie gelten 5.000 Dateien und 128 MiB als Obergrenze.

### Weitere Erweiterungen

Mit **Language Radar 2.0** kannst du **Language Radar · DE/EN** im Preflight auswählen. Dieser Schritt läuft zuerst. Fehlende Schlüssel, leere Werte, beschädigte Kataloge oder abweichende Platzhalter halten den Ablauf an. Das gilt auch, wenn die Prüfung unterbrochen wird oder kein unterstütztes Projekt vorliegt. Hinweise wie doppelte Texte blockieren den Build nicht. Radar prüft auch ungespeicherte Dokumente. Speichere sie, bevor du einen Build startest, der von der Festplatte liest.

Über [Mission Control](https://github.com/CodingRuo/zeile30-mission-control) gestartete Skripte erscheinen automatisch in der Timeline. Über das Bergsymbol kommst du zurück. Klicke neben einem Fehler auf das Schaltplansymbol, um die Stelle in [Circuit](https://github.com/CodingRuo/zeile30-circuit) zu untersuchen. Aktiviere dort **Live Follow**, damit der Graph dem Cursor folgt.

Mit dem [Zeile-30-Theme](https://github.com/CodingRuo/zeile30-theme) ab 1.4 reagiert auch die Lichtspur im Editor. Dort und in der Statusleiste haben offene Fehler Vorrang. Die Kurve im Dashboard zeigt während einer laufenden Prüfung weiter den Task. Der Pausenknopf des Themes steuert die Lichtspur unabhängig vom EKG. Alle drei Erweiterungen sind optional.

## Grenzen und Datenschutz

Pulse sieht die von VS Code gemeldeten Diagnosen. Dateien, die der Sprachdienst noch nicht untersucht hat, fehlen möglicherweise. Eine Meldung, die nicht mehr vorliegt, zählt gegenüber dem Vergleichsstand als behoben. Bei gleichen Meldungen an mehreren Stellen ist die Zuordnung eine Näherung. Die Timeline kann zu einem noch offenen Fehler springen, der während des Laufs im selben Arbeitsordner neu gemeldet wurde. Das ist ein zeitlicher Zusammenhang und kein Nachweis der Ursache.

Pulse erkennt die VS-Code-Taskgruppen Build und Test sowie typische Tasknamen wie `test`, `build`, `check`, `lint` und `typecheck`. Preflight bietet die von VS Code erkannten passenden Aufgaben ohne Hintergrundmodus an. Frei im Terminal eingegebene Befehle und Test-Explorer-Läufe ohne Task werden nicht erfasst.

Das Ausführen von Tasks erfordert einen vertrauenswürdigen Arbeitsbereich und einen bewussten Start. Prüfe deine Auswahl, weil Projektaufgaben beliebige Befehle enthalten können. Verlauf, Fehlervergleich und Auswahl bleiben im Arbeitsspeicher der Sitzung. Pulse liest keine Terminalausgaben und sendet keine Telemetrie.

Mit installiertem Launchpad ab Version 2.0 können Art, Ergebnis und Zeitpunkt der letzten Prüfung im lokalen Projektverlauf erscheinen. Launchpad speichert dabei weder Quelltext noch Ausgaben.

Mit **Language Radar 2.1** kannst du zusätzlich **AI Assist · Sprachprüfung** wählen. Die lokale DE/EN-Prüfung hat Vorrang, wenn du beide auswählst. Modellwahl und Sendevorschau erscheinen bei jedem Lauf. Abbruch und technische Fehler stoppen den Preflight. Sprachvorschläge sind Hinweise. Pulse übernimmt keine Texte.

## Lokal bauen

Das Paket benötigt keine Laufzeitabhängigkeiten. Für ein eigenes VSIX mit dem [offiziellen Packwerkzeug](https://code.visualstudio.com/api/working-with-extensions/publishing-extension) im Stammordner ausführen.

```sh
npx @vscode/vsce@4.1.1 package --no-dependencies
```

## Lizenz

Der Code steht unter der MIT-Lizenz. Name, Marken und Logos von Zeile 30 sind ausgenommen. Die Einzelheiten stehen in der [Lizenz](https://github.com/CodingRuo/zeile30-pulse/blob/main/LICENSE).
