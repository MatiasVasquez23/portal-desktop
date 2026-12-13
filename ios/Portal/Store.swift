import Foundation

struct Site: Codable, Identifiable, Equatable {
    var id = UUID()
    var name: String
    var url: String
}

/// Lista de páginas del usuario; también se trae la lista compartida con la tele y el celular.
final class SiteStore: ObservableObject {
    @Published var sites: [Site] = [] { didSet { save() } }
    /// Favoritos de este iPhone (direcciones, en el orden en que se marcaron).
    @Published var favs: [String] = UserDefaults.standard.stringArray(forKey: "favs") ?? [] { didSet { UserDefaults.standard.set(favs, forKey: "favs") } }

    /// Los favoritos primero y después el resto, en el orden de la lista.
    var ordered: [Site] {
        let f = favs.compactMap { u in sites.first { $0.url == u } }
        return f + sites.filter { !favs.contains($0.url) }
    }
    func isFav(_ s: Site) -> Bool { favs.contains(s.url) }
    func toggleFav(_ s: Site) { if let i = favs.firstIndex(of: s.url) { favs.remove(at: i) } else { favs.append(s.url) } }

    init() {
        if let d = UserDefaults.standard.data(forKey: "sites"), let s = try? JSONDecoder().decode([Site].self, from: d) { sites = s }
        pullShared()
    }

    private func save() {
        if let d = try? JSONEncoder().encode(sites) { UserDefaults.standard.set(d, forKey: "sites") }
    }

    static func normalize(_ s: String) -> String? {
        var t = s.trimmingCharacters(in: .whitespacesAndNewlines)
        if t.isEmpty { return nil }
        if !t.lowercased().hasPrefix("http") { t = "https://" + t }
        guard let u = URL(string: t), let h = u.host, h.contains(".") else { return nil }
        return t
    }

    func add(name: String, url: String) {
        guard let u = SiteStore.normalize(url) else { return }
        let n = name.trimmingCharacters(in: .whitespaces)
        sites.append(Site(name: n.isEmpty ? (URL(string: u)?.host ?? u) : n, url: u))
    }

    /// Trae las páginas que ya tienes en la tele/celular (mismo servidor que usa Android).
    func pullShared() {
        guard let url = URL(string: Blocker.api + "?t=\(Int(Date().timeIntervalSince1970))") else { return }
        URLSession.shared.dataTask(with: url) { data, resp, _ in
            guard (resp as? HTTPURLResponse)?.statusCode == 200, let data = data,
                  let j = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let arr = j["sites"] as? [[String: Any]] else { return }
            DispatchQueue.main.async {
                for o in arr {
                    guard let n = o["name"] as? String, let u = o["url"] as? String, let nu = SiteStore.normalize(u) else { continue }
                    if !self.sites.contains(where: { $0.url == nu }) { self.sites.append(Site(name: n, url: nu)) }
                }
            }
        }.resume()
    }
}
