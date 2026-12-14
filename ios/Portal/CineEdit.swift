import SwiftUI
import PhotosUI

/// Editar el inicio en vivo: tarjeta (imagen, forma, nombre, sección…), secciones, inicio y tema.
struct CineEditView: View {
    @ObservedObject var store: SiteStore
    let start: String
    @Environment(\.dismiss) private var dismiss

    @State private var tab = 0
    @State private var key = ""
    @State private var link = ""
    @State private var photo: PhotosPickerItem?
    @State private var newSection = false
    @State private var newName = ""
    @State private var renaming: String?
    @State private var renameTo = ""
    @State private var confirmRemove = false
    @State private var pickSec: SecRef?

    @AppStorage("cn_lite") private var lite = false
    @AppStorage("cn_acc") private var acc = 0
    @AppStorage("cn_hero") private var heroSize = 0
    @AppStorage("cn_cz") private var cz = 100
    @AppStorage("cn_rad") private var rad = 14
    @AppStorage("cn_favs") private var showFavs = true
    @AppStorage("cn_tools") private var showTools = true
    @AppStorage("cn_tabs") private var showTabs = true

    init(store: SiteStore, start: String) {
        self.store = store
        self.start = start
    }

    private var all: [Site] { store.ordered }
    private var site: Site? { all.first { store.k($0) == key } ?? all.first }

