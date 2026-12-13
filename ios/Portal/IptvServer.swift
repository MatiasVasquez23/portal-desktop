import Foundation
import Network

/// Servidor local (solo 127.0.0.1) que le da a IPTVnator lo que necesita en el iPhone:
/// sirve la app web incluida, hace las peticiones a los proveedores (POST /__fetch) y
/// pasa video/imágenes (GET /__proxy?u=…) para que no dependan de CORS.
final class IptvServer {
    static let shared = IptvServer()
    static let port: UInt16 = 43332

    private var listener: NWListener?
    private let queue = DispatchQueue(label: "portal.iptv.server", attributes: .concurrent)
    private let session: URLSession
    private let root: URL
    private let shim: Data
    private let m3u: Data
    private var started = false
    private let lock = NSLock()

    private init() {
        let cfg = URLSessionConfiguration.ephemeral
        cfg.httpShouldSetCookies = false
        cfg.httpCookieAcceptPolicy = .never
        cfg.timeoutIntervalForRequest = 60
        cfg.timeoutIntervalForResource = 6 * 3600
        session = URLSession(configuration: cfg)
        let b = Bundle.main.resourceURL!.appendingPathComponent("IptvBundle", isDirectory: true)
        root = b.appendingPathComponent("www", isDirectory: true)
        shim = (try? Data(contentsOf: b.appendingPathComponent("shim.js"))) ?? Data()
        m3u = (try? Data(contentsOf: b.appendingPathComponent("m3u.js"))) ?? Data()
    }

    var url: URL { URL(string: "http://127.0.0.1:\(IptvServer.port)/")! }

    /// Devuelve true si el servidor está escuchando.
    @discardableResult
    func start() -> Bool {
        lock.lock(); defer { lock.unlock() }
        if started { return true }
        let params = NWParameters.tcp
        params.requiredInterfaceType = .loopback
        guard let port = NWEndpoint.Port(rawValue: IptvServer.port), let l = try? NWListener(using: params, on: port) else { return false }
        l.newConnectionHandler = { [weak self] c in self?.accept(c) }
        l.start(queue: queue)
        listener = l
        started = true
        return true
    }

    // MARK: conexiones

    private func accept(_ c: NWConnection) {
        c.start(queue: queue)
        readRequest(c, buffer: Data())
    }

