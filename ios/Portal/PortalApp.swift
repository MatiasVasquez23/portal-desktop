import SwiftUI

@main
struct PortalApp: App {
    init() { Blocker.shared.start() }
    var body: some Scene {
        WindowGroup {
            HomeView().preferredColorScheme(.dark)
        }
    }
}
