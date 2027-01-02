import Combine
import Foundation
import WebKit

final class WebBridge: NSObject, WKScriptMessageHandler {
    weak var webView: WKWebView?
    let sessionManager: LiDARSessionManager
    private var cancellables = Set<AnyCancellable>()

    init(webView: WKWebView, sessionManager: LiDARSessionManager) {
        self.webView = webView
        self.sessionManager = sessionManager
        super.init()

        sessionManager.$progress
            .combineLatest(sessionManager.$status)
            .receive(on: RunLoop.main)
            .sink { [weak self] progress, status in
                self?.sendToWeb([
                    "type": "scan-progress",
                    "progress": progress,
                    "message": status
                ])
            }
            .store(in: &cancellables)
    }

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        guard message.name == "ALGreenLiDAR",
              let body = message.body as? [String: Any],
              let action = body["action"] as? String
        else { return }

        switch action {
        case "start":
            sessionManager.startScan()
            sendToWeb([
                "type": "scan-started",
                "sessionId": UUID().uuidString
            ])
        case "stop":
            sessionManager.stopScan()
            sendToWeb(["type": "scan-stopped"])
        case "export":
            do {
                let url = try sessionManager.exportCurrentScan()
                sendToWeb([
                    "type": "scan-completed",
                    "fileUrl": url.absoluteString
                ])
            } catch {
                sendToWeb([
                    "type": "scan-error",
                    "message": error.localizedDescription
                ])
            }
        default:
            sendToWeb([
                "type": "scan-error",
                "message": "Unbekannte Scan-Aktion."
            ])
        }
    }

    func sendToWeb(_ payload: [String: Any]) {
        guard
            let data = try? JSONSerialization.data(withJSONObject: payload),
            let json = String(data: data, encoding: .utf8)
        else { return }

        webView?.evaluateJavaScript(
            "window.ALGreenNativeScanResult && window.ALGreenNativeScanResult((json));"
        )
    }

    deinit {
        cancellables.removeAll()
    }
}
