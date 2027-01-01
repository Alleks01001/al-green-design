# AL Green LiDAR iPhone-App

Dieser Ordner enthält die native ARKit-/RealityKit-Quelle für den LiDAR-Scan.

## Aktueller Umfang

- LiDAR-Mesh-Rekonstruktion mit ARKit
- Anzeige von Scanfortschritt und Qualitätswert
- Start/Stop des Scans
- Export des erfassten Meshes als OBJ
- Teilen der OBJ-Datei über das iOS-Share-Menü
- WebKit-Bridge für `start`, `stop` und `export`

## In Xcode einrichten

1. In Xcode ein neues **iOS App**-Projekt mit SwiftUI erstellen.
2. Die Swift-Dateien aus diesem Ordner in das App-Target aufnehmen.
3. In der Target-Konfiguration `Info.plist` den Schlüssel `NSCameraUsageDescription` ergänzen.
4. Als Deployment Target iOS 16 oder höher verwenden.
5. Das Projekt auf einem LiDAR-fähigen iPhone/iPad starten, nicht im Simulator.
6. In der App „Scan starten“ drücken, das Objekt langsam umrunden, „Beenden“ drücken und anschließend „OBJ exportieren“.

## Wichtig

Die Web-App allein kann in Safari nicht auf den LiDAR-Sensor zugreifen. Dafür ist diese native iOS-App oder eine gleichwertige WKWebView-Hülle mit Bridge notwendig. Die Statik- und Tragfähigkeitswerte aus dem Webprojekt werden durch den Scan nicht automatisch fachlich geprüft.
