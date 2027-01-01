import SwiftUI
import ARKit
import RealityKit

struct LiDARScannerView: UIViewRepresentable {
    @ObservedObject var sessionManager: LiDARSessionManager

    func makeCoordinator() -> Coordinator {
        Coordinator(sessionManager: sessionManager)
    }

    func makeUIView(context: Context) -> ARView {
        let arView = ARView(frame: .zero)
        context.coordinator.attach(arView: arView)
        return arView
    }

    func updateUIView(_ uiView: ARView, context: Context) {}

    static func dismantleUIView(_ uiView: ARView, coordinator: Coordinator) {
        coordinator.sessionManager.stopScan()
    }

    final class Coordinator {
        let sessionManager: LiDARSessionManager

        init(sessionManager: LiDARSessionManager) {
            self.sessionManager = sessionManager
        }

        func attach(arView: ARView) {
            sessionManager.attach(arView: arView)
        }
    }
}