    private func readRequest(_ c: NWConnection, buffer: Data) {
        c.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, done, err in
            guard let self = self else { c.cancel(); return }
            var buf = buffer
            if let d = data { buf.append(d) }
            if buf.count > 64 * 1024 + 16 * 1024 { self.simple(c, 413, "too large"); return }
            if let r = buf.range(of: Data("\r\n\r\n".utf8)) {
                let head = String(decoding: buf[buf.startIndex..<r.lowerBound], as: UTF8.self)
                let body = Data(buf[r.upperBound...])
                let len = self.contentLength(head)
                if len > 64 * 1024 { self.simple(c, 413, "too large"); return }
                if body.count >= len { self.handle(c, head: head, body: Data(body.prefix(len))) }
                else { self.readRequest(c, buffer: buf) }
            } else if err != nil || done { c.cancel() }
            else { self.readRequest(c, buffer: buf) }
        }
    }

    private func contentLength(_ head: String) -> Int {
        for line in head.components(separatedBy: "\r\n") where line.lowercased().hasPrefix("content-length:") {
            return Int(line.dropFirst(15).trimmingCharacters(in: .whitespaces)) ?? 0
        }
        return 0
    }

    private func headers(_ head: String) -> (method: String, target: String, h: [String: String]) {
        let lines = head.components(separatedBy: "\r\n")
        let first = (lines.first ?? "").split(separator: " ")
        var h: [String: String] = [:]
        for l in lines.dropFirst() { if let i = l.firstIndex(of: ":") { h[l[..<i].lowercased()] = l[l.index(after: i)...].trimmingCharacters(in: .whitespaces) } }
        return (first.count > 0 ? String(first[0]) : "", first.count > 1 ? String(first[1]) : "/", h)
    }

    // MARK: rutas

    private func handle(_ c: NWConnection, head: String, body: Data) {
        let r = headers(head)
        let allowedHost = "127.0.0.1:\(IptvServer.port)"
        guard r.h["host"] == allowedHost else { simple(c, 403, "forbidden"); return }
        if let o = r.h["origin"], o != "http://" + allowedHost { simple(c, 403, "forbidden"); return }
        let comps = URLComponents(string: "http://x" + r.target)
        let path = comps?.path ?? "/"

        if path == "/__fetch" && r.method == "POST" { fetch(c, body: body); return }
        if path == "/__proxy" && (r.method == "GET" || r.method == "HEAD") {
            let u = comps?.queryItems?.first(where: { $0.name == "u" })?.value
            proxy(c, target: u, range: r.h["range"], head: r.method == "HEAD"); return
        }
        guard r.method == "GET" || r.method == "HEAD" else { simple(c, 405, "method not allowed"); return }
        if path == "/__shim.js" { send(c, 200, "application/javascript; charset=utf-8", shim); return }
        if path == "/__m3u.js" { send(c, 200, "application/javascript; charset=utf-8", m3u); return }
        if path == "/assets/app-config.js" {
            send(c, 200, "application/javascript; charset=utf-8", Data("window.__IPTVNATOR_CONFIG__ = {\"BACKEND_URL\":\"/api\"};".utf8)); return
        }
        if ["/ngsw-worker.js", "/ngsw.json", "/safety-worker.js", "/worker-basic.min.js"].contains(path) { simple(c, 404, "not found"); return }
        serveStatic(c, path: path)
    }

    private func serveStatic(_ c: NWConnection, path: String) {
        var rel = path.removingPercentEncoding ?? path
        if rel.contains("..") { simple(c, 403, "forbidden"); return }
        if rel == "/" || rel.isEmpty { rel = "/index.html" }
        var file = root.appendingPathComponent(String(rel.dropFirst()))
        var isDir: ObjCBool = false
        if !FileManager.default.fileExists(atPath: file.path, isDirectory: &isDir) || isDir.boolValue {
            file = root.appendingPathComponent("index.html")   // rutas de la app (Angular)
        }
        guard var data = try? Data(contentsOf: file) else { simple(c, 404, "not found"); return }
        if file.lastPathComponent == "index.html", var html = String(data: data, encoding: .utf8) {
            let inj = "<script src=\"/__m3u.js\"></script><script src=\"/__shim.js\"></script>"
            if let r = html.range(of: "<head>") { html.replaceSubrange(r, with: "<head>" + inj) } else { html = inj + html }
            data = Data(html.utf8)
        }
        send(c, 200, mime(file.pathExtension), data)
    }

    private func mime(_ e: String) -> String {
        switch e.lowercased() {
        case "html": return "text/html; charset=utf-8"
        case "js", "mjs": return "application/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "json", "map": return "application/json"
        case "svg": return "image/svg+xml"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "ico": return "image/x-icon"
        case "woff2": return "font/woff2"
        case "woff": return "font/woff"
        case "ttf": return "font/ttf"
        case "webmanifest": return "application/manifest+json"
        case "txt": return "text/plain; charset=utf-8"
        default: return "application/octet-stream"
        }
    }

    // MARK: /__fetch  (el "backend": pide al proveedor y devuelve todo como JSON)

    private func fetch(_ c: NWConnection, body: Data) {
        guard let j = try? JSONSerialization.jsonObject(with: body) as? [String: Any],
              let us = j["url"] as? String, let u = URL(string: us), ["http", "https"].contains(u.scheme?.lowercased() ?? "") else {
            json(c, ["error": ["code": "EINVAL", "message": "bad url"]]); return
        }
        var req = URLRequest(url: u)
        req.httpMethod = "GET"
        req.httpShouldHandleCookies = false
        req.timeoutInterval = TimeInterval((j["timeout"] as? Double ?? 30000) / 1000)
        if let hs = j["headers"] as? [String: String] { for (k, v) in hs { req.setValue(v, forHTTPHeaderField: k) } }
        if req.value(forHTTPHeaderField: "User-Agent") == nil { req.setValue("VLC/3.0.18 LibVLC/3.0.18", forHTTPHeaderField: "User-Agent") }
        let task = session.dataTask(with: req) { data, resp, err in
            if let e = err as NSError? { self.json(c, ["error": ["code": IptvServer.code(e), "message": e.localizedDescription]]); return }
            guard let h = resp as? HTTPURLResponse else { self.json(c, ["error": ["code": "EPROTO", "message": "no response"]]); return }
            var hd: [String: String] = [:]
            for (k, v) in h.allHeaderFields { hd[String(describing: k).lowercased()] = String(describing: v) }
            var d = data ?? Data()
            if d.count > 200 * 1024 * 1024 { d = Data() }
            let text = String(data: d, encoding: .utf8) ?? String(decoding: d, as: UTF8.self)
            self.json(c, ["status": h.statusCode, "statusText": HTTPURLResponse.localizedString(forStatusCode: h.statusCode).capitalized, "headers": hd, "body": text])
        }
        task.resume()
        watchClose(c) { task.cancel() }
    }

    /// Nombres de error al estilo Node, que es lo que IPTVnator muestra al usuario.
    static func code(_ e: NSError) -> String {
        switch e.code {
        case NSURLErrorTimedOut: return "ETIMEDOUT"
        case NSURLErrorCannotFindHost, NSURLErrorDNSLookupFailed: return "ENOTFOUND"
        case NSURLErrorCannotConnectToHost: return "ECONNREFUSED"
        case NSURLErrorNetworkConnectionLost: return "ECONNRESET"
        case NSURLErrorNotConnectedToInternet: return "ENETUNREACH"
        case NSURLErrorServerCertificateUntrusted, NSURLErrorServerCertificateHasBadDate, NSURLErrorServerCertificateHasUnknownRoot,
             NSURLErrorServerCertificateNotYetValid, NSURLErrorSecureConnectionFailed, NSURLErrorClientCertificateRejected:
            return "ERR_TLS_CERT_ALTNAME_INVALID"
        case NSURLErrorCancelled: return "ECANCELED"
        default: return "ECONNRESET"
        }
    }

    // MARK: /__proxy  (video, listas HLS, imágenes: sin CORS y con Range)

    private final class Pipe: NSObject, URLSessionDataDelegate {
        let c: NWConnection
        let head: Bool
        var started = false
        init(_ c: NWConnection, head: Bool) { self.c = c; self.head = head }

        func urlSession(_ s: URLSession, dataTask: URLSessionDataTask, didReceive r: URLResponse, completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
            guard let h = r as? HTTPURLResponse else { completionHandler(.cancel); c.cancel(); return }
            var out = "HTTP/1.1 \(h.statusCode) \(HTTPURLResponse.localizedString(forStatusCode: h.statusCode).capitalized)\r\n"
            for k in ["Content-Type", "Content-Length", "Content-Range", "Accept-Ranges"] { if let v = h.value(forHTTPHeaderField: k) { out += "\(k): \(v)\r\n" } }
            out += "Cache-Control: no-store\r\nConnection: close\r\n\r\n"
            started = true
            c.send(content: Data(out.utf8), completion: .contentProcessed { _ in })
            if head { c.send(content: nil, contentContext: .finalMessage, isComplete: true, completion: .contentProcessed { _ in self.c.cancel() }); completionHandler(.cancel); return }
            completionHandler(.allow)
        }
        func urlSession(_ s: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
            c.send(content: data, completion: .contentProcessed { [weak dataTask, weak c] e in if e != nil { dataTask?.cancel(); c?.cancel() } })
        }
        func urlSession(_ s: URLSession, task: URLSessionTask, didCompleteWithError e: Error?) {
            if !started { let b = Data("HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".utf8); c.send(content: b, completion: .contentProcessed { _ in self.c.cancel() }); return }
            c.send(content: nil, contentContext: .finalMessage, isComplete: true, completion: .contentProcessed { _ in self.c.cancel() })
        }
    }

    private func proxy(_ c: NWConnection, target: String?, range: String?, head: Bool) {
        guard let t = target, let u = URL(string: t), ["http", "https"].contains(u.scheme?.lowercased() ?? "") else { simple(c, 400, "bad url"); return }
        var req = URLRequest(url: u)
        req.httpShouldHandleCookies = false
        req.timeoutInterval = 60
        if let r = range { req.setValue(r, forHTTPHeaderField: "Range") }
        req.setValue("VLC/3.0.18 LibVLC/3.0.18", forHTTPHeaderField: "User-Agent")
        let pipe = Pipe(c, head: head)
        // Sesión propia por transferencia: el delegado recibe los datos a medida que llegan (streaming).
        let cfg = URLSessionConfiguration.ephemeral
        cfg.httpShouldSetCookies = false
        cfg.timeoutIntervalForResource = 6 * 3600
        let s = URLSession(configuration: cfg, delegate: pipe, delegateQueue: nil)
        let task = s.dataTask(with: req)
        task.resume()
        watchClose(c) { task.cancel(); s.finishTasksAndInvalidate() }
    }

    /// Cuando el navegador cierra la conexión (cambió de canal), se cancela la descarga.
    private func watchClose(_ c: NWConnection, _ onClose: @escaping () -> Void) {
        c.stateUpdateHandler = { st in
            switch st { case .failed, .cancelled: onClose(); default: break }
        }
    }

    // MARK: respuestas

    private func send(_ c: NWConnection, _ status: Int, _ type: String, _ body: Data) {
        let reason = HTTPURLResponse.localizedString(forStatusCode: status).capitalized
        let head = "HTTP/1.1 \(status) \(reason)\r\nContent-Type: \(type)\r\nContent-Length: \(body.count)\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n"
        var out = Data(head.utf8); out.append(body)
        c.send(content: out, contentContext: .finalMessage, isComplete: true, completion: .contentProcessed { _ in c.cancel() })
    }
    private func simple(_ c: NWConnection, _ status: Int, _ text: String) { send(c, status, "text/plain; charset=utf-8", Data(text.utf8)) }
    private func json(_ c: NWConnection, _ obj: [String: Any]) {
        let d = (try? JSONSerialization.data(withJSONObject: obj)) ?? Data("{}".utf8)
        send(c, 200, "application/json; charset=utf-8", d)
    }
}
