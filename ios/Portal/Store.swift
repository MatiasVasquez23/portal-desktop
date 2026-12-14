import Foundation

struct Site: Codable, Identifiable, Equatable {
    var id = UUID()
    var name: String
    var url: String
}

/// Lo que Portal Cine guarda de cada tarjeta (mismos campos que la tele, el celular y el computador).
struct CineExtra: Codable, Equatable {
    var img = ""
    var sec = ""
    var desc = ""
    var shape = -1
    var lbl = true
}

/// Una sección del inicio (fila con nombre y forma de tarjeta).
struct CineSec: Codable, Equatable, Identifiable {
    var name: String
    var shape: Int
    var id: String { name }
}

/// Lista de páginas del usuario; también se trae la lista compartida con la tele y el celular.
final class SiteStore: ObservableObject {
    @Published var sites: [Site] = [] { didSet { save() } }
    /// Favoritos que eligió el dueño (llegan con la lista compartida): llave de la dirección o "portal:iptv".
    @Published var favs: [String] = UserDefaults.standard.stringArray(forKey: "favs") ?? [] { didSet { UserDefaults.standard.set(favs, forKey: "favs") } }

    /// Imagen, sección, descripción y forma de cada tarjeta, por llave de dirección.
    @Published var extras: [String: CineExtra] = (SiteStore.loadJSON("cn_cxs") as [String: CineExtra]?) ?? [:] { didSet { SiteStore.saveJSON(extras, "cn_cxs") } }
    @Published var sections: [CineSec] = (SiteStore.loadJSON("cn_secs") as [CineSec]?) ?? [] { didSet { SiteStore.saveJSON(sections, "cn_secs") } }

    static let iptv = Site(name: "IPTV", url: "portal:iptv")

    static func loadJSON<T: Decodable>(_ k: String) -> T? {
        guard let d = UserDefaults.standard.data(forKey: k) else { return nil }
        return try? JSONDecoder().decode(T.self, from: d)
    }
    static func saveJSON<T: Encodable>(_ v: T, _ k: String) {
        if let d = try? JSONEncoder().encode(v) { UserDefaults.standard.set(d, forKey: k) }
    }

    func k(_ s: Site) -> String { s.url == SiteStore.iptv.url ? s.url : SiteStore.key(s.url) }
    func extra(_ s: Site) -> CineExtra { extras[k(s)] ?? CineExtra() }
    func setExtra(_ s: Site, _ change: (inout CineExtra) -> Void) {
        var e = extra(s)
        change(&e)
        extras[k(s)] = e
    }

    // Deshacer: una foto de cómo estaba todo antes de editar.
    private var snap: Data?
    func snapshot() {
        let all: [String: Data] = [
            "sites": (try? JSONEncoder().encode(sites)) ?? Data(),
            "x": (try? JSONEncoder().encode(extras)) ?? Data(),
            "s": (try? JSONEncoder().encode(sections)) ?? Data(),
        ]
        snap = try? JSONEncoder().encode(all)
    }
    var canUndo: Bool { snap != nil }
    func undo() {
        guard let d = snap, let all = try? JSONDecoder().decode([String: Data].self, from: d) else { return }
        if let v = all["sites"], let x = try? JSONDecoder().decode([Site].self, from: v) { sites = x }
        if let v = all["x"], let x = try? JSONDecoder().decode([String: CineExtra].self, from: v) { extras = x }
        if let v = all["s"], let x = try? JSONDecoder().decode([CineSec].self, from: v) { sections = x }
        snap = nil
    }

    func move(_ s: Site, by step: Int) {
        guard let i = sites.firstIndex(where: { $0.id == s.id }) else { return }
        let j = i + step
        guard j >= 0, j < sites.count else { return }
        sites.swapAt(i, j)
    }

    func renameSection(_ old: String, to new: String) {
        let n = new.trimmingCharacters(in: .whitespaces)
        guard !n.isEmpty, n != old, !sections.contains(where: { $0.name == n }),
              let i = sections.firstIndex(where: { $0.name == old }) else { return }
        sections[i].name = n
        for (key, var e) in extras where e.sec == old { e.sec = n; extras[key] = e }
    }

    func deleteSection(_ name: String) {
        sections.removeAll { $0.name == name }
        for (key, var e) in extras where e.sec == name { e.sec = ""; extras[key] = e }
    }

    /// Lo nuevo de Portal Cine que viene del servidor (si el servidor ya lo guarda). Solo completa, no borra lo de este iPhone.
    private func applyCine(_ j: [String: Any], _ arr: [[String: Any]]) {
        func ex(_ o: [String: Any], into e: inout CineExtra) -> Bool {
            var any = false
            if let v = o["img"] as? String, !v.isEmpty { e.img = v; any = true }
            if let v = o["sec"] as? String, !v.isEmpty { e.sec = v; any = true }
            if let v = o["desc"] as? String, !v.isEmpty { e.desc = v; any = true }
            if let v = o["shape"] as? Int, (0...3).contains(v) { e.shape = v; any = true }
            if let v = o["lbl"] as? Bool, v == false { e.lbl = false; any = true }
            return any
        }
        var x = extras
        for o in arr {
            guard let u = o["url"] as? String else { continue }
            let key = SiteStore.key(u)
            var e = x[key] ?? CineExtra()
            if ex(o, into: &e) { x[key] = e }
        }
        if let o = j["iptv"] as? [String: Any] {
            var e = x[SiteStore.iptv.url] ?? CineExtra()
            if ex(o, into: &e) { x[SiteStore.iptv.url] = e }
        }
        if x != extras { extras = x }
        if let secs = j["sections"] as? [[String: Any]], !secs.isEmpty {
            var out = sections
            for o in secs {
                guard let n = o["name"] as? String, !n.isEmpty, !out.contains(where: { $0.name == n }) else { continue }
                out.append(CineSec(name: n, shape: (o["shape"] as? Int).map { (0...3).contains($0) ? $0 : 1 } ?? 1))
            }
            if out != sections { sections = out }
        }
    }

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

    /// Agrega una página (si ya estaba, no la repite) y devuelve la que quedó en la lista.
    @discardableResult func add(name: String, url: String) -> Site? {
        guard let u = SiteStore.normalize(url) else { return nil }
        if let old = sites.first(where: { SiteStore.key($0.url) == SiteStore.key(u) }) { return old }
        let n = name.trimmingCharacters(in: .whitespaces)
        let s = Site(name: n.isEmpty ? (URL(string: u)?.host ?? u) : n, url: u)
        sites.append(s)
        return s
    }

    /// Deja en la sección justo las páginas marcadas: las demás que estaban ahí salen de ella.
    func setPages(_ keys: Set<String>, in sec: String) {
        snapshot()
        if !sections.contains(where: { $0.name == sec }) { sections.append(CineSec(name: sec, shape: 1)) }
        for s in sites + [SiteStore.iptv] {
            let on = keys.contains(k(s)), was = extra(s).sec == sec
            if on && !was { setExtra(s) { $0.sec = sec } }
            if !on && was { setExtra(s) { $0.sec = "" } }
        }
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
                self.applyCine(j, arr)
            }
        }.resume()
    }
}
