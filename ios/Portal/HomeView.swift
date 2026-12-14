import SwiftUI
import UniformTypeIdentifiers

/// Una tarjeta del inicio.
struct CineItem: Identifiable {
    let site: Site
    let key: String
    let ex: CineExtra
    var resume = false
    var id: String { (resume ? "r:" : "") + key }
    var isIptv: Bool { site.url == SiteStore.iptv.url }
    var host: String { isIptv ? "Canales de TV en vivo" : (URL(string: site.url)?.host ?? site.url).replacingOccurrences(of: "www.", with: "") }
}

private struct CineRow: Identifiable {
    let title: String
    var sub: String? = nil
    let shape: Int
    var items: [CineItem]
    var tools = false
    var grid = false
    /// Nombre de la sección cuando la fila es una sección (se puede ordenar arrastrando).
    var sec: String? = nil
    var id: String { title }
}

/// Inicio Portal Cine: imagen grande de la página elegida, filas por sección y edición en vivo.
struct HomeView: View {
    @StateObject private var store = SiteStore()
    @StateObject private var update = UpdateCheck()
    @Environment(\.horizontalSizeClass) private var hsc
    @State private var open: Site?
    @State private var adding = false
    @State private var iptv = false
    @State private var name = ""
    @State private var url = ""
    @State private var editing = false
    @State private var editKey = ""
    @State private var settings = false
    @State private var searching = false
    @State private var tab = ""
    @State private var heroKey = ""
    @State private var pickSec: SecRef?
    @State private var addTo = ""
    @State private var askSec: Site?
    @State private var dragKey: String?

    @AppStorage("cn_lite") private var lite = false
    @AppStorage("cn_acc") private var acc = 0
    @AppStorage("cn_hero") private var heroSize = 0
    @AppStorage("cn_cz") private var cz = 100
    @AppStorage("cn_rad") private var rad = 14
    @AppStorage("cn_favs") private var showFavs = true
    @AppStorage("cn_tools") private var showTools = true
    @AppStorage("cn_tabs") private var showTabs = true
    @AppStorage("cn_last") private var last = ""

    private var pad: Bool { hsc == .regular }
    private var accent: Color { Cine.accent(acc) }
    private var text: Color { lite ? Color(red: 0.07, green: 0.08, blue: 0.11) : .white }
    private var muted: Color { text.opacity(0.62) }
    private var scale: CGFloat { CGFloat(cz) / 100 }

    private var items: [CineItem] {
        store.ordered.map { CineItem(site: $0, key: store.k($0), ex: store.extra($0)) }
    }

    private var hero: CineItem? {
        let all = items
        if let h = all.first(where: { $0.key == heroKey }) { return h }
        if let h = all.first(where: { $0.key == last }) { return h }
        return all.first
    }

    private var rows: [CineRow] {
        let all = items
        if !tab.isEmpty, let s = store.sections.first(where: { $0.name == tab }) {
            return [CineRow(title: s.name, shape: s.shape, items: inSec(s.name, all), grid: true, sec: s.name)]
        }
        var out: [CineRow] = []
        if let l = all.first(where: { $0.key == last }) {
            var r = l
            r.resume = true
            out.append(CineRow(title: "Seguir viendo", shape: 1, items: [r]))
        }
        let favs = all.filter { store.isFav($0.site) }
        if showFavs && !favs.isEmpty {
            out.append(CineRow(title: "Favoritos", sub: "\(favs.count) apps", shape: 1, items: favs))
        }
        var placed = Set<String>()
        for s in store.sections {
            let its = inSec(s.name, all)
            its.forEach { placed.insert($0.key) }
            if !its.isEmpty { out.append(CineRow(title: s.name, shape: s.shape, items: its, sec: s.name)) }
        }
        let rest = all.filter { !placed.contains($0.key) && !(showFavs && store.isFav($0.site)) }
        if !rest.isEmpty { out.append(CineRow(title: store.sections.isEmpty ? "Todas las apps" : "Más apps", shape: 1, items: rest)) }
        if showTools { out.append(CineRow(title: "Herramientas", shape: 2, items: [], tools: true)) }
        return out
    }

