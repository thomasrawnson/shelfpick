import Capacitor

/// Registers ShelfPick's own native plugins, which live in the app target
/// rather than in an npm package that Capacitor would find by itself.
class ShelfPickBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(PlayTimerActivityPlugin())
    }
}
