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
    static func sync(timerId: String, gameName: String, thumbnailUrl: URL?, state: PlayTimerAttributes.ContentState) async -> Bool {
        await endAll(except: timerId)
        let content = ActivityContent(state: state, staleDate: nil)
        let matching = Activity<PlayTimerAttributes>.activities.filter { $0.attributes.timerId == timerId }
        if let current = matching.first {
            for duplicate in matching.dropFirst() {
                await duplicate.end(nil, dismissalPolicy: .immediate)
            }
            await current.update(content)
            return true
        }
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return false }
        let attributes = PlayTimerAttributes(timerId: timerId, gameName: gameName, cover: await coverData(from: thumbnailUrl))
        do {
            _ = try Activity.request(attributes: attributes, content: content, pushType: nil)
            return true
        } catch {
            return false
        }
    }

    static func endAll(except timerId: String?) async {
        for activity in Activity<PlayTimerAttributes>.activities where activity.attributes.timerId != timerId {
            await activity.end(nil, dismissalPolicy: .immediate)
        }
    }

    /// ActivityKit allows 4 KB for attributes and state together, and Data is
    /// base64-encoded, so the cover must stay well under 3 KB.
    private static func coverData(from url: URL?) async -> Data? {
        guard let url, url.scheme == "https" else { return nil }
        var request = URLRequest(url: url)
        request.timeoutInterval = 5
        guard
            let (data, _) = try? await URLSession.shared.data(for: request),
            let image = UIImage(data: data)
        else { return nil }
        for (side, quality) in [(96.0, 0.6), (72.0, 0.5), (56.0, 0.4)] {
            if let jpeg = squareThumbnail(image, side: side).jpegData(compressionQuality: quality), jpeg.count <= 2400 {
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
