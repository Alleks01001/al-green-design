import SwiftUI

struct ContentView: View {
    @StateObject private var sessionManager = LiDARSessionManager()
    @State private var exportedURL: URL?
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                LiDARScannerView(sessionManager: sessionManager)
                    .overlay(alignment: .top) {
                        statusPanel
                            .padding()
                    }
                    .clipShape(RoundedRectangle(cornerRadius: 16))
                    .padding(.horizontal)

                controls
                    .padding()
            }
            .navigationTitle("AL Green LiDAR")
            .navigationBarTitleDisplayMode(.inline)
            .background(Color(.systemGroupedBackground))
        }
    }

    private var statusPanel: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(sessionManager.status)
                .font(.subheadline.weight(.semibold))
            ProgressView(value: Double(sessionManager.progress), total: 100)
            HStack {
                Label("Qualität (sessionManager.quality.label)", systemImage: "checkmark.shield")
                Spacer()
                Text("(sessionManager.quality.score)%")
                    .monospacedDigit()
            }
            .font(.caption)
        }
        .padding(12)
        .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 12))
    }

    private var controls: some View {
        VStack(spacing: 10) {
            HStack(spacing: 10) {
                Button {
                    sessionManager.startScan()
                } label: {
                    Label("Scan starten", systemImage: "viewfinder")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .disabled(sessionManager.isScanning)

                Button {
                    sessionManager.stopScan()
                } label: {
                    Label("Beenden", systemImage: "stop.fill")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)
                .disabled(!sessionManager.isScanning)
            }

            HStack(spacing: 10) {
                Button {
                    do {
                        exportedURL = try sessionManager.exportCurrentScan()
                        errorMessage = nil
                    } catch {
                        errorMessage = error.localizedDescription
                    }
                } label: {
                    Label("OBJ exportieren", systemImage: "square.and.arrow.up")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)
                .disabled(sessionManager.isScanning || sessionManager.quality.score == 0)

                if let exportedURL {
                    ShareLink(item: exportedURL) {
                        Label("Teilen", systemImage: "square.and.arrow.up.on.square")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.bordered)
                }
            }

            if let errorMessage {
                Text(errorMessage)
                    .font(.footnote)
                    .foregroundStyle(.red)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }

            Text("Bewege das iPhone langsam und halte die zu scannende Fläche vollständig im Bild. Das Ergebnis wird als OBJ-Datei exportiert und kann anschließend in AL Green importiert werden.")
                .font(.footnote)
                .foregroundStyle(.secondary)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}
