import Foundation
import ARKit
import RealityKit
import SwiftUI

final class LiDARSessionManager: NSObject, ObservableObject, ARSessionDelegate {
    private weak var arView: ARView?
    private let meshCollector = MeshCollector()
    private let qualityManager = ScanQualityManager()

    @Published private(set) var isScanning = false
    @Published private(set) var progress = 0
    @Published private(set) var quality = ScanQuality(score: 0, label: "Noch kein Scan")
    @Published private(set) var status = "Scan bereit."
    @Published private(set) var lastExportURL: URL?

    func attach(arView: ARView) {
        self.arView = arView
        arView.session.delegate = self
    }

    func startScan() {
        guard ARWorldTrackingConfiguration.isSupported else {
            status = "ARKit wird auf diesem Gerät nicht unterstützt."
            return
        }

        guard ARWorldTrackingConfiguration.supportsSceneReconstruction(.mesh) else {
            status = "Für dieses Gerät ist keine LiDAR-Szenenrekonstruktion verfügbar."
            return
        }

        let configuration = ARWorldTrackingConfiguration()
        configuration.sceneReconstruction = ARWorldTrackingConfiguration.supportsSceneReconstruction(.meshWithClassification)
            ? .meshWithClassification
            : .mesh
        configuration.environmentTexturing = .automatic
        configuration.planeDetection = [.horizontal, .vertical]

        meshCollector.reset()
        qualityManager.reset()
        progress = 0
        quality = qualityManager.current
        status = "Scan läuft. Bewege das iPhone langsam um das Objekt."
        isScanning = true
        arView?.session.run(configuration, options: [.resetTracking, .removeExistingAnchors])
    }

    func stopScan() {
        arView?.session.pause()
        isScanning = false
        status = meshCollector.meshCount > 0
            ? "Scan beendet. Das Ergebnis kann exportiert werden."
            : "Scan beendet. Es wurden noch keine Mesh-Daten erfasst."
    }

    func exportCurrentScan() throws -> URL {
        guard meshCollector.meshCount > 0 else {
            throw LiDARError.noMeshData
        }

        let url = try MeshExporter.exportOBJ(snapshot: meshCollector.snapshot())
        lastExportURL = url
        status = "Scan exportiert: (url.lastPathComponent)"
        return url
    }

    func session(_ session: ARSession, didUpdate anchors: [ARAnchor]) {
        guard isScanning else { return }

        for anchor in anchors {
            guard let meshAnchor = anchor as? ARMeshAnchor else { continue }
            meshCollector.update(anchor: meshAnchor)
        }

        qualityManager.update(meshCount: meshCollector.meshCount, vertexCount: meshCollector.totalVertexCount)
        quality = qualityManager.current
        progress = min(95, max(progress, min(95, meshCollector.meshCount * 5)))
    }

    func session(_ session: ARSession, didFailWithError error: Error) {
        isScanning = false
        status = "LiDAR-Fehler: (error.localizedDescription)"
    }

    func sessionWasInterrupted(_ session: ARSession) {
        isScanning = false
        status = "Scan unterbrochen. Starte ihn erneut."
    }
}

enum LiDARError: LocalizedError {
    case noMeshData

    var errorDescription: String? {
        switch self {
        case .noMeshData:
            return "Noch keine Mesh-Daten vorhanden."
        }
    }
}