    /// Las tarjetas de una sección, en el orden de esa sección.
    private func inSec(_ name: String, _ all: [CineItem]) -> [CineItem] {
        store.memberKeys(name).compactMap { key in all.first { $0.key == key } }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                heroView
                if showTabs && !store.sections.isEmpty { tabsView }
                ForEach(rows) { r in rowView(r) }
                if rows.allSatisfy({ $0.items.isEmpty && !$0.tools && !$0.grid }) {
                    Text("Todavía no hay apps en la lista.")
                        .font(.footnote).foregroundColor(muted).padding(.horizontal, 16).padding(.vertical, 12)
                }
                HStack {
                    Spacer()
                    Text("Made by Matías Vásquez Gatica").font(.caption).foregroundColor(muted)
                }
                .padding(.horizontal, 16).padding(.top, 18).padding(.bottom, 30)
            }
        }
        .background(Cine.paper(lite).ignoresSafeArea())
        .ignoresSafeArea(edges: .top)
        .overlay(alignment: .bottom) { UpdateBanner(check: update, lite: lite, accent: accent) }
        .onAppear { update.check() }
        .tint(accent)
        .preferredColorScheme(lite ? .light : .dark)
        .fullScreenCover(isPresented: $iptv) { IptvScreen() }
        .fullScreenCover(item: $open) { WebScreen(site: $0) }
        .sheet(isPresented: $editing) { CineEditView(store: store, start: editKey) }
        .sheet(isPresented: $settings) { SettingsView() }
        .sheet(isPresented: $searching) { SearchView(items: items, pick: { go($0) }, openAddress: { goAddress($0) }) }
        .sheet(item: $pickSec) { SectionPagesView(store: store, section: $0.id) }
        .alert(addTo.isEmpty ? "Agregar página" : "Página nueva en \(addTo)", isPresented: $adding) {
            TextField("Nombre", text: $name)
            TextField("Dirección (https://…)", text: $url).textInputAutocapitalization(.never).keyboardType(.URL)
            Button("Agregar") { added() }
            Button("Cancelar", role: .cancel) { name = ""; url = ""; addTo = "" }
        }
        .confirmationDialog(askSec.map { "¿En qué sección va \($0.name)?" } ?? "", isPresented: Binding(get: { askSec != nil }, set: { if !$0 { askSec = nil } }), titleVisibility: .visible) {
            ForEach(store.sections) { sec in
                Button(sec.name) { if let s = askSec { store.add(s, to: sec.name) }; askSec = nil }
            }
            Button("Sin sección") { askSec = nil }
        }
        .onChange(of: store.sections) { secs in
            if !tab.isEmpty && !secs.contains(where: { $0.name == tab }) { tab = "" }
        }
    }

    // MARK: arriba

    private var heroHeight: CGFloat {
        let h = UIScreen.main.bounds.height
        switch heroSize {
        case 2: return 150
        case 1: return min(h * 0.42, pad ? 460 : 360)
        default: return min(h * 0.56, pad ? 560 : 460)
        }
    }

    private var heroView: some View {
        let it = hero
        let paper = Cine.paper(lite)
        return ZStack(alignment: .bottomLeading) {
            Group {
                if let it = it, heroSize != 2 {
                    CineImage(img: it.ex.img, name: it.site.name, big: true).id(it.key).transition(.opacity)
                } else {
                    LinearGradient(colors: [accent.opacity(0.35), paper], startPoint: .top, endPoint: .bottom)
                }
            }
            .frame(maxWidth: .infinity)
            .frame(height: heroHeight)
            .clipped()
            // sombras para que el texto se lea sobre cualquier foto
            LinearGradient(colors: [paper.opacity(0.85), paper.opacity(0.25), .clear], startPoint: .leading, endPoint: .trailing)
            LinearGradient(colors: [.clear, paper.opacity(0.6), paper], startPoint: .center, endPoint: .bottom)
            VStack(spacing: 0) {
                LinearGradient(colors: [paper.opacity(0.55), .clear], startPoint: .top, endPoint: .bottom).frame(height: 120)
                Spacer(minLength: 0)
            }
            VStack(alignment: .leading, spacing: 8) {
                navBar
                Spacer(minLength: 0)
                if let it = it, heroSize != 2 { heroInfo(it) }
            }
            .padding(.horizontal, 16)
            .padding(.top, 52)
            .padding(.bottom, 14)
        }
        .frame(height: heroHeight)
        .animation(.easeOut(duration: 0.3), value: it?.key)
    }

    @ViewBuilder private func heroInfo(_ it: CineItem) -> some View {
        let secs = store.secs(of: it.site)
        Text(secs.isEmpty ? (it.key == last ? "SEGUIR VIENDO" : "DESTACADO") : secs.joined(separator: " · ").uppercased())
            .font(.caption.weight(.semibold)).kerning(1.2)
            .foregroundColor(.black.opacity(0.85))
            .padding(.horizontal, 9).padding(.vertical, 4)
            .background(accent, in: RoundedRectangle(cornerRadius: 6))
        Text(it.site.name).font(.system(size: pad ? 46 : 34, weight: .bold)).foregroundColor(text).lineLimit(2).minimumScaleFactor(0.7)
        Text(it.host).font(.subheadline).foregroundColor(muted).lineLimit(1)
        if !it.ex.desc.isEmpty { Text(it.ex.desc).font(.body).foregroundColor(text.opacity(0.9)).lineLimit(3) }
        HStack(spacing: 10) {
            Button { go(it) } label: {
                Label("Abrir", systemImage: "play.fill").font(.body.weight(.semibold))
                    .padding(.horizontal, 20).padding(.vertical, 12)
                    .foregroundColor(lite ? .white : .black)
                    .background(lite ? Color.black : Color.white, in: RoundedRectangle(cornerRadius: 12))
            }
            Button { edit(it.key) } label: {
                Label("Editar", systemImage: "slider.horizontal.3").font(.body.weight(.semibold))
                    .padding(.horizontal, 18).padding(.vertical, 12)
                    .foregroundColor(text)
                    .background(Cine.surface(lite), in: RoundedRectangle(cornerRadius: 12))
            }
        }
        .padding(.top, 6)
    }

    private var navBar: some View {
        HStack(spacing: 18) {
            HStack(spacing: 10) {
                Image(systemName: "play.fill").font(.system(size: 13, weight: .bold)).foregroundColor(.white)
                    .frame(width: 30, height: 30).background(accent, in: RoundedRectangle(cornerRadius: 8))
                Text("Portal").font(.title3.weight(.semibold)).foregroundColor(text)
            }
            Spacer()
            navButton("magnifyingglass", "Buscar") { searching = true }
            navButton("plus", "Agregar página") { adding = true }
            navButton("slider.horizontal.3", "Editar el inicio") { edit("") }
            navButton("gearshape", "Ajustes") { settings = true }
        }
    }

    private func navButton(_ icon: String, _ label: String, _ run: @escaping () -> Void) -> some View {
        Button(action: run) {
            Image(systemName: icon).font(.system(size: 19, weight: .semibold)).foregroundColor(text).frame(width: 34, height: 34)
        }
        .accessibilityLabel(label)
    }

    private var tabsView: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                tabChip("Todo", "")
                ForEach(store.sections) { s in tabChip(s.name, s.name) }
            }
            .padding(.horizontal, 16).padding(.vertical, 8)
        }
    }

    private func tabChip(_ label: String, _ value: String) -> some View {
        let on = tab == value
        return Button { withAnimation(.easeOut(duration: 0.2)) { tab = value } } label: {
            Text(label).font(.subheadline.weight(on ? .semibold : .regular))
                .foregroundColor(on ? text : muted)
                .padding(.horizontal, 14).padding(.vertical, 8)
                .background(Capsule().fill(on ? Cine.surface(lite) : Color.clear))
        }
    }

    // MARK: filas

    @ViewBuilder private func rowView(_ r: CineRow) -> some View {
        if r.tools || r.grid || !r.items.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text(r.title).font(.title3.weight(.semibold)).foregroundColor(text)
                    if let s = r.sub { Text(s).font(.footnote).foregroundColor(muted) }
                }
                .padding(.horizontal, 16)
                if r.tools {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 10) {
                            tool("plus", "Agregar sitio") { adding = true }
                            tool("slider.horizontal.3", "Editar el inicio") { edit("") }
                            tool("gearshape", "Ajustes") { settings = true }
                        }
                        .padding(.horizontal, 16)
                    }
                } else if r.grid {
                    let sz = Cine.size(r.shape, scale: scale, pad: pad)
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: sz.width, maximum: sz.width), spacing: 10, alignment: .leading)],
                              alignment: .leading, spacing: 14) {
                        ForEach(r.items) { it in sortable(card(it, shape: it.ex.shape >= 0 ? it.ex.shape : r.shape, row: r.sec), it, r.sec) }
                        // En la pestaña de una sección: elegir qué páginas van ahí (ya creadas o nuevas).
                        tool("plus", r.items.isEmpty ? "Agregar páginas a esta sección" : "Agregar u ordenar páginas") { pickSec = SecRef(id: r.title) }
                    }
                    .padding(.horizontal, 16)
                } else {
                    ScrollView(.horizontal, showsIndicators: false) {
                        LazyHStack(alignment: .bottom, spacing: 10) {
                            ForEach(r.items) { it in sortable(card(it, shape: it.ex.shape >= 0 && !it.resume ? it.ex.shape : r.shape, row: r.sec), it, r.sec) }
                        }
                        .padding(.horizontal, 16)
                    }
                }
            }
            .padding(.top, 16)
        }
    }

    /// En las filas de una sección: mantener apretada una tarjeta y arrastrarla sobre otra la deja en ese lugar.
    @ViewBuilder private func sortable<V: View>(_ v: V, _ it: CineItem, _ sec: String?) -> some View {
        if let sec = sec {
            v.onDrag {
                store.snapshot()
                dragKey = it.key
                return NSItemProvider(object: it.key as NSString)
            }
            .onDrop(of: [.text], delegate: CardDrop(target: it.key, sec: sec, dragKey: $dragKey, store: store))
        } else {
            v
        }
    }

    private func card(_ it: CineItem, shape: Int, row: String? = nil) -> some View {
        let sz = Cine.size(shape, scale: scale, pad: pad)
        let showName = it.resume || (it.ex.lbl && (it.ex.img.isEmpty || shape != 0))
        let shapeR = RoundedRectangle(cornerRadius: CGFloat(rad), style: .continuous)
        return Button { go(it) } label: {
            ZStack(alignment: .bottomLeading) {
                CineImage(img: it.ex.img, name: it.site.name)
                    .frame(width: sz.width, height: sz.height)
                if showName {
                    LinearGradient(colors: [.clear, .black.opacity(0.75)], startPoint: .center, endPoint: .bottom)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(it.site.name).font(.system(size: shape == 0 ? 14 : 17, weight: .semibold)).foregroundColor(.white).lineLimit(1)
                        Text(it.resume ? "Seguir viendo · " + it.host : it.host).font(.caption).foregroundColor(.white.opacity(0.85)).lineLimit(1)
                    }
                    .padding(10)
                }
                if store.isFav(it.site) && !it.resume {
                    Image(systemName: "star.fill").font(.system(size: 14))
                        .foregroundColor(Color(red: 1, green: 0.76, blue: 0.03)).shadow(radius: 2)
                        .padding(8)
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)
                }
            }
            .frame(width: sz.width, height: sz.height)
            .clipShape(shapeR)
            .contentShape(shapeR)
        }
        .buttonStyle(CardPress())
        .accessibilityLabel(it.site.name)
        .contextMenu {
            Button { go(it) } label: { Label("Abrir", systemImage: "play.fill") }
            Button { withAnimation { heroKey = it.key } } label: { Label("Mostrar arriba", systemImage: "rectangle.topthird.inset.filled") }
            Button { edit(it.key) } label: { Label("Editar tarjeta", systemImage: "slider.horizontal.3") }
            if !it.resume && !store.sections.isEmpty {
                let mine = store.secs(of: it.site)
                Menu {
                    // Cada toque pone o saca la página de esa sección: puede quedar en varias.
                    ForEach(store.sections) { sec in
                        Button { store.snapshot(); store.toggle(it.site, in: sec.name) } label: {
                            if mine.contains(sec.name) { Label(sec.name, systemImage: "checkmark") } else { Text(sec.name) }
                        }
                    }
                } label: { Label(mine.isEmpty ? "Poner en secciones" : "Secciones (\(mine.joined(separator: ", ")))", systemImage: "square.grid.2x2") }
            }
            if let sec = row, !it.resume {
                let l = store.memberKeys(sec)
                if let i = l.firstIndex(of: it.key) {
                    if i > 0 {
                        Button { store.snapshot(); store.moveInSec(sec, key: it.key, before: l[i - 1]) } label: { Label("Mover antes en «\(sec)»", systemImage: "arrow.left") }
                    }
                    if i < l.count - 1 {
                        Button { store.snapshot(); store.moveInSec(sec, key: it.key, before: i + 2 < l.count ? l[i + 2] : nil) } label: { Label("Mover después en «\(sec)»", systemImage: "arrow.right") }
                    }
                }
            }
            if !it.isIptv {
                Button(role: .destructive) {
                    store.snapshot()
                    store.sites.removeAll { $0.id == it.site.id }
                } label: { Label("Quitar", systemImage: "trash") }
            }
        }
    }

    private func tool(_ icon: String, _ label: String, _ run: @escaping () -> Void) -> some View {
        let sz = Cine.size(2, scale: scale * 0.82, pad: pad)
        return Button(action: run) {
            VStack(spacing: 8) {
                Image(systemName: icon).font(.system(size: 24, weight: .semibold))
                Text(label).font(.footnote.weight(.semibold)).multilineTextAlignment(.center).lineLimit(2)
            }
            .foregroundColor(text)
            .frame(width: sz.width, height: sz.height)
            .background(RoundedRectangle(cornerRadius: CGFloat(rad), style: .continuous).fill(Cine.surface(lite)))
        }
        .buttonStyle(CardPress())
    }

    // MARK: acciones

    private func go(_ it: CineItem) {
        last = it.key
        heroKey = it.key
        if it.isIptv { iptv = true } else { open = it.site }
    }

    private func goAddress(_ typed: String) {
        guard let u = SiteStore.normalize(typed) else { return }
        open = Site(name: URL(string: u)?.host ?? u, url: u)
    }

    /// Después de escribir la dirección: si venía de una sección queda ahí; si no, se pregunta en cuál va.
    private func added() {
        let sec = addTo
        let s = store.add(name: name, url: url)
        name = ""; url = ""; addTo = ""
        guard let s = s else { return }
        if !sec.isEmpty { store.add(s, to: sec) }
        else if !store.sections.isEmpty && store.secs(of: s).isEmpty {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { askSec = s }
        }
    }

    private func edit(_ key: String) {
        editKey = key
        store.snapshot()
        editing = true
    }
}

