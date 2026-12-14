import SwiftUI
import UIKit

/// Colores y medidas de Portal Cine (los mismos ajustes que en la tele y el computador).
enum Cine {
    static let accents: [Color] = [
        Color(red: 0.36, green: 0.55, blue: 1.0),   // azul
        Color(red: 0.58, green: 0.45, blue: 1.0),   // violeta
        Color(red: 0.20, green: 0.80, blue: 0.58),  // verde
        Color(red: 1.0, green: 0.36, blue: 0.42),   // rojo
        Color(red: 1.0, green: 0.62, blue: 0.26),   // naranjo
        Color(red: 1.0, green: 0.24, blue: 0.70),   // rosado
        Color(red: 0.16, green: 0.78, blue: 0.86),  // celeste
        Color(red: 1.0, green: 0.80, blue: 0.20),   // amarillo
    ]
    static let accentNames = ["Azul", "Violeta", "Verde", "Rojo", "Naranjo", "Rosado", "Celeste", "Amarillo"]
    static let shapes = ["Póster", "Horizontal", "Cuadrada", "Grande"]

    static func accent(_ i: Int) -> Color { accents[max(0, min(accents.count - 1, i))] }
    static func paper(_ lite: Bool) -> Color { lite ? Color(red: 0.95, green: 0.96, blue: 0.97) : Color(red: 0.03, green: 0.035, blue: 0.05) }
    static func surface(_ lite: Bool) -> Color { lite ? Color.black.opacity(0.06) : Color.white.opacity(0.08) }

    /// Tamaño de la tarjeta según su forma, el tamaño elegido y si es iPad.
    static func size(_ shape: Int, scale: CGFloat, pad: Bool) -> CGSize {
        let base: CGSize
        switch shape {
        case 0: base = CGSize(width: 108, height: 160)
        case 2: base = CGSize(width: 124, height: 124)
        case 3: base = CGSize(width: 272, height: 153)
        default: base = CGSize(width: 190, height: 107)
        }
        let f = scale * (pad ? 1.3 : 1)
        return CGSize(width: base.width * f, height: base.height * f)
    }

    /// Color fijo para cada página (por su nombre), como en los otros aparatos.
    static func vivid(_ name: String) -> Color {
        var h: UInt32 = 0
        for u in name.unicodeScalars { h = h &* 31 &+ u.value }
        return accents[Int(h % UInt32(accents.count))]
    }

    /// Carpeta de las fotos elegidas en este iPhone.
    static var photoDir: URL {
        let d = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("cine", isDirectory: true)
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        return d
    }

    /// Guarda una foto achicada (máximo 1280 px, JPEG) y devuelve el valor para "img".
    static func keepPhoto(_ data: Data) -> String? {
        guard let img = UIImage(data: data) else { return nil }
        let m: CGFloat = 1280
        let s = min(1, m / max(img.size.width, img.size.height))
        let size = CGSize(width: max(1, img.size.width * s), height: max(1, img.size.height * s))
        let small = UIGraphicsImageRenderer(size: size).image { _ in img.draw(in: CGRect(origin: .zero, size: size)) }
        guard let jpg = small.jpegData(compressionQuality: 0.82) else { return nil }
        let name = UUID().uuidString.lowercased() + ".jpg"
        do { try jpg.write(to: photoDir.appendingPathComponent(name)) } catch { return nil }
        return "file:" + name
    }
}

/// Carga liviana de imágenes: caché en memoria, achicadas al tamaño de pantalla.
final class CineImages {
    static let shared = CineImages()
    private let cache = NSCache<NSString, UIImage>()
    init() { cache.countLimit = 60 }

    func cached(_ img: String) -> UIImage? { cache.object(forKey: img as NSString) }

    func load(_ img: String, done: @escaping (UIImage?) -> Void) {
        if let c = cached(img) { done(c); return }
        if img.hasPrefix("file:") {
            let url = Cine.photoDir.appendingPathComponent(String(img.dropFirst(5)))
            DispatchQueue.global(qos: .userInitiated).async {
                let i = (try? Data(contentsOf: url)).flatMap(UIImage.init(data:))
                if let i = i { self.cache.setObject(i, forKey: img as NSString) }
                DispatchQueue.main.async { done(i) }
            }
            return
        }
        guard img.hasPrefix("https://") || img.hasPrefix("http://"), let url = URL(string: img) else { done(nil); return }
        URLSession.shared.dataTask(with: url) { data, _, _ in
            var out: UIImage?
            if let data = data, let i = UIImage(data: data) {
                let m: CGFloat = 1280
                let s = min(1, m / max(i.size.width, i.size.height))
                out = s < 1 ? i.preparingThumbnail(of: CGSize(width: i.size.width * s, height: i.size.height * s)) ?? i : i
                if let o = out { self.cache.setObject(o, forKey: img as NSString) }
            }
            DispatchQueue.main.async { done(out) }
        }.resume()
    }
}

/// Portada automática: degradado del color de la página con su inicial.
struct CineCover: View {
    let name: String
    var big = false
    var body: some View {
        let c = Cine.vivid(name)
        ZStack {
            LinearGradient(colors: [c.opacity(0.95), c.opacity(0.35), Color.black.opacity(0.85)], startPoint: .topLeading, endPoint: .bottomTrailing)
            Circle().fill(Color.white.opacity(0.10)).frame(width: big ? 380 : 90).offset(x: big ? 120 : 30, y: big ? -60 : -20)
            Text(String(name.prefix(1)).uppercased())
                .font(.system(size: big ? 150 : 44, weight: .black, design: .rounded))
                .foregroundColor(.white.opacity(big ? 0.10 : 0.22))
                .offset(x: big ? 140 : 0)
        }
    }
}

/// La imagen de una tarjeta: la elegida o, si no hay, la portada automática.
struct CineImage: View {
    let img: String
    let name: String
    var big = false
    @State private var ui: UIImage?
    @State private var loadedFor = ""

    init(img: String, name: String, big: Bool = false) {
        self.img = img
        self.name = name
        self.big = big
    }

    var body: some View {
        ZStack {
            CineCover(name: name, big: big)
            if let ui = ui {
                Image(uiImage: ui).resizable().scaledToFill().transition(.opacity)
            }
        }
        .clipped()
        .onAppear(perform: load)
        .onChange(of: img) { _ in load() }
    }

    private func load() {
        guard !img.isEmpty else { ui = nil; loadedFor = ""; return }
        if loadedFor == img, ui != nil { return }
        if let c = CineImages.shared.cached(img) { ui = c; loadedFor = img; return }
        let want = img
        CineImages.shared.load(want) { i in
            guard want == img else { return }
            withAnimation(.easeOut(duration: 0.25)) { ui = i }
            loadedFor = want
        }
    }
}
