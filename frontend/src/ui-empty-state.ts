import type {
  PickerNoMatchGuidance,
} from "./api/client"


export type HistoryState =
  | "none"
  | "ready"


export function collectionEmptyKind(
  totalGames: number,
): "empty" | "no_matches" {
  return totalGames === 0
    ? "empty"
    : "no_matches"
}


export function pickerEmptyKind(
  guidance: PickerNoMatchGuidance | null,
): "empty" | "no_matches" {
  return guidance?.owned_game_count === 0
    ? "empty"
    : "no_matches"
}


// The Picker's line when owned games exist but none fits. Two sentences, so the next step reads clearly.
export function pickerNoMatchMessage(
  playerCount: number,
): string {
  const players = `${playerCount} ${playerCount === 1 ? "player" : "players"}`
  return `No owned game fits every choice for ${players}. Adjust your choices or relax a limit below.`
}


export function insightHistoryState(
  totalPlays: number,
): HistoryState {
  if (totalPlays === 0) {
    return "none"
  }

  return "ready"
}