/// Al soltar una tarjeta sobre otra de la misma sección, la arrastrada queda en ese lugar.
struct CardDrop: DropDelegate {
    let target: String
    let sec: String
    @Binding var dragKey: String?
    let store: SiteStore

    func dropEntered(info: DropInfo) {
        guard let from = dragKey, from != target else { return }
        let l = store.memberKeys(sec)
        guard let i = l.firstIndex(of: from), let j = l.firstIndex(of: target) else { return }
        withAnimation(.easeOut(duration: 0.2)) {
            // Hacia adelante queda después de la tarjeta de destino; hacia atrás, antes.
            store.moveInSec(sec, key: from, before: i < j ? (j + 1 < l.count ? l[j + 1] : nil) : target)
        }
    }
    func dropUpdated(info: DropInfo) -> DropProposal? { DropProposal(operation: .move) }
    func performDrop(info: DropInfo) -> Bool { dragKey = nil; return true }
}

/// Tarjeta que se achica un poco al tocarla.
struct CardPress: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.96 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
    }
}

/// Buscar una app de la lista o escribir una dirección.
struct SearchView: View {
    let items: [CineItem]
    let pick: (CineItem) -> Void
    let openAddress: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var q = ""

    private var found: [CineItem] {
        items.filter { q.isEmpty || $0.site.name.localizedCaseInsensitiveContains(q) || $0.host.localizedCaseInsensitiveContains(q) }
    }

