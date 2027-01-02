'use client';

import { useEffect, useRef, useState } from 'react';
import { objBoundsToCad, parseObjMesh, type ObjMesh } from '@/lib/mobile/objToCad';
import { useProjectStore } from '@/stores/projectStore';
import { detectLiDARBridge, exportNativeLiDARScan, startNativeLiDARScan, stopNativeLiDARScan, type LiDARBridgeStatus } from '@/lib/mobile/lidarBridge';

type NativeResult = { type?: string; progress?: number; fileUrl?: string; message?: string };

function ObjMeshPreview({ mesh }: { mesh: ObjMesh }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;

    const width = canvas.clientWidth || 640;
    const height = canvas.clientHeight || 420;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    context.fillStyle = '#08131f';
    context.fillRect(0, 0, width, height);

    const xs = mesh.vertices.map(vertex => vertex[0]);
    const zs = mesh.vertices.map(vertex => vertex[2]);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minZ = Math.min(...zs), maxZ = Math.max(...zs);
    const scale = Math.min((width - 32) / Math.max(maxX - minX, 0.1), (height - 32) / Math.max(maxZ - minZ, 0.1));
    const point = (index: number) => [
      16 + (mesh.vertices[index][0] - minX) * scale,
      height - 16 - (mesh.vertices[index][2] - minZ) * scale
    ];

    context.strokeStyle = '#7dd3fc';
    context.globalAlpha = 0.72;
    context.lineWidth = 0.7;
    for (const [a, b, c] of mesh.faces.slice(0, 24000)) {
      const pa = point(a), pb = point(b), pc = point(c);
      context.beginPath();
      context.moveTo(pa[0], pa[1]);
      context.lineTo(pb[0], pb[1]);
      context.lineTo(pc[0], pc[1]);
      context.closePath();
      context.stroke();
    }
    context.globalAlpha = 1;
    context.fillStyle = '#d7f9ff';
    context.font = '12px system-ui';
    context.fillText(mesh.vertices.length.toLocaleString('de-AT') + ' Vertices · ' + mesh.faces.length.toLocaleString('de-AT') + ' Dreiecke', 16, 20);
  }, [mesh]);

  return <canvas ref={canvasRef} className="scanMeshPreview" aria-label="LiDAR-Mesh-Vorschau" />;
}

