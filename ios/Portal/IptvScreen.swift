import SwiftUI
import WebKit

/// IPTV dentro de Portal: IPTVnator (MIT) funcionando con su propio servidor local. Sin bloqueo de Portal: es una app, no una página.
struct IptvScreen: View {
    @Environment(\.dismiss) private var dismiss
    @State private var bar = true
    @StateObject private var ctl = WebController()
    @State private var ok = IptvServer.shared.start()

    var body: some View {
        ZStack(alignment: .bottom) {
            Color.black.ignoresSafeArea()
            if ok {
                IptvRepresentable(ctl: ctl).ignoresSafeArea(edges: .bottom)
            } else {
                VStack(spacing: 12) {
                    Text("No se pudo iniciar IPTV").foregroundColor(.white)
                    Button("Reintentar") { ok = IptvServer.shared.start() }
                }
            }
            if bar {
                HStack(spacing: 28) {
                    Button { dismiss() } label: { Image(systemName: "house.fill") }
                    Button { ctl.web?.goBack() } label: { Image(systemName: "chevron.left") }
                    Button { ctl.web?.reload() } label: { Image(systemName: "arrow.clockwise") }
                    Button { withAnimation(.easeOut(duration: 0.15)) { bar = false } } label: { Image(systemName: "chevron.down") }
                }
                .font(.system(size: 20, weight: .semibold))
                .foregroundColor(.white)
                .padding(.horizontal, 22).padding(.vertical, 12)
                .background(.ultraThinMaterial, in: Capsule())
                .padding(.bottom, 8)
            } else {
                Button { withAnimation(.easeOut(duration: 0.15)) { bar = true } } label: {
                    Image(systemName: "chevron.up").foregroundColor(.white).padding(10)
                        .background(.ultraThinMaterial, in: Circle())
                }.padding(.bottom, 6)
            }
        }
        .statusBarHidden(true)
    }
}

struct IptvRepresentable: UIViewRepresentable {
    let ctl: WebController
    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let cfg = WKWebViewConfiguration()
        cfg.allowsInlineMediaPlayback = true
        cfg.mediaTypesRequiringUserActionForPlayback = []
        if #available(iOS 15.4, *) { cfg.preferences.isElementFullscreenEnabled = true }
        // Los datos (listas, favoritos) se guardan en el almacén normal de la app: el origen 127.0.0.1:43332 es fijo.
        let w = WKWebView(frame: .zero, configuration: cfg)
        w.navigationDelegate = context.coordinator
        w.uiDelegate = context.coordinator
        w.isOpaque = false
        w.backgroundColor = .black
        w.scrollView.contentInsetAdjustmentBehavior = .never
        ctl.web = w
        w.load(URLRequest(url: IptvServer.shared.url))
        return w
    }
    func updateUIView(_ uiView: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = action.request.url else { decisionHandler(.allow); return }
            let s = url.scheme?.lowercased() ?? ""
            if ["about", "blob", "data"].contains(s) || (url.host == "127.0.0.1" && url.port == Int(IptvServer.port)) { decisionHandler(.allow); return }
            // Enlaces a otros sitios (GitHub, etc.) se abren en Safari, nunca dentro de IPTV.
            if action.navigationType == .linkActivated, s == "http" || s == "https" { UIApplication.shared.open(url) }
            decisionHandler(.cancel)
        }
        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            if let u = action.request.url, ["http", "https"].contains(u.scheme?.lowercased() ?? "") { UIApplication.shared.open(u) }
            return nil
        }
        func webView(_ w: WKWebView, runJavaScriptConfirmPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) { completionHandler(true) }
        func webView(_ w: WKWebView, runJavaScriptAlertPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping () -> Void) { completionHandler() }
    }
}
