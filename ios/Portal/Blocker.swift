import Foundation
import WebKit

/// Mismo bloqueo que Portal en Android: lista de ~1,16 millones de dominios, dominios aprendidos
/// y dominios compartidos con los demás aparatos.
final class Blocker {
    static let shared = Blocker()
    static let api = "https://arnkorlffgghzwfqegts.supabase.co/functions/v1/portal"

    private var hosts: [UInt64] = []
    private var learned = Set<String>()
    private var shared = Set<String>()
    private var labels = Set<String>()   // nombres largos de dominios aprendidos: sus gemelos (.com/.net/.top…) también caen

    private static func label(_ h: String) -> String { site(h).split(separator: ".").first.map(String.init) ?? "" }

    private func rebuildLabels() {
        var l = Set<String>()
        for d in learned.union(shared) { let x = Blocker.label(d); if x.count >= 8 && x.contains(where: { $0.isLetter }) { l.insert(x) } }
        labels = l
    }

    private func labelHit(_ h: String) -> Bool { !labels.isEmpty && labels.contains(Blocker.label(h)) && Blocker.canLearn(h) }
    private let lock = NSLock()
    private(set) var ruleLists: [WKContentRuleList] = []

    private static let noLearn = try! NSRegularExpression(pattern:
        "(^|\\.)(google\\.com|gstatic\\.com|googleapis\\.com|googlevideo\\.com|youtube\\.com|ytimg\\.com|cloudflare\\.com|cloudflare\\.net|cloudfront\\.net|akamaized\\.net|jwplayer\\.com|jwpcdn\\.com|jsdelivr\\.net|cdnjs\\.com|unpkg\\.com|github\\.com|githubusercontent\\.com|twitch\\.tv|ttvnw\\.net|jtvnw\\.net|kick\\.com|vimeo\\.com|vimeocdn\\.com|facebook\\.com|fbcdn\\.net|instagram\\.com|twitter\\.com|x\\.com|twimg\\.com|whatsapp\\.com|wa\\.me|t\\.me|telegram\\.org|apple\\.com|microsoft\\.com|amazon\\.com|amazonaws\\.com|media-amazon\\.com|imdb\\.com|themoviedb\\.org|tmdb\\.org|netflix\\.com|hcaptcha\\.com|recaptcha\\.net|bootstrapcdn\\.com|fontawesome\\.com|supabase\\.co|discord\\.com|discordapp\\.com|paypal\\.com|stripe\\.com|spotify\\.com|reddit\\.com|wikipedia\\.org|dailymotion\\.com|fastly\\.net|akamaihd\\.net|b-cdn\\.net|bunnycdn\\.com)$")

    /// Inicios de sesión: siguen pudiendo abrir su ventana.
    static let login = ["accounts.google.com", "appleid.apple.com", "login.microsoftonline.com", "login.live.com",
                        "www.facebook.com", "github.com", "discord.com", "id.twitch.tv"]

    var learnedCount: Int { lock.lock(); defer { lock.unlock() }; return learned.count + shared.count }

    func start() {
        DispatchQueue.global(qos: .userInitiated).async {
            if let url = Bundle.main.url(forResource: "adhosts", withExtension: "bin"),
               let data = try? Data(contentsOf: url, options: .alwaysMapped) {
                let n = data.count / 8
                var arr = [UInt64](repeating: 0, count: n)
                arr.withUnsafeMutableBytes { _ = data.copyBytes(to: $0, count: n * 8) }
                self.lock.lock(); self.hosts = arr; self.lock.unlock()
            }
            self.loadLearned()
            self.compileRules()
            self.sync()
        }
    }

    // MARK: Consulta

    static func fp(_ s: String) -> UInt64 {
        var h: UInt64 = 0xcbf29ce484222325
        for b in s.utf8 { h ^= UInt64(b); h = h &* 0x100000001b3 }
        return h
    }

    static func site(_ h: String) -> String {
        let p = h.split(separator: ".").map(String.init); let n = p.count
        if n <= 2 { return h }
        let k = (p[n - 1].count == 2 && ["com", "co", "net", "org", "gob", "edu", "gov"].contains(p[n - 2])) ? 3 : 2
        return p.suffix(k).joined(separator: ".")
    }

    static func canLearn(_ h: String) -> Bool {
        let s = site(h)
        return noLearn.firstMatch(in: s, range: NSRange(s.startIndex..., in: s)) == nil
    }

    private func inList(_ host: String) -> Bool {
        var h = Substring(host)
        while h.contains(".") {
            let f = Blocker.fp(String(h))
            var lo = 0, hi = hosts.count - 1
            while lo <= hi { let m = (lo + hi) >> 1; if hosts[m] == f { return true }; if hosts[m] < f { lo = m + 1 } else { hi = m - 1 } }
            guard let i = h.firstIndex(of: ".") else { break }
            h = h[h.index(after: i)...]
        }
        return false
    }

    private func inSet(_ set: Set<String>, _ host: String) -> Bool {
        var h = Substring(host)
        while h.contains(".") {
            if set.contains(String(h)) { return true }
            guard let i = h.firstIndex(of: ".") else { break }
            h = h[h.index(after: i)...]
        }
        return false
    }

