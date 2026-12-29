# Zeile 30 Pulse

## 2.6.0

- **Mit HEAD prüfen** führt einen fehlgeschlagenen Test in einer temporären Kopie des letzten Commits aus. Bei geänderten Tests oder Abhängigkeiten zeigt Pulse den Grund für den ausgelassenen Vergleich.
- Das Vergleichsergebnis steht direkt über der Testliste und wird bei Änderungen verworfen.

## 2.5.0

- Lokale Vitest- und Vite+-Läufe aus Circuit oder der geöffneten Testdatei starten, abbrechen und eindeutige Fehler einzeln erneut prüfen.
- Soll- und Ist-Werte vergleichen, zur Fehlstelle springen und nach einer Änderung alte Ergebnisse von aktuellen unterscheiden.

## 2.4.1

- Jeder Preflight-Schritt prüft unmittelbar vor dem Start, ob die Aufgabe noch eindeutig verfügbar ist.
- Bei laufendem Entwicklungsserver zählt ein neuer erfolgreicher Test wieder als Erfolg. Ein späterer Schritt im selben Preflight verdeckt frühere Fehler weiterhin nicht.
- Das Aufklappen eines Laufs aktualisiert nur seine Details und die zuvor geöffnete Zeile.

## 2.4.0

- Die Timeline kennzeichnet Builds und Tests auch nach Abschluss mit eigenen Symbolen. Die Ergebnisanzeige bleibt separat. Neue Symbole für Pulse, Circuit und Mission Control.

## 2.3.0

- Optionaler Preflight-Schritt für die Sprachprüfung mit Language Radar 2.1.

## 2.2.0

- Language Radar ist als erster Preflight-Schritt wählbar. Fehler halten die Folge vor dem Build an. Hinweise bleiben sichtbar.

## 2.1.0

- Optionale Übergabe des letzten Prüfergebnisses an Launchpad 2.0. Skriptstarts ohne Prüfauftrag zählen nicht als Test.

## 2.0.0

- Seitenleiste und Dashboard mit animierter Pulskurve, Pausenfunktion und heller und dunkler Darstellung.
- Fehlervergleich mit wählbarem Ausgangsstand und Sprung zu Circuit.
- Timeline mit 30 abgeschlossenen Läufen, Wiederholung, Laufzeitvergleich und Skripten aus Mission Control.
- Preflight für ausgewählte VS-Code-Aufgaben mit Fortschritt, Einzelergebnissen und Stopp.

## 1.0.0

- Status für Builds, Tests und Fehler, letzte Läufe und optionale Lichtspuren im Zeile-30-Theme.