export default function ScanStudio() {
  const store = useProjectStore();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [nativeScanning, setNativeScanning] = useState(false);
  const [status, setStatus] = useState('Scan-Modul bereit.');
  const [progress, setProgress] = useState(0);
  const [bridge, setBridge] = useState<LiDARBridgeStatus>(() => ({ available: false, platform: 'web-fallback', message: 'Prüfe Gerät...' }));
  const [files, setFiles] = useState<string[]>([]);
  const [mesh, setMesh] = useState<ObjMesh | null>(null);

  useEffect(() => {
    setBridge(detectLiDARBridge());
    window.ALGreenNativeScanResult = (payload: unknown) => {
      const result = payload as NativeResult;
      if (result?.type === 'scan-started') { setNativeScanning(true); setProgress(0); setStatus('LiDAR-Scan läuft. Bewege das Gerät langsam um das Objekt.'); }
      if (result?.type === 'scan-progress') { setNativeScanning(true); setProgress(Math.max(0, Math.min(100, Number(result.progress || 0)))); setStatus('LiDAR-Scan läuft: ' + Math.round(Number(result.progress || 0)) + '%'); }
      if (result?.type === 'scan-stopped') { setNativeScanning(false); setStatus('LiDAR-Scan beendet. Du kannst das Ergebnis exportieren.'); }
      if (result?.type === 'scan-completed') { setNativeScanning(false); setProgress(100); setStatus('LiDAR-Scan exportiert' + (result.fileUrl ? ' · ' + result.fileUrl : '')); }
      if (result?.type === 'scan-error') { setNativeScanning(false); setStatus('LiDAR-Fehler: ' + (result.message || 'Unbekannter Fehler')); }
    };
    return () => { delete window.ALGreenNativeScanResult; };
  }, []);

  async function startCameraFallback() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play(); }
      setCameraActive(true); setStatus('Kamera-Fallback aktiv. Achtung: Das ist kein LiDAR-Scan.');
    } catch (error) { setStatus('Kamera konnte nicht gestartet werden: ' + String(error)); }
  }

  function stopCamera() {
    const stream = videoRef.current?.srcObject as MediaStream | null;
    stream?.getTracks().forEach(track => track.stop());
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraActive(false); setStatus('Kamera-Fallback beendet.');
  }

  function startLiDAR() {
    if (!bridge.available || !startNativeLiDARScan('current-project')) { setStatus('Echter LiDAR-Scan nicht verfügbar: Öffne diese Seite in der nativen AL-Green-iOS-App.'); return; }
    setNativeScanning(true); setProgress(0); setStatus('Native LiDAR-Scan-Anforderung gesendet.');
  }

  function stopLiDAR() {
    if (!stopNativeLiDARScan()) { setStatus('Stop-Befehl konnte nicht an die native App gesendet werden.'); return; }
    setNativeScanning(false); setStatus('LiDAR-Scan wird beendet …');
  }

  function exportLiDAR() {
    if (!exportNativeLiDARScan()) { setStatus('Export-Befehl konnte nicht an die native App gesendet werden.'); return; }
    setStatus('LiDAR-Mesh wird exportiert …');
  }

  async function onFiles(selected: FileList | null) {
    if (!selected) return;
    const imported: string[] = [];
    for (const file of Array.from(selected)) {
      imported.push(file.name + ' · ' + (file.size / 1024 / 1024).toFixed(2) + ' MB');
      if (!file.name.toLowerCase().endsWith('.obj')) continue;
      try {
        const parsed = parseObjMesh(await file.text());
        setMesh(parsed);
        const bounds = parsed.bounds;
        const result = objBoundsToCad(bounds, file.name);
        store.addEntityWithBim(result.entity, result.bim, 'LiDAR-Scan importiert');
        store.setViewMode('3d');
        setStatus('OBJ importiert: ' + bounds.vertexCount.toLocaleString('de-AT') + ' Vertices als Bestandsgrundlage.');
      } catch (error) {
        setStatus(error instanceof Error ? error.message : 'OBJ-Datei konnte nicht verarbeitet werden.');
      }
    }
    setFiles(imported);
    if (!imported.some(file => file.toLowerCase().includes('.obj'))) setStatus(imported.length + ' Scan-Datei(en) ausgewählt. OBJ-Dateien können als CAD-Grundlage importiert werden.');
  }

  return (
    <main className="scanPage">
      <section className="scanHero">
        <p>AL Green Design · LiDAR / ARKit</p>
        <h1>Scan- und Import-Studio</h1>
        <p>Native iPhone-App für echten LiDAR-Mesh-Scan. Der Webbrowser bietet nur Kamera-Fallback und Dateiimport.</p>
      </section>
      <section className="scanGrid">
        <aside className="panel">
          <h2>Gerätestatus</h2>
          <div className="item"><strong>{bridge.available ? 'Native Scan-Bridge verfügbar' : 'Kein nativer LiDAR-Zugriff'}</strong><span>{bridge.message}</span></div>
          <h2 style={{ marginTop: 16 }}>Scan-Modi</h2>
          <button className="btn primary" style={{ width: '100%', marginBottom: 8 }} onClick={startLiDAR} disabled={!bridge.available || nativeScanning}>Echten LiDAR-Scan starten</button>
          <button className="btn" style={{ width: '100%', marginBottom: 8 }} onClick={stopLiDAR} disabled={!nativeScanning}>LiDAR-Scan beenden</button>
          <button className="btn" style={{ width: '100%', marginBottom: 8 }} onClick={exportLiDAR} disabled={!bridge.available || nativeScanning}>LiDAR-Mesh exportieren</button>
          <button className="btn" style={{ width: '100%', marginBottom: 8 }} onClick={cameraActive ? stopCamera : startCameraFallback}>{cameraActive ? 'Kamera-Fallback stoppen' : 'Kamera-Fallback öffnen'}</button>
          <label className="file">OBJ-/Scan-Dateien importieren<input hidden type="file" multiple accept=".ply,.obj,.glb,.gltf,.usdz,.json,.zip,image/*" onChange={event => void onFiles(event.target.files)} /></label>
          <div className="hint" style={{ marginTop: 12 }}>OBJ-Dateien werden als Bestandsgrundlage mit Breite, Tiefe und Höhe in das CAD übernommen. Die Original-Mesh-Geometrie bleibt als Datei erhalten.</div>
        </aside>
        <section className="scanViewer">
          <video ref={videoRef} className="scanVideo" playsInline muted />
          {!cameraActive && <div className="scanPlaceholder">{bridge.available ? 'Native LiDAR-/Depth-Scan bereit' : 'Kamera-/Datei-Fallback'}</div>}
          {progress > 0 && <div className="scanProgress"><div className="scanProgressBar" style={{ width: progress + '%' }} /><span>{Math.round(progress)}%</span></div>}
        </section>
        <aside className="panel">
          <h2>Status</h2><div className="hint">{status}</div>
          <h2 style={{ marginTop: 16 }}>Ausgewählte Dateien</h2>
          <div className="list">{files.length === 0 && <div className="item"><span>Noch keine Scan-Datei ausgewählt.</span></div>}{files.map(file => <div className="item" key={file}><span>{file}</span></div>)}</div>
          <h2 style={{ marginTop: 16 }}>Ziel im CAD</h2>
          <div className="list">{['Bestandsgebäude / Geländegrundlage', 'Breite, Tiefe und Höhe', 'BIM-Kennzeichnung „LiDAR-Scan“', 'Originaldatei für spätere Mesh-Ansicht'].map(item => <div className="item" key={item}><strong>{item}</strong></div>)}</div>
        </aside>
      </section>
    </main>
  );
}