    /// ¿Esta dirección es publicidad? Los dominios del propio sitio y los inicios de sesión nunca.
    func isAd(host: String, pageHost: String?) -> Bool {
        let h = host.lowercased()
        if h.isEmpty || !h.contains(".") { return false }
        if let p = pageHost, Blocker.site(p) == Blocker.site(h) { return false }
        if Blocker.login.contains(h) { return false }
        lock.lock(); defer { lock.unlock() }
        return inList(h) || inSet(learned, h) || inSet(shared, h) || labelHit(h)
    }

    // MARK: Aprendizaje

    private func loadLearned() {
        let d = UserDefaults.standard
        lock.lock()
        learned = Set(d.stringArray(forKey: "learned") ?? [])
        shared = d.bool(forKey: "learnShareOff") ? [] : Set(d.stringArray(forKey: "learnedShared") ?? [])
        rebuildLabels()
        lock.unlock()
    }

    /// Un dominio que se coló (pop-up o capa) pasa a estar bloqueado en este y en todos los aparatos.
    func learn(host: String, pageHost: String?) {
        let h = host.lowercased()
        guard h.contains("."), h.count <= 100, !h.allSatisfy({ $0.isNumber || $0 == "." }), Blocker.canLearn(h) else { return }
        if let p = pageHost, Blocker.site(p) == Blocker.site(h) { return }
        let s = Blocker.site(h)
        lock.lock()
        if inList(s) || inSet(learned, s) || inSet(shared, s) || labelHit(s) || Blocker.login.contains(h) || learned.count >= 20000 { lock.unlock(); return }
        learned.insert(s)
        rebuildLabels()
        UserDefaults.standard.set(Array(learned), forKey: "learned")
        lock.unlock()
        post([s])
    }

    func forgetLearned() {
        lock.lock(); learned = []; UserDefaults.standard.removeObject(forKey: "learned"); rebuildLabels(); lock.unlock()
    }

    var sharing: Bool {
        get { !UserDefaults.standard.bool(forKey: "learnShareOff") }
        set { UserDefaults.standard.set(!newValue, forKey: "learnShareOff"); loadLearned(); if newValue { sync() } }
    }

    // MARK: Sincronización con los demás aparatos

    static var deviceId: String {
        if let s = UserDefaults.standard.string(forKey: "dev") { return s }
        let s = UUID().uuidString; UserDefaults.standard.set(s, forKey: "dev"); return s
    }

    private func post(_ list: [String]) {
        guard sharing, let url = URL(string: Blocker.api + "?learned=1") else { return }
        var r = URLRequest(url: url); r.httpMethod = "POST"; r.timeoutInterval = 15
        r.setValue("application/json", forHTTPHeaderField: "Content-Type")
        r.httpBody = try? JSONSerialization.data(withJSONObject: ["id": Blocker.deviceId, "domains": Array(list.prefix(20))])
        URLSession.shared.dataTask(with: r) { _, resp, err in
            let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
            if err != nil || ![200, 400, 429].contains(code) {
                var out = UserDefaults.standard.stringArray(forKey: "learnedOut") ?? []
                for d in list where !out.contains(d) { out.append(d) }
                UserDefaults.standard.set(Array(out.suffix(200)), forKey: "learnedOut")
            }
        }.resume()
    }

    /// Manda lo pendiente y baja lo que aprendieron los demás. Como mucho cada 3 horas.
    func sync(force: Bool = false) {
        guard sharing else { return }
        let d = UserDefaults.standard
        let last = d.double(forKey: "learnedAt")
        if !force && Date().timeIntervalSince1970 - last < 3 * 3600 { return }
        d.set(Date().timeIntervalSince1970, forKey: "learnedAt")
        let out = d.stringArray(forKey: "learnedOut") ?? []
        if !out.isEmpty { d.removeObject(forKey: "learnedOut"); post(out) }
        guard let url = URL(string: Blocker.api + "?learned=1&t=\(Int(Date().timeIntervalSince1970))") else { return }
        URLSession.shared.dataTask(with: url) { data, resp, _ in
            guard (resp as? HTTPURLResponse)?.statusCode == 200, let data = data,
                  let j = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let arr = j["domains"] as? [String] else { return }
            let ok = arr.filter { $0.contains(".") && $0.count <= 100 && Blocker.canLearn($0) }.prefix(20000)
            d.set(Array(ok), forKey: "learnedShared")
            self.loadLearned()
        }.resume()
    }

    // MARK: Reglas de bloqueo de WebKit (cargas de scripts, imágenes e iframes de los 240.000 dominios más dañinos)

    private func compileRules() {
        let store = WKContentRuleListStore.default()
        var done: [WKContentRuleList] = []
        let g = DispatchGroup()
        for i in 1...2 {
            guard let url = Bundle.main.url(forResource: "rules\(i)", withExtension: "json"),
                  let json = try? String(contentsOf: url, encoding: .utf8) else { continue }
            g.enter()
            DispatchQueue.main.async {
                store?.lookUpContentRuleList(forIdentifier: "portal\(i)") { cached, _ in
                    if let c = cached { self.lock.lock(); done.append(c); self.lock.unlock(); g.leave(); return }
                    store?.compileContentRuleList(forIdentifier: "portal\(i)", encodedContentRuleList: json) { list, _ in
                        if let l = list { self.lock.lock(); done.append(l); self.lock.unlock() }
                        g.leave()
                    }
                }
            }
        }
        g.wait()
        lock.lock(); ruleLists = done; lock.unlock()
        NotificationCenter.default.post(name: .portalRulesReady, object: nil)
    }
}

extension Notification.Name { static let portalRulesReady = Notification.Name("portalRulesReady") }
