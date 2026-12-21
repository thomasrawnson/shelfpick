import ActivityKit
import SwiftUI
import WidgetKit

private enum Palette {
    static let forest = Color(red: 0x31 / 255, green: 0x5C / 255, blue: 0x48 / 255)
    static let darkForest = Color(red: 0x95 / 255, green: 0xDC / 255, blue: 0xAF / 255)
    static let gold = Color(red: 0xC2 / 255, green: 0x8B / 255, blue: 0x37 / 255)
    static let darkGold = Color(red: 0xD9 / 255, green: 0xB6 / 255, blue: 0x75 / 255)
    static let darkCanvas = Color(red: 0x10 / 255, green: 0x29 / 255, blue: 0x1F / 255)
}

struct PlayTimerLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: PlayTimerAttributes.self) { context in
            LockScreenView(attributes: context.attributes, state: context.state)
                .activityBackgroundTint(Palette.darkCanvas)
                .activitySystemActionForegroundColor(Palette.darkForest)
        } dynamicIsland: { context in
            let state = context.state
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    CoverView(cover: context.attributes.cover, size: 44)
                        .padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    ElapsedText(state: state)
                        .font(.title2.weight(.semibold))
                        .foregroundStyle(state.status == .paused ? Palette.darkGold : .white)
                        .padding(.trailing, 4)
                }
                DynamicIslandExpandedRegion(.center) {
                    Text(context.attributes.gameName)
                        .font(.headline)
                        .lineLimit(1)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    DetailLine(state: state)
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                }
            } compactLeading: {
                CoverView(cover: context.attributes.cover, size: 24)
            } compactTrailing: {
                ElapsedText(state: state)
                    .font(.callout.weight(.semibold))
                    .foregroundStyle(state.status == .paused ? Palette.darkGold : Palette.darkForest)
                    .frame(maxWidth: 52)
            } minimal: {
                Image(systemName: state.status == .paused ? "pause.fill" : "timer")
                    .foregroundStyle(state.status == .paused ? Palette.darkGold : Palette.darkForest)
                    .accessibilityLabel(state.status == .paused ? "Play timer paused" : "Play timer running")
            }
            .keylineTint(Palette.darkForest)
        }
    }
}

private struct LockScreenView: View {
    let attributes: PlayTimerAttributes
    let state: PlayTimerAttributes.ContentState

    var body: some View {
        HStack(spacing: 14) {
            CoverView(cover: attributes.cover, size: 52)
            VStack(alignment: .leading, spacing: 2) {
                Text(attributes.gameName)
                    .font(.headline)
                    .foregroundStyle(.white)
                    .lineLimit(2)
                DetailLine(state: state)
                    .font(.subheadline)
                    .foregroundStyle(Color.white.opacity(0.75))
            }
            Spacer(minLength: 8)
            ElapsedText(state: state)
                .font(.title.weight(.semibold))
                .foregroundStyle(state.status == .paused ? Palette.darkGold : Palette.darkForest)
        }
        .padding(16)
    }
}

/// Counts up by itself while running (iOS draws it; the app does not need to
/// run), and holds the played time while paused.
private struct ElapsedText: View {
    let state: PlayTimerAttributes.ContentState

    var body: some View {
        Group {
            switch state.status {
            case .running:
                Text(timerInterval: state.countFrom...state.countFrom.addingTimeInterval(24 * 3600), countsDown: false)
            case .paused:
                Text(Self.format(state.elapsedSeconds))
            }
        }
        .monospacedDigit()
        .multilineTextAlignment(.trailing)
        .lineLimit(1)
        .minimumScaleFactor(0.7)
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
}

private struct DetailLine: View {
    let state: PlayTimerAttributes.ContentState

    var body: some View {
        let players = state.playerCount == 1 ? "1 player" : "\(state.playerCount) players"
        Text(state.status == .paused ? "Paused · \(players)" : players)
            .lineLimit(1)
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
