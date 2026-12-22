import ActivityKit
import SwiftUI
import UIKit
import WidgetKit

/// ShelfPick's forest and gold (DESIGN.md). The Lock Screen follows the
/// system appearance; the Dynamic Island is always black, so it uses the
/// dark values.
private enum Palette {
    static func hex(_ value: UInt32) -> UIColor {
        UIColor(
            red: CGFloat((value >> 16) & 0xFF) / 255,
            green: CGFloat((value >> 8) & 0xFF) / 255,
            blue: CGFloat(value & 0xFF) / 255,
            alpha: 1
        )
    }

    static func adaptive(light: UInt32, dark: UInt32) -> Color {
        Color(UIColor { $0.userInterfaceStyle == .dark ? hex(dark) : hex(light) })
    }

    // Lock Screen
    static let background = adaptive(light: 0xF6F3EB, dark: 0x10291F)
    static let ink = adaptive(light: 0x1E2A24, dark: 0xF5F1E7)
    static let inkSecondary = adaptive(light: 0x667068, dark: 0xA9BEB2)
    static let running = adaptive(light: 0x315C48, dark: 0x95DCAF)
    static let paused = adaptive(light: 0xA66D16, dark: 0xD9B675)

    // Dynamic Island
    static let islandRunning = Color(hex(0x95DCAF))
    static let islandPaused = Color(hex(0xD9B675))

    // Cover placeholder
    static let forest = Color(hex(0x315C48))
    static let gold = Color(hex(0xC28B37))
}

/// Opens ShelfPick on the timer screen. Carries nothing else.
private let timerLink = URL(string: "shelfpick://timer")!

struct PlayTimerLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: PlayTimerAttributes.self) { context in
            LockScreenView(attributes: context.attributes, state: context.state, isStale: context.isStale)
                .activityBackgroundTint(Palette.background)
                .activitySystemActionForegroundColor(Palette.running)
                .widgetURL(timerLink)
        } dynamicIsland: { context in
            let state = context.state
            let stale = context.isStale
            let accent = stale || state.status == .paused ? Palette.islandPaused : Palette.islandRunning
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    CoverView(cover: context.attributes.cover, size: 44)
                        .padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    // When out of date the bottom line says so in words.
                    Group {
                        if stale {
                            StaleIcon()
                        } else {
                            ElapsedText(state: state, isStale: false)
                        }
                    }
                    .font(.title2.weight(.semibold))
                    .foregroundStyle(accent)
                    .padding(.trailing, 4)
                }
                DynamicIslandExpandedRegion(.center) {
                    Text(context.attributes.gameName)
                        .font(.headline)
                        .lineLimit(2)
                        .minimumScaleFactor(0.8)
                        .multilineTextAlignment(.center)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    Text(ExpandedDetail.text(state: state, isStale: stale))
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                        .lineLimit(2)
                        .multilineTextAlignment(.center)
                }
            } compactLeading: {
                CoverView(cover: context.attributes.cover, size: 24)
            } compactTrailing: {
                if stale {
                    StaleIcon().foregroundStyle(accent)
                } else {
                    ElapsedText(state: state, isStale: false)
                        .font(.callout.weight(.semibold))
                        .foregroundStyle(accent)
                        .frame(maxWidth: 64)
                }
            } minimal: {
                Group {
                    if stale {
                        StaleIcon()
                    } else {
                        Image(systemName: state.status == .paused ? "pause.fill" : "timer")
                            .accessibilityLabel(state.status == .paused ? "Play timer paused" : "Play timer running")
                    }
                }
                .foregroundStyle(accent)
            }
            .widgetURL(timerLink)
            .keylineTint(Palette.islandRunning)
        }
    }
}

/// Game name and time, as the owner asked. The player count lives only in
/// the expanded Dynamic Island, where there is room.
private struct LockScreenView: View {
    let attributes: PlayTimerAttributes
    let state: PlayTimerAttributes.ContentState
    let isStale: Bool

    var body: some View {
        HStack(spacing: 14) {
            CoverView(cover: attributes.cover, size: 52)
            VStack(alignment: .leading, spacing: 2) {
                Text(attributes.gameName)
                    .font(.headline)
                    .foregroundStyle(Palette.ink)
                    .lineLimit(2)
                Text(status)
                    .font(.subheadline)
                    .foregroundStyle(Palette.inkSecondary)
                    .lineLimit(2)
            }
            Spacer(minLength: 8)
            // A counting Text(timerInterval:) takes every point it is offered,
            // so it gets a fixed share and the name keeps the rest.
            ElapsedText(state: state, isStale: isStale)
                .font(.title.weight(.semibold))
                .foregroundStyle(isStale || state.status == .paused ? Palette.paused : Palette.running)
                .frame(maxWidth: 128, alignment: .trailing)
        }
        .padding(16)
        .accessibilityElement(children: .combine)
    }

    private var status: String {
        if isStale { return "Open ShelfPick to check" }
        return state.status == .paused ? "Paused" : "Playing"
    }
}

private enum ExpandedDetail {
    static func text(state: PlayTimerAttributes.ContentState, isStale: Bool) -> String {
        if isStale { return "Out of date. Open ShelfPick to check the timer." }
        let players = state.playerCount == 1 ? "1 player" : "\(state.playerCount) players"
        return state.status == .paused ? "Paused · \(players)" : players
    }
}

/// Counts up by itself while running (iOS draws it; the app does not run),
/// holds the played time while paused, and stops claiming a time once the
/// activity is out of date.
private struct ElapsedText: View {
    let state: PlayTimerAttributes.ContentState
    let isStale: Bool

    var body: some View {
        Group {
            if isStale {
                Text("Out of date")
            } else {
                switch state.status {
                case .running:
                    Text(timerInterval: state.countFrom...state.countFrom.addingTimeInterval(24 * 3600), countsDown: false)
                case .paused:
                    Text(Self.format(state.elapsedSeconds))
                        .accessibilityLabel(Self.spoken(state.elapsedSeconds))
                }
            }
        }
        .monospacedDigit()
        .multilineTextAlignment(.trailing)
        .lineLimit(1)
        .minimumScaleFactor(0.6)
    }

    static func format(_ seconds: Int) -> String {
        let safe = max(0, seconds)
        let hours = safe / 3600
        let minutes = (safe % 3600) / 60
        let remainder = safe % 60
        return hours > 0
            ? String(format: "%d:%02d:%02d", hours, minutes, remainder)
            : String(format: "%d:%02d", minutes, remainder)
    }

    static func spoken(_ seconds: Int) -> String {
        let formatter = DateComponentsFormatter()
        formatter.allowedUnits = [.hour, .minute, .second]
        formatter.unitsStyle = .full
        return formatter.string(from: TimeInterval(max(0, seconds))) ?? format(seconds)
    }
}

private struct StaleIcon: View {
    var body: some View {
        Image(systemName: "clock.badge.exclamationmark")
            .accessibilityLabel("Play timer out of date")
    }
}

private struct CoverView: View {
    let cover: Data?
    let size: CGFloat

    var body: some View {
        Group {
            if let cover, let image = UIImage(data: cover) {
                Image(uiImage: image)
                    .resizable()
                    .scaledToFill()
            } else {
                ZStack {
                    Palette.forest
                    Image(systemName: "dice.fill")
                        .font(.system(size: size * 0.5))
                        .foregroundStyle(Palette.gold)
                }
            }
        }
        .frame(width: size, height: size)
        .clipShape(RoundedRectangle(cornerRadius: size * 0.22, style: .continuous))
        .accessibilityHidden(true)
    }
}
