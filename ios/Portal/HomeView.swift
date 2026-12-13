import SwiftUI

struct HomeView: View {
    @StateObject private var store = SiteStore()
    @State private var open: Site?
    @State private var adding = false
    @State private var iptv = false
    @State private var name = ""
    @State private var url = ""
    @State private var share = Blocker.shared.sharing
    @State private var learned = Blocker.shared.learnedCount

    private let cols = [GridItem(.adaptive(minimum: 150), spacing: 14)]

    var body: some View {
        NavigationView {
            ScrollView {
                LazyVGrid(columns: cols, spacing: 14) {
                    Button { iptv = true } label: {
                        VStack(spacing: 6) {
                            Image(systemName: "play.tv.fill").font(.system(size: 32, weight: .bold))
                            Text("IPTV").font(.subheadline)
                            Text("Listas M3U, Xtream y Stalker").font(.caption2).foregroundColor(.secondary).lineLimit(1).minimumScaleFactor(0.7)
                        }
                        .frame(maxWidth: .infinity, minHeight: 100)
                        .background(Color.white.opacity(0.08), in: RoundedRectangle(cornerRadius: 16))
                    }
                    .buttonStyle(.plain)
                    ForEach(store.ordered) { s in
                        Button { open = s } label: {
                            VStack(spacing: 6) {
                                Text(String(s.name.prefix(1)).uppercased()).font(.system(size: 34, weight: .bold))
                                Text((store.isFav(s) ? "★ " : "") + s.name).font(.subheadline).lineLimit(1)
                            }
                            .frame(maxWidth: .infinity, minHeight: 100)
                            .background(Color.white.opacity(0.08), in: RoundedRectangle(cornerRadius: 16))
                        }
                        .buttonStyle(.plain)
                        .contextMenu {
                            Button { store.toggleFav(s) } label: { Label(store.isFav(s) ? "Quitar de favoritos" : "Agregar a favoritos", systemImage: store.isFav(s) ? "star.slash" : "star") }
                            Button(role: .destructive) { store.sites.removeAll { $0.id == s.id } } label: { Label("Quitar", systemImage: "trash") }
                        }
                    }
                }
                .padding(16)

                VStack(alignment: .leading, spacing: 10) {
                    Toggle("Compartir lo aprendido con mis otros aparatos", isOn: $share)
                        .onChange(of: share) { Blocker.shared.sharing = $0 }
                    Text("Dominios de publicidad bloqueados por aprendizaje: \(learned)").font(.footnote).foregroundColor(.secondary)
                    Button("Olvidar dominios aprendidos en este iPhone") { Blocker.shared.forgetLearned(); learned = Blocker.shared.learnedCount }
                        .font(.footnote)
                }
                .padding(16)
            }
            .navigationTitle("Portal")
            .toolbar { Button { adding = true } label: { Image(systemName: "plus") } }
            .onAppear { learned = Blocker.shared.learnedCount }
            .fullScreenCover(isPresented: $iptv) { IptvScreen() }
        }
        .navigationViewStyle(.stack)
        .fullScreenCover(item: $open, onDismiss: { learned = Blocker.shared.learnedCount }) { WebScreen(site: $0) }
        .alert("Agregar página", isPresented: $adding) {
            TextField("Nombre", text: $name)
            TextField("Dirección (https://…)", text: $url).textInputAutocapitalization(.never).keyboardType(.URL)
            Button("Agregar") { store.add(name: name, url: url); name = ""; url = "" }
            Button("Cancelar", role: .cancel) { name = ""; url = "" }
        }
    }
}