    var body: some View {
        NavigationView {
            Form {
                Section(footer: Text("Se ve al instante. Estos cambios quedan solo en este aparato.")) {
                    Picker("Qué editar", selection: $tab) {
                        Text("Tarjeta").tag(0)
                        Text("Secciones").tag(1)
                        Text("Inicio").tag(2)
                        Text("Tema").tag(3)
                    }
                    .pickerStyle(.segmented)
                }
                switch tab {
                case 0: cardTab
                case 1: sectionsTab
                case 2: homeTab
                default: themeTab
                }
            }
            .navigationTitle("Editar el inicio")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    if store.canUndo {
                        Button { store.undo() } label: { Label("Deshacer", systemImage: "arrow.uturn.backward") }
                    }
                }
                ToolbarItem(placement: .confirmationAction) { Button("Listo") { dismiss() } }
            }
            .alert("Nueva sección", isPresented: $newSection) {
                TextField("Nombre", text: $newName)
                Button("Crear") { addSection() }
                Button("Cancelar", role: .cancel) { newName = "" }
            }
            .alert("Cambiar nombre", isPresented: Binding(get: { renaming != nil }, set: { if !$0 { renaming = nil } })) {
                TextField("Nombre", text: $renameTo)
                Button("Guardar") { if let r = renaming { store.renameSection(r, to: renameTo) }; renaming = nil }
                Button("Cancelar", role: .cancel) { renaming = nil }
            }
        }
        .navigationViewStyle(.stack)
        .preferredColorScheme(lite ? .light : .dark)
        .tint(Cine.accent(acc))
        .sheet(item: $pickSec) { SectionPagesView(store: store, section: $0.id) }
        .onAppear {
            key = start.isEmpty ? (all.first.map { store.k($0) } ?? "") : start
            if start.isEmpty { tab = all.isEmpty ? 2 : 0 }
        }
        .onChange(of: photo) { item in
            guard let item = item, let s = site else { return }
            item.loadTransferable(type: Data.self) { result in
                guard case .success(let data?) = result, let img = Cine.keepPhoto(data) else { return }
                DispatchQueue.main.async {
                    store.setExtra(s) { $0.img = img }
                    photo = nil
                }
            }
        }
    }

    // MARK: tarjeta

    @ViewBuilder private var cardTab: some View {
        if let s = site {
            let ex = store.extra(s)
            Section("Tarjeta") {
                Picker("Tarjeta", selection: $key) {
                    ForEach(all) { x in Text(x.name).tag(store.k(x)) }
                }
                CineImage(img: ex.img, name: s.name)
                    .frame(height: 150)
                    .frame(maxWidth: .infinity)
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .listRowInsets(EdgeInsets(top: 8, leading: 16, bottom: 8, trailing: 16))
            }
            Section("Imagen") {
                PhotosPicker(selection: $photo, matching: .images) { Label("Elegir una foto de este iPhone", systemImage: "photo") }
                HStack {
                    TextField("Enlace de imagen (https://…)", text: $link)
                        .textInputAutocapitalization(.never).keyboardType(.URL).autocorrectionDisabled()
                    Button("Usar") {
                        let t = link.trimmingCharacters(in: .whitespaces)
                        if t.hasPrefix("https://") { store.setExtra(s) { $0.img = t }; link = "" }
                    }
                    .disabled(!link.trimmingCharacters(in: .whitespaces).hasPrefix("https://"))
                }
                if !ex.img.isEmpty {
                    Button("Volver a la portada automática") { store.setExtra(s) { $0.img = "" } }
                }
            }
            Section("Cómo se ve") {
                Picker("Forma", selection: Binding(get: { ex.shape }, set: { v in store.setExtra(s) { $0.shape = v } })) {
                    Text("La de su sección").tag(-1)
                    ForEach(0..<Cine.shapes.count, id: \.self) { i in Text(Cine.shapes[i]).tag(i) }
                }
                Toggle("Mostrar el nombre", isOn: Binding(get: { ex.lbl }, set: { v in store.setExtra(s) { $0.lbl = v } }))
            }
            Section("Datos") {
                if s.url != SiteStore.iptv.url {
                    TextField("Nombre", text: Binding(get: { s.name }, set: { v in
                        let n = v.trimmingCharacters(in: .whitespaces)
                        if !n.isEmpty, let i = store.sites.firstIndex(where: { $0.id == s.id }) { store.sites[i].name = v }
                    }))
                }
                TextField("Descripción", text: Binding(get: { ex.desc }, set: { v in store.setExtra(s) { $0.desc = v } }), axis: .vertical)
                    .lineLimit(1...3)
                Picker("Sección", selection: Binding(get: { ex.sec }, set: { v in
                    if v == "\u{1}new" { newName = ""; newSection = true } else { store.setExtra(s) { $0.sec = v } }
                })) {
                    Text("Ninguna").tag("")
                    ForEach(store.sections) { x in Text(x.name).tag(x.name) }
                    Text("＋ Nueva sección…").tag("\u{1}new")
                }
            }
            if s.url != SiteStore.iptv.url {
                Section("Orden") {
                    Button { store.move(s, by: -1) } label: { Label("Mover antes", systemImage: "arrow.left") }
                    Button { store.move(s, by: 1) } label: { Label("Mover después", systemImage: "arrow.right") }
                }
                Section {
                    Button("Quitar del inicio", role: .destructive) { confirmRemove = true }
                        .confirmationDialog("¿Quitar \(s.name) del inicio?", isPresented: $confirmRemove, titleVisibility: .visible) {
                            Button("Quitar", role: .destructive) {
                                store.sites.removeAll { $0.id == s.id }
                                key = all.first.map { store.k($0) } ?? ""
                            }
                        }
                }
            }
        } else {
            Section { Text("Todavía no hay apps en la lista.").foregroundColor(.secondary) }
        }
    }

    // MARK: secciones

    @ViewBuilder private var sectionsTab: some View {
        Section(footer: Text(store.sections.isEmpty ? "Cada sección es una fila del inicio. Crea una y elige sus páginas al tiro." : "Cada sección es una fila del inicio. Toca «Elegir páginas» para decidir qué páginas van ahí, ya creadas o nuevas. Arrastra para cambiar el orden.")) {
            ForEach(store.sections) { sec in
                VStack(alignment: .leading, spacing: 8) {
                    HStack {
                        Text(sec.name).font(.headline)
                        Spacer()
                        Button("Renombrar") { renameTo = sec.name; renaming = sec.name }.buttonStyle(.borderless)
                    }
                    let n = all.filter { store.extra($0).sec == sec.name }.count
                    Button { pickSec = SecRef(id: sec.name) } label: {
                        Label(n == 0 ? "Elegir páginas" : n == 1 ? "Elegir páginas (1 página)" : "Elegir páginas (\(n) páginas)", systemImage: "square.grid.2x2")
                    }
                    .buttonStyle(.borderless)
                    Picker("Forma", selection: Binding(get: { sec.shape }, set: { v in
                        if let i = store.sections.firstIndex(where: { $0.name == sec.name }) { store.sections[i].shape = v }
                    })) {
                        ForEach(0..<Cine.shapes.count, id: \.self) { i in Text(Cine.shapes[i]).tag(i) }
                    }
                    .pickerStyle(.segmented)
                }
                .padding(.vertical, 4)
            }
            .onMove { store.sections.move(fromOffsets: $0, toOffset: $1) }
            .onDelete { idx in idx.map { store.sections[$0].name }.forEach { store.deleteSection($0) } }
            Button { newName = ""; newSection = true } label: { Label("Nueva sección", systemImage: "plus") }
        }
        if !store.sections.isEmpty {
            Section { EditButton() }
        }
    }

    private func addSection() {
        let n = newName.trimmingCharacters(in: .whitespaces)
        newName = ""
        guard !n.isEmpty else { return }
        if !store.sections.contains(where: { $0.name == n }) { store.sections.append(CineSec(name: n, shape: 1)) }
        if tab == 0, let s = site { store.setExtra(s) { $0.sec = n } }
        // En la pestaña Secciones, la sección nueva abre al tiro su lista de páginas.
        if tab == 1 { DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { pickSec = SecRef(id: n) } }
    }

    // MARK: inicio

    @ViewBuilder private var homeTab: some View {
        Section("Imagen de arriba") {
            Picker("Tamaño", selection: $heroSize) {
                Text("Grande").tag(0)
                Text("Mediana").tag(1)
                Text("Sin imagen").tag(2)
            }
            .pickerStyle(.segmented)
        }
        Section("Tarjetas") {
            Picker("Tamaño", selection: $cz) {
                Text("Chicas").tag(85)
                Text("Normales").tag(100)
                Text("Grandes").tag(120)
            }
            .pickerStyle(.segmented)
            Picker("Esquinas", selection: $rad) {
                Text("Rectas").tag(6)
                Text("Suaves").tag(14)
                Text("Redondas").tag(24)
            }
            .pickerStyle(.segmented)
        }
        Section("Qué se muestra") {
            Toggle("Pestañas de secciones", isOn: $showTabs)
            Toggle("Fila de favoritos", isOn: $showFavs)
            Toggle("Herramientas", isOn: $showTools)
        }
    }

    // MARK: tema

    @ViewBuilder private var themeTab: some View {
        Section("Estilos listos") {
            HStack(spacing: 8) {
                preset("Cine") { lite = false; acc = 0; rad = 14 }
                preset("Claro") { lite = true; acc = 0; rad = 14 }
                preset("Neón") { lite = false; acc = 5; rad = 24 }
                preset("Atardecer") { lite = false; acc = 4; rad = 24 }
            }
        }
        Section("Colores") {
            Picker("Modo", selection: $lite) {
                Text("Oscuro").tag(false)
                Text("Claro").tag(true)
            }
            .pickerStyle(.segmented)
            LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 4), spacing: 12) {
                ForEach(0..<Cine.accents.count, id: \.self) { i in
                    Button { acc = i } label: {
                        Circle().fill(Cine.accents[i]).frame(width: 38, height: 38)
                            .overlay(Image(systemName: "checkmark").font(.system(size: 15, weight: .bold)).foregroundColor(.black).opacity(acc == i ? 1 : 0))
                            .overlay(Circle().stroke(Color.primary, lineWidth: acc == i ? 2 : 0).padding(-3))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(Cine.accentNames[i])
                }
            }
            .padding(.vertical, 6)
        }
    }

    private func preset(_ label: String, _ run: @escaping () -> Void) -> some View {
        Button(action: run) {
            Text(label).font(.footnote.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.8)
                .frame(maxWidth: .infinity).padding(.vertical, 10)
                .background(RoundedRectangle(cornerRadius: 10).fill(Color.primary.opacity(0.08)))
        }
        .buttonStyle(.plain)
    }
}

