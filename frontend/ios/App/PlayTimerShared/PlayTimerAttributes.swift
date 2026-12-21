import ActivityKit
import Foundation

/// Shared by the app (which starts and updates the activity) and the widget
/// extension (which draws it). The server timer stays the source of truth;
/// this only carries what the Lock Screen and Dynamic Island need to show.
@available(iOS 16.1, *)
struct PlayTimerAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        enum Status: String, Codable, Hashable {
            case running
            case paused
        }

        var status: Status
        /// While running, the moment the count started from (now minus the
        /// time already played), so iOS can count up on its own.
        var countFrom: Date
        /// Time played when this state was sent. Shown as-is while paused.
        var elapsedSeconds: Int
        var playerCount: Int
    }

    /// The server timer's public ID. One activity per timer.
    var timerId: String
    var gameName: String
    /// A small JPEG of the game's cover, downscaled by the app so the whole
    /// payload stays under ActivityKit's 4 KB limit. Nil when it is unavailable or too big.
    var cover: Data?
}
