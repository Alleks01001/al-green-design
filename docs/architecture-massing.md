# Architektur im 3D-Studio

## Grundriss mit festen Maßen

1. Oben „3D“, dann „Freier Umriss“ und „Draufsicht“ wählen. „Zeichnen als“ steht auf „Baukörper“. Höhe und Unterkante kontrollieren.
2. Ersten Punkt setzen. Entweder weitere Punkte mit der Maus oder einem Finger setzen oder „Länge & Winkel“ öffnen. Zum Beispiel viermal „Setzen“: 4,25 m bei 0°, 3,125 m bei 90°, 4,25 m bei 180°, 3,125 m bei 270°. Damit ist der rechteckige Grundriss geschlossen. Die Winkel sind absolut in Planrichtung (0° rechts, 90° unten). Die Eingabe hat Vorrang vor Raster und Objektfang.
3. Für andere Formen „Freie Kurve“ durch Kontrollpunkte legen oder „Rundform“ diagonal aufziehen. Mit „Baukörper schließen“ abschließen, „↶ Punkt“ korrigiert die letzte Ecke. Auf dem Touchscreen mit zwei Fingern zoomen und die Ansicht verschieben, ohne einen Punkt zu setzen.
4. Zum Ändern „Auswahl“ wählen und das Bauteil ziehen. „Ecken bearbeiten“ zeigt einzelne Griffe. Über „Fassade“ den gesamten Baukörper und über „Einzelfläche“ einzelne Segmente ändern. Bei Kurven entspricht ein Segment einem kurzen Teilstück.

## Fassade bearbeiten

1. Oben „Auswahl“ wählen und in 3D auf die Wand tippen. Die türkis umrandete Fläche entspricht der „Einzelfläche“ in der Leiste. „Flächenstil“ wirkt nur auf diese Seite.
2. „Seite … · Öffnung setzen“ fügt ein Element mittig ein. Für freie Positionen oben unter „Möbel & Garten“ aus „Fenster & Türen“ wählen, auf die Fassade tippen und zum Schluss „Beenden“ drücken.
3. Das Fenster oder die Tür auswählen. Die Leiste zeigt den Abstand von der ersten Ecke der Seite zur Öffnungsmitte, Breite, Höhe und Brüstung ab Fußboden. „Zur Wand“ wählt den Baukörper wieder aus.
4. Eine Öffnung muss auf ein einzelnes gerades Segment passen. Zwischen Öffnungen und zum Rand hält der Editor 5 cm frei (Zeichenregel, kein bautechnischer Nachweis). Auf kurzen Kurvenabschnitten sind breite Öffnungen daher nicht möglich.
5. „Geschoss kopieren“ und „Duplizieren“ übernehmen die eingesetzten Öffnungen mit eigenen IDs. Automatisch erzeugte Fassadenraster sind dagegen Teil des Flächenstils.
6. Für eine Fensterreihe das einzelne Fenster auswählen und oben „Duplizieren“ drücken. Die Kopie sucht auf derselben Wand einen freien Platz mit möglichst 30 cm Zwischenraum. Ist der Abschnitt voll, bleibt der Entwurf unverändert.
7. Bei Drehflügeltüren „Anschlag“ und „Öffnung (°)“ oben ändern. 0° schließt die Tür, 90° öffnet sie im rechten Winkel. „Öffnungsrichtung umkehren“ wechselt die Wandseite. Grundriss und 3D verwenden denselben Drehpunkt. Keine Prüfung des Schwenkbereichs auf Möbel oder andere Hindernisse.

## Etagen und Einrichtung

- „Geschoss kopieren“ erzeugt die nächste Gebäudehülle. Für einen abweichenden Grundriss das Gebäude markieren, „Freier Umriss“ und „Auf Auswahl zeichnen“ wählen.
- Ein Geschoss über „Innen ausbauen“ am ausgewählten Baukörper oder oben über „Alle Geschosse“ auswählen. Die Geschossansicht blendet andere Ebenen und das Dach aus. Das Modell bleibt vollständig gespeichert.
- „Innenwand“, „Träger“ und „Stütze“ verwenden im gewählten Geschoss die Boden- bzw. Deckenhöhe. Für einen Träger zuerst den Querschnitt festlegen. Türen und Fenster aus der Objektdatenbank auf eine Wand setzen. Bei einer Innenwand kann nach dem ersten Punkt auch die genaue Länge mit Winkel eingegeben werden.
- Unter „Möbel & Garten“ ein Objekt auswählen, mehrfach platzieren und „Beenden“ drücken. „Gesamtmodell“ zeigt wieder alle Ebenen. „Dach ausblenden“ allein blendet keine Obergeschosse aus.
- Im Bereich „Landschaft“ einen Umriss für Terrasse, Beet, Wasser oder Weg wählen. Die Projektbeispiele lassen sich über „Projekt“ öffnen; vorher den eigenen Stand als .algreen sichern.

## Grenzen

Das Modell ist ein browserbasierter Entwurfseditor. Fassaden und Türfelder sind geometrische Visualisierungen; sie ersetzen keine detaillierten Bauteilanschlüsse. Dächer sind flach, als Sattel- oder Pultdach modellierbar. Freie 3D-Flächen, NURBS, beliebige Schnitte und vollständiger IFC-/BIM-Austausch sind nicht implementiert. Die Statik ist eine Vorbemessung, kein normgerechter Standsicherheitsnachweis. Auskragungen, Anschlüsse und Gründung müssen fachlich nachgewiesen werden.