/// Nombre de una sección, para abrir su lista de páginas.
struct SecRef: Identifiable { let id: String }

/// Todas las páginas (ya creadas e IPTV) con una marca cada una: las marcadas quedan en la sección.
/// También deja agregar una página nueva directo en la sección.
struct SectionPagesView: View {
    @ObservedObject var store: SiteStore
    let section: String
    @Environment(\.dismiss) private var dismiss
    @State private var on: Set<String> = []
    @State private var query = ""
    @State private var newName = ""
    @State private var newURL = ""
    @State private var ready = false
    @AppStorage("cn_lite") private var lite = false
    @AppStorage("cn_acc") private var acc = 0

    private var all: [Site] {
        let l = store.ordered
        let inSec = l.filter { store.extra($0).sec == section }
        let rest = l.filter { store.extra($0).sec != section }
        let q = query.trimmingCharacters(in: .whitespaces).lowercased()
        return (inSec + rest).filter { q.isEmpty || $0.name.lowercased().contains(q) || $0.url.lowercased().contains(q) }
    }

    var body: some View {
        NavigationView {
            List {
                Section(footer: Text("Marca las páginas que van en «\(section)». Una página está en una sola sección.")) {
                    ForEach(all) { s in
                        let key = store.k(s)
                        let sec = store.extra(s).sec
                        Button {
                            if on.contains(key) { on.remove(key) } else { on.insert(key) }
                        } label: {
                            HStack(spacing: 12) {
                                Image(systemName: on.contains(key) ? "checkmark.circle.fill" : "circle")
                                    .font(.system(size: 22)).foregroundColor(on.contains(key) ? Cine.accent(acc) : .secondary)
                                CineImage(img: store.extra(s).img, name: s.name)
                                    .frame(width: 54, height: 32)
                                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(s.name).foregroundColor(.primary).lineLimit(1)
                                    Text(!sec.isEmpty && sec != section ? "Ahora en \(sec)" : (s.url == SiteStore.iptv.url ? "Canales de TV en vivo" : (URL(string: s.url)?.host ?? s.url)))
                                        .font(.caption).foregroundColor(.secondary).lineLimit(1)
                                }
                            }
                        }
                    }
                }
                Section("Página nueva en esta sección") {
                    TextField("Nombre (opcional)", text: $newName)
                    TextField("Dirección, por ejemplo kick.com", text: $newURL)
                        .textInputAutocapitalization(.never).keyboardType(.URL).autocorrectionDisabled()
                    Button { addNew() } label: { Label("Agregar a «\(section)»", systemImage: "plus") }
                        .disabled(SiteStore.normalize(newURL) == nil)
                }
            }
            .searchable(text: $query, prompt: "Buscar página")
            .navigationTitle(section)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Guardar") { store.setPages(on, in: section); dismiss() }.fontWeight(.semibold)
                }
            }
        }
        .navigationViewStyle(.stack)
        .preferredColorScheme(lite ? .light : .dark)
        .tint(Cine.accent(acc))
        .onAppear {
            guard !ready else { return }
            ready = true
            on = Set(store.ordered.filter { store.extra($0).sec == section }.map { store.k($0) })
        }
    }

    private func addNew() {
        guard let s = store.add(name: newName, url: newURL) else { return }
        on.insert(store.k(s))
        newName = ""
        newURL = ""
    }
}
