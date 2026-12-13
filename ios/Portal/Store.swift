import Foundation

struct Site: Codable, Identifiable, Equatable {
    var id = UUID()
    var name: String
    var url: String
}

/// Lista de páginas del usuario; también se trae la lista compartida con la tele y el celular.
final class SiteStore: ObservableObject {
    @Published var sites: [Site] = [] { didSet { save() } }
    /// Favoritos que eligió el dueño (llegan con la lista compartida): llave de la dirección o "portal:iptv".
    @Published var favs: [String] = UserDefaults.standard.stringArray(forKey: "favs") ?? [] { didSet { UserDefaults.standard.set(favs, forKey: "favs") } }

    static let iptv = Site(name: "IPTV", url: "portal:iptv")

    /// Dirección sin esquema, sin www y sin barra final (la misma llave que usan los otros aparatos).
    static func key(_ u: String) -> String {
        var k = u.trimmingCharacters(in: .whitespaces).lowercased()
        if let r = k.range(of: "://") { k = String(k[r.upperBound...]) }
        if k.hasPrefix("www.") { k = String(k.dropFirst(4)) }
        while k.hasSuffix("/") { k.removeLast() }
        return k
    }

    /// Los favoritos primero (en el orden del dueño) y después el resto; IPTV es una tarjeta más.
    var ordered: [Site] {
        let all = sites + [SiteStore.iptv]
        func k(_ s: Site) -> String { s.url == SiteStore.iptv.url ? s.url : SiteStore.key(s.url) }
        let f = favs.compactMap { fk in all.first { k($0) == fk } }
        let rest = all.filter { s in !favs.contains(k(s)) }
        // IPTV sin marcar queda al principio de "el resto", como antes.
        let iptvFirst = rest.filter { $0.url == SiteStore.iptv.url } + rest.filter { $0.url != SiteStore.iptv.url }
        return f + iptvFirst
    }
    func isFav(_ s: Site) -> Bool { favs.contains(s.url == SiteStore.iptv.url ? s.url : SiteStore.key(s.url)) }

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
            let remoteFavs = (j["favs"] as? [String]) ?? []
            DispatchQueue.main.async {
                if (j["favs"] as? [String]) != nil && self.favs != remoteFavs { self.favs = remoteFavs }
                for o in arr {
                    guard let n = o["name"] as? String, let u = o["url"] as? String, let nu = SiteStore.normalize(u) else { continue }
                    if !self.sites.contains(where: { $0.url == nu }) { self.sites.append(Site(name: n, url: nu)) }
                }
            }
        }.resume()
    }
}
