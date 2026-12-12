import SwiftUI
import WebKit

/// Pantalla completa de una página, con el mismo bloqueo que Portal en Android.
struct WebScreen: View {
    let site: Site
    @Environment(\.dismiss) private var dismiss
    @State private var bar = true
    @StateObject private var ctl = WebController()

    var body: some View {
        ZStack(alignment: .bottom) {
            Color.black.ignoresSafeArea()
            WebRepresentable(ctl: ctl, start: site.url)
                .ignoresSafeArea(edges: .bottom)
            if bar {
                HStack(spacing: 28) {
                    Button { dismiss() } label: { Image(systemName: "house.fill") }
                    Button { ctl.web?.goBack() } label: { Image(systemName: "chevron.left") }
                    Button { ctl.web?.goForward() } label: { Image(systemName: "chevron.right") }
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

final class WebController: ObservableObject {
    weak var web: WKWebView?
}

struct WebRepresentable: UIViewRepresentable {
    let ctl: WebController
    let start: String

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let cfg = WKWebViewConfiguration()
        cfg.allowsInlineMediaPlayback = true
        cfg.mediaTypesRequiringUserActionForPlayback = []
        cfg.preferences.javaScriptCanOpenWindowsAutomatically = false
        if #available(iOS 15.4, *) { cfg.preferences.isElementFullscreenEnabled = true }
        let uc = cfg.userContentController
        // Página principal: guardia completa (pop-ups, avisos, capas, anuncios flotantes, aprendizaje).
        uc.addUserScript(WKUserScript(source: Scripts.shim + Scripts.top, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        // Marcos dentro de la página (reproductores, anuncios): también se vigilan. Android no puede hacerlo; aquí sí.
        uc.addUserScript(WKUserScript(source: Scripts.shim + "if(window.top!==window){" + Scripts.frameGuard + Scripts.frame + "\n}", injectionTime: .atDocumentStart, forMainFrameOnly: false))
        uc.add(context.coordinator, name: "learn")
        uc.add(context.coordinator, name: "hide")
        // Cajas de publicidad que ya se quitaron en este sitio: se esconden desde el primer instante.
        if let h = URL(string: start)?.host {
            let sel = UserDefaults.standard.stringArray(forKey: "hide:" + Blocker.site(h.lowercased())) ?? []
            if !sel.isEmpty, let data = try? JSONEncoder().encode(sel.joined(separator: ",") + "{display:none!important}"),
               let lit = String(data: data, encoding: .utf8) {
                let js = "(function(){var go=function(){var s=document.createElement('style');s.id='webtv-hide';s.textContent=" + lit
                    + ";document.documentElement.appendChild(s)};if(document.documentElement){go();return}var mo=new MutationObserver(function(){if(document.documentElement){mo.disconnect();go()}});mo.observe(document,{childList:true})})();"
                uc.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
            }
        }
        for l in Blocker.shared.ruleLists { uc.add(l) }

        let w = WKWebView(frame: .zero, configuration: cfg)
        w.navigationDelegate = context.coordinator
        w.uiDelegate = context.coordinator
        w.allowsBackForwardNavigationGestures = true
        w.isOpaque = false
        w.backgroundColor = .black
        w.scrollView.contentInsetAdjustmentBehavior = .never
        context.coordinator.web = w
        ctl.web = w
        // Si las reglas todavía se estaban compilando, se agregan en cuanto estén listas.
        context.coordinator.observer = NotificationCenter.default.addObserver(forName: .portalRulesReady, object: nil, queue: .main) { _ in
            for l in Blocker.shared.ruleLists { w.configuration.userContentController.add(l) }
        }
        if let u = URL(string: start) { w.load(URLRequest(url: u)) }
        return w
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    static func dismantleUIView(_ uiView: WKWebView, coordinator: Coordinator) {
        if let o = coordinator.observer { NotificationCenter.default.removeObserver(o) }
        uiView.configuration.userContentController.removeScriptMessageHandler(forName: "learn")
        uiView.configuration.userContentController.removeScriptMessageHandler(forName: "hide")
    }

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
        weak var web: WKWebView?
        var observer: NSObjectProtocol?

        private var pageHost: String? { web?.url?.host?.lowercased() }

        // Cada dirección (página, marco o ventana) se revisa contra la lista completa.
        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = action.request.url else { decisionHandler(.allow); return }
            let scheme = url.scheme?.lowercased() ?? ""
            if scheme == "about" || scheme == "blob" || scheme == "data" || scheme == "javascript" { decisionHandler(.allow); return }
            if scheme != "http" && scheme != "https" {           // itms://, intent://, tiendas de apps, etc.
                decisionHandler(.cancel); return
            }
            let host = (url.host ?? "").lowercased()
            if Blocker.shared.isAd(host: host, pageHost: pageHost) { decisionHandler(.cancel); return }
            decisionHandler(.allow)
        }

        // Ventanas nuevas: nunca. Si el destino es de otro sitio, se aprende para siempre.
        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            if let h = action.request.url?.host?.lowercased() {
                if Blocker.login.contains(h) { webView.load(action.request) }
                else { Blocker.shared.learn(host: h, pageHost: pageHost) }
            }
            return nil
        }

        func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage) {
            guard let h = message.body as? String else { return }
            if message.name == "hide" {
                guard h.count < 200, !h.contains("\n"), let host = pageHost else { return }
                let key = "hide:" + Blocker.site(host)
                var cur = UserDefaults.standard.stringArray(forKey: key) ?? []
                if cur.count < 60 && !cur.contains(h) { cur.append(h); UserDefaults.standard.set(cur, forKey: key) }
                return
            }
            guard message.name == "learn" else { return }
            Blocker.shared.learn(host: h, pageHost: pageHost)
        }

        // Avisos de JavaScript: ninguno.
        func webView(_ w: WKWebView, runJavaScriptAlertPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping () -> Void) { completionHandler() }
        func webView(_ w: WKWebView, runJavaScriptConfirmPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) { completionHandler(false) }
        func webView(_ w: WKWebView, runJavaScriptTextInputPanelWithPrompt p: String, defaultText d: String?, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping (String?) -> Void) { completionHandler(nil) }
    }
}
