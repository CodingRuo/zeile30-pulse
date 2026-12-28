# Zeile 30 Pulse

Behalte Builds, Tests und Fehler in der VS-Code-Statusleiste im Blick. Ein Klick auf **Pulse** öffnet die letzten acht Läufe mit Dauer und Exit-Code. Bei einer Fehlermeldung kannst du direkt zur betroffenen Stelle springen.

![Erfolgreicher Build mit grüner Lichtspur und Pulse in der Statusleiste](docs/preview.png)

## Ausprobieren

1. Starte über **Tasks ausführen** einen Build oder Test. Auch ein passendes Skript in [Mission Control](https://github.com/CodingRuo/zeile30-mission-control) funktioniert.
2. Beobachte die Statusleiste. Mit [Zeile 30](https://github.com/CodingRuo/zeile30-theme) ab 1.4 wechseln auch die Lichtspuren ihre Farbe.
3. Öffne **Zeile 30 · Pulse anzeigen** über die Befehlspalette.

| Signal | Bedeutung |
| --- | --- |
| Bernstein | Build, Lint oder Typprüfung läuft |
| Blau | Test läuft |
| Grün | Erfolgreicher Prozessabschluss |
| Rot | Fehlgeschlagener Lauf oder gemeldeter Fehler |

Fehler aus der VS-Code-Diagnose haben Vorrang. Bei parallelen Läufen bleibt ein Fehlschlag nach Abschluss der Gruppe sichtbar. Ein neuer Lauf setzt das Ergebnis zurück. Ein Prozess ohne Exit-Code gilt als Lauf ohne Ergebnis.

## Grenzen und Datenschutz

Pulse erkennt die VS-Code-Taskgruppen Build und Test sowie typische Tasknamen wie `test`, `build`, `check`, `lint` und `typecheck`. Direkt im Terminal eingegebene Befehle und Test-Explorer-Läufe ohne VS-Code-Task werden nicht erfasst. Der Verlauf bleibt im Speicher des Fensters. Pulse liest keine Terminalausgaben und sendet keine Daten.

Das Theme ist optional. Der Pausenknopf des Themes und reduzierte Bewegung bleiben wirksam.

## Lokal bauen

Das Paket benötigt keine Laufzeitabhängigkeiten. Für ein eigenes VSIX mit dem [offiziellen Packwerkzeug](https://code.visualstudio.com/api/working-with-extensions/publishing-extension) im Stammordner ausführen.

```sh
npx @vscode/vsce@4.1.1 package --no-dependencies
```

## Lizenz

Der Code steht unter der MIT-Lizenz. Name, Marken und Logos von Zeile 30 sind ausgenommen. Die Einzelheiten stehen in der [Lizenz](https://github.com/CodingRuo/zeile30-pulse/blob/main/LICENSE).