    var body: some View {
        NavigationView {
            List {
                if !q.isEmpty, SiteStore.normalize(q) != nil {
                    Button { dismiss(); openAddress(q) } label: { Label("Ir a \(q)", systemImage: "globe") }
                }
                ForEach(found) { it in
                    Button { dismiss(); pick(it) } label: {
                        HStack(spacing: 12) {
                            CineImage(img: it.ex.img, name: it.site.name)
                                .frame(width: 64, height: 36)
                                .clipShape(RoundedRectangle(cornerRadius: 6))
                            VStack(alignment: .leading) {
                                Text(it.site.name)
                                Text(it.host).font(.caption).foregroundColor(.secondary)
                            }
                        }
                    }
                }
            }
            .searchable(text: $q, placement: .navigationBarDrawer(displayMode: .always), prompt: "App o dirección")
            .navigationTitle("Buscar")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cerrar") { dismiss() } } }
        }
        .navigationViewStyle(.stack)
    }
}

/// Ajustes del bloqueo (lo que antes estaba al final del inicio).
struct SettingsView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var share = Blocker.shared.sharing
    @State private var learned = Blocker.shared.learnedCount

    var body: some View {
        NavigationView {
            Form {
                Section(footer: Text("Dominios de publicidad bloqueados por aprendizaje: \(learned)")) {
                    Toggle("Compartir lo aprendido con mis otros aparatos", isOn: $share)
                        .onChange(of: share) { Blocker.shared.sharing = $0 }
                    Button("Olvidar dominios aprendidos en este iPhone") {
                        Blocker.shared.forgetLearned()
                        learned = Blocker.shared.learnedCount
                    }
                }
                Section { Text("Made by Matías Vásquez Gatica").font(.footnote).foregroundColor(.secondary) }
            }
            .navigationTitle("Ajustes")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Listo") { dismiss() } } }
            .onAppear { learned = Blocker.shared.learnedCount }
        }
        .navigationViewStyle(.stack)
    }
}
