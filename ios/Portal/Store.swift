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
/// Si tiene `items`, esas son sus páginas y en ese orden (una página puede estar en varias secciones).
/// Si no (datos antiguos), son las páginas cuyo "sec" es su nombre.
struct CineSec: Codable, Equatable, Identifiable {
    var name: String
    var shape: Int
    var items: [String]? = nil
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
        fixItems()
        sections[i].name = n
        syncSec()
    }

    /// Borra la sección; sus páginas siguen en la lista y en sus otras secciones.
    func deleteSection(_ name: String) {
        fixItems()
        sections.removeAll { $0.name == name }
        syncSec()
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
                guard let n = o["name"] as? String, !n.isEmpty else { continue }
                // Las páginas de cada sección (y su orden) vienen de la lista compartida cuando el servidor las tiene.
                let items = (o["items"] as? [Any])?.compactMap { $0 as? String }
                if let i = out.firstIndex(where: { $0.name == n }) {
                    if let items = items { out[i].items = items }
                } else {
                    out.append(CineSec(name: n, shape: (o["shape"] as? Int).map { (0...3).contains($0) ? $0 : 1 } ?? 1, items: items))
                }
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

    // MARK: secciones (una página puede estar en varias, cada una con su propio orden)

    /// Llaves de las páginas de una sección, en su orden.
    func memberKeys(_ name: String) -> [String] {
        guard let sec = sections.first(where: { $0.name == name }) else { return [] }
        let all = ordered
        if let items = sec.items {
            let have = Set(all.map { k($0) })
            return items.filter { have.contains($0) }
        }
        return all.filter { extra($0).sec == name }.map { k($0) }
    }
    func members(_ name: String) -> [Site] {
        let all = ordered
        return memberKeys(name).compactMap { key in all.first { k($0) == key } }
    }
    /// Nombres de las secciones donde está una página.
    func secs(of s: Site) -> [String] {
        let key = k(s)
        return sections.filter { memberKeys($0.name).contains(key) }.map(\.name)
    }
    func isIn(_ s: Site, _ name: String) -> Bool { memberKeys(name).contains(k(s)) }

    /// Pasa las secciones antiguas (sin lista) a lista propia antes de cambiar algo.
    private func fixItems() {
        var out = sections
        for i in out.indices where out[i].items == nil { out[i].items = memberKeys(out[i].name) }
        if out != sections { sections = out }
    }
    /// "sec" de cada página queda como su primera sección: lo leen los aparatos que todavía no se actualizan.
    private func syncSec() {
        var x = extras
        for s in sites + [SiteStore.iptv] {
            let key = k(s)
            let first = sections.first { ($0.items ?? []).contains(key) }?.name ?? ""
            var e = x[key] ?? CineExtra()
            if e.sec != first { e.sec = first; x[key] = e }
        }
        if x != extras { extras = x }
    }

    /// Deja en la sección justo estas páginas y en este orden. Las demás secciones no cambian.
    func setMembers(_ keys: [String], in name: String) {
        fixItems()
        var seen = Set<String>()
        let list = keys.filter { seen.insert($0).inserted }
        if let i = sections.firstIndex(where: { $0.name == name }) { sections[i].items = list }
        else { sections.append(CineSec(name: name, shape: 1, items: list)) }
        syncSec()
    }

    /// Pone o saca una página de una sección (al poner, queda al final).
    func toggle(_ s: Site, in name: String) {
        var l = memberKeys(name)
        let key = k(s)
        if let i = l.firstIndex(of: key) { l.remove(at: i) } else { l.append(key) }
        setMembers(l, in: name)
    }
    func add(_ s: Site, to name: String) {
        guard !isIn(s, name) else { return }
        setMembers(memberKeys(name) + [k(s)], in: name)
    }

    /// Mueve una página dentro de su sección (antes de la llave `to`, o al final si no hay).
    func moveInSec(_ name: String, key: String, before to: String?) {
        var l = memberKeys(name)
        guard let i = l.firstIndex(of: key), key != to else { return }
        l.remove(at: i)
        if let to = to, let j = l.firstIndex(of: to) { l.insert(key, at: j) } else { l.append(key) }
        setMembers(l, in: name)
    }
    func moveInSec(_ name: String, from: IndexSet, to: Int) {
        var l = memberKeys(name)
        l.move(fromOffsets: from, toOffset: to)
        setMembers(l, in: name)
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
