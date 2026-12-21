import ActivityKit
import Capacitor
import UIKit

/// Shows the play timer on the Lock Screen and in the Dynamic Island.
/// The web app calls `sync` with the server timer's current state after every
/// change and on launch; this makes exactly one Live Activity match it.
@objc(PlayTimerActivityPlugin)
public class PlayTimerActivityPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PlayTimerActivityPlugin"
    public let jsName = "PlayTimerActivity"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "sync", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise),
    ]

    /// Calls run one after another so a quick start-then-pause can never
    /// request two activities.
    private var queue: Task<Void, Never>?

    @objc func sync(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else {
            call.resolve(["active": false])
            return
        }
        guard
            let timerId = call.getString("timerId"),
            let gameName = call.getString("gameName"),
            let statusName = call.getString("status"),
            let status = PlayTimerAttributes.ContentState.Status(rawValue: statusName),
            let countFromMs = call.getDouble("countFromMs")
        else {
            call.reject("timerId, gameName, status and countFromMs are required")
            return
        }
        let state = PlayTimerAttributes.ContentState(
            status: status,
            countFrom: Date(timeIntervalSince1970: countFromMs / 1000),
            elapsedSeconds: call.getInt("elapsedSeconds") ?? 0,
            playerCount: max(1, call.getInt("playerCount") ?? 1)
        )
        let thumbnailUrl = call.getString("thumbnailUrl").flatMap(URL.init(string:))
        enqueue {
            let active = await PlayTimerActivities.sync(timerId: timerId, gameName: gameName, thumbnailUrl: thumbnailUrl, state: state)
            call.resolve(["active": active])
        }
    }

    @objc func end(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else {
            call.resolve()
            return
        }
        enqueue {
            await PlayTimerActivities.endAll(except: nil)
            call.resolve()
        }
    }

    private func enqueue(_ work: @escaping @Sendable () async -> Void) {
        let previous = queue
        queue = Task {
            await previous?.value
            await work()
        }
    }
}

@available(iOS 16.2, *)
private enum PlayTimerActivities {
    /// iOS keeps an activity running for about 8 hours from when it was
    /// started, then ends it and leaves it on the Lock Screen for a while.
    /// Marking it out of date just before then means it never shows a time
    /// that has stopped being true.
    static let staleAfter: TimeInterval = 8 * 3600 - 10 * 60

    static func sync(timerId: String, gameName: String, thumbnailUrl: URL?, state: PlayTimerAttributes.ContentState) async -> Bool {
        await endAll(except: timerId)
        let matching = Activity<PlayTimerAttributes>.activities.filter { $0.attributes.timerId == timerId }
        // One near or past iOS's time limit can't be kept fresh: an update
        // keeps its stale date and an ended one can't be updated. The app is
        // open with the real timer now, so replace it with a fresh one.
        let now = Date()
        let live = matching.filter {
            $0.activityState == .active && ($0.content.staleDate.map { $0 > now } ?? true)
        }
        for finished in matching where !live.contains(where: { $0.id == finished.id }) {
            await finished.end(nil, dismissalPolicy: .immediate)
        }
        if let current = live.first {
            for duplicate in live.dropFirst() {
                await duplicate.end(nil, dismissalPolicy: .immediate)
            }
            await current.update(ActivityContent(state: state, staleDate: current.content.staleDate))
            return true
        }
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return false }
        let content = ActivityContent(state: state, staleDate: Date().addingTimeInterval(staleAfter))
        let cover = await coverData(from: thumbnailUrl)
        // If the cover still pushes the activity past iOS's size limit, show
        // it without one rather than not at all.
        for attempt in cover == nil ? [nil] : [cover, nil] {
            let attributes = PlayTimerAttributes(timerId: timerId, gameName: gameName, cover: attempt)
            if (try? Activity.request(attributes: attributes, content: content, pushType: nil)) != nil {
                return true
            }
        }
        return false
    }

    static func endAll(except timerId: String?) async {
        for activity in Activity<PlayTimerAttributes>.activities where activity.attributes.timerId != timerId {
            await activity.end(nil, dismissalPolicy: .immediate)
        }
    }

    /// ActivityKit allows 4 KB for attributes and state together, and Data is
    /// base64-encoded, so the cover must stay near 2 KB.
    private static func coverData(from url: URL?) async -> Data? {
        guard let url, url.scheme == "https" else { return nil }
        var request = URLRequest(url: url)
        request.timeoutInterval = 5
        guard
            let (data, _) = try? await URLSession.shared.data(for: request),
            let image = UIImage(data: data)
        else { return nil }
        for (side, quality) in [(96.0, 0.6), (72.0, 0.5), (56.0, 0.4)] {
            if let jpeg = squareThumbnail(image, side: side).jpegData(compressionQuality: quality), jpeg.count <= 2000 {
                return jpeg
            }
        }
        return nil
    }

    private static func squareThumbnail(_ image: UIImage, side: CGFloat) -> UIImage {
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        return UIGraphicsImageRenderer(size: CGSize(width: side, height: side), format: format).image { _ in
            let scale = max(side / image.size.width, side / image.size.height)
            let size = CGSize(width: image.size.width * scale, height: image.size.height * scale)
            image.draw(in: CGRect(x: (side - size.width) / 2, y: (side - size.height) / 2, width: size.width, height: size.height))
        }
    }
}
