import SwiftUI

/// Busca si hay una versión nueva de Portal (la misma que publica el computador) y la muestra en una tarjeta abajo.
final class UpdateCheck: ObservableObject {
    @Published var latest: String?

    static var current: String { Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0" }
    static let ipa = "https://github.com/MatiasVasquez23/portal-desktop/releases/download/ios-latest/Portal.ipa"
    static let page = "https://github.com/MatiasVasquez23/portal-desktop/releases/tag/ios-latest"

    /// true si a es más nueva que b (1.8.17 > 1.8.9).
    static func newer(_ a: String, than b: String) -> Bool {
        let x = a.split(separator: ".").map { Int($0) ?? 0 }, y = b.split(separator: ".").map { Int($0) ?? 0 }
        for i in 0..<max(x.count, y.count) {
            let p = i < x.count ? x[i] : 0, q = i < y.count ? y[i] : 0
            if p != q { return p > q }
        }
        return false
    }

    func check() {
        // Las copias antiguas (versión 1.0) no saben su número real: no avisan nada.
        guard UpdateCheck.current != "1.0",
              let url = URL(string: "https://api.github.com/repos/MatiasVasquez23/portal-desktop/releases/latest") else { return }
        var r = URLRequest(url: url)
        r.timeoutInterval = 15
        r.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept")
        URLSession.shared.dataTask(with: r) { data, resp, _ in
            guard (resp as? HTTPURLResponse)?.statusCode == 200, let data = data,
                  let j = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  var tag = j["tag_name"] as? String else { return }
            if tag.hasPrefix("v") { tag.removeFirst() }
            guard UpdateCheck.newer(tag, than: UpdateCheck.current),
                  UserDefaults.standard.string(forKey: "upd_hide") != tag else { return }
            DispatchQueue.main.async { withAnimation(.easeOut(duration: 0.3)) { self.latest = tag } }
        }.resume()
    }

    func hide() {
        if let v = latest { UserDefaults.standard.set(v, forKey: "upd_hide") }
        withAnimation(.easeOut(duration: 0.25)) { latest = nil }
    }

    /// Abre AltStore o SideStore con la versión nueva; si no hay ninguno, la página de descarga.
    func install() {
        let enc = UpdateCheck.ipa.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? UpdateCheck.ipa
        let tries = ["altstore://install?url=" + enc, "sidestore://install?url=" + enc].compactMap { URL(string: $0) }
        func go(_ i: Int) {
            guard i < tries.count else {
                if let u = URL(string: UpdateCheck.page) { UIApplication.shared.open(u) }
                return
            }
            UIApplication.shared.open(tries[i]) { ok in if !ok { go(i + 1) } }
        }
        go(0)
    }
}

/// Tarjeta del aviso, con el mismo estilo del inicio.
struct UpdateBanner: View {
    @ObservedObject var check: UpdateCheck
    let lite: Bool
    let accent: Color

    var body: some View {
        if let v = check.latest {
            let text: Color = lite ? Color(red: 0.07, green: 0.08, blue: 0.11) : .white
            HStack(alignment: .top, spacing: 12) {
                Image(systemName: "arrow.down.circle.fill").font(.system(size: 26)).foregroundColor(accent)
                VStack(alignment: .leading, spacing: 4) {
                    Text("Hay una versión nueva de Portal").font(.subheadline.weight(.semibold)).foregroundColor(text)
                    Text("La \(v) ya está lista. Se instala con AltStore o SideStore, como la primera vez.")
                        .font(.footnote).foregroundColor(text.opacity(0.7)).fixedSize(horizontal: false, vertical: true)
                    HStack(spacing: 10) {
                        Button { check.install() } label: {
                            Text("Actualizar").font(.footnote.weight(.semibold))
                                .padding(.horizontal, 14).padding(.vertical, 8)
                                .foregroundColor(.black)
                                .background(accent, in: RoundedRectangle(cornerRadius: 9))
                        }
                        Button { check.hide() } label: {
                            Text("Más tarde").font(.footnote.weight(.semibold)).foregroundColor(text.opacity(0.8))
                                .padding(.horizontal, 10).padding(.vertical, 8)
                        }
                    }
                    .padding(.top, 4)
                }
                Spacer(minLength: 0)
                Button { check.hide() } label: {
                    Image(systemName: "xmark").font(.system(size: 13, weight: .bold)).foregroundColor(text.opacity(0.6)).frame(width: 28, height: 28)
                }
                .accessibilityLabel("Cerrar aviso")
            }
            .padding(14)
            .frame(maxWidth: 460)
            .background(ZStack {
                RoundedRectangle(cornerRadius: 16, style: .continuous).fill(Cine.paper(lite))
                RoundedRectangle(cornerRadius: 16, style: .continuous).fill(Cine.surface(lite))
            })
            .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(accent.opacity(0.45), lineWidth: 1))
            .shadow(color: .black.opacity(0.35), radius: 18, y: 8)
            .padding(.horizontal, 14)
            .padding(.bottom, 12)
            .transition(.move(edge: .bottom).combined(with: .opacity))
        }
    }
}
