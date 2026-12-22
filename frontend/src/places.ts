import type { Place } from "./api/client"

// Saved places (SP-PLAYERS-PLACES-01). The server keeps them per account, adds one whenever a play is
// saved with a location, and marks at most one as home. These rules order, match and choose them.
export const PLACE_NAME_MAX_LENGTH = 200

function placeKey(name: string): string {
  return name.trim().toLocaleLowerCase().replace(/\s+/g, " ")
}

export function samePlaceName(a: string, b: string): boolean {
  return placeKey(a) === placeKey(b)
}

function usedAt(place: Place): number {
  const time = place.last_used_at === null ? Number.NaN : Date.parse(place.last_used_at)
  return Number.isNaN(time) ? -Infinity : time
}

// Home first, then the most recently used, then places never used, A to Z.
export function orderPlaces(places: Place[]): Place[] {
  return [...places].sort((a, b) =>
    Number(b.is_home) - Number(a.is_home)
    || usedAt(b) - usedAt(a)
    || a.name.localeCompare(b.name))
}

export function homePlace(places: Place[]): Place | null {
  return places.find((place) => place.is_home) ?? null
}

// A new play starts where its game was last played, else at the home place, else nowhere.
export function initialPlace(gameLastPlace: string | null | undefined, home: string | null | undefined): string {
  return gameLastPlace?.trim() || home?.trim() || ""
}

// What the location picker offers. With nothing typed: every place. While typing: the places whose
// name contains the text, and the text itself as a new place unless a place already has that name.
export function placeChoices(places: Place[], typed: string): { places: Place[]; add: string | null } {
  const query = placeKey(typed)
  if (query === "") return { places: orderPlaces(places), add: null }
  const matches = orderPlaces(places).filter((place) => placeKey(place.name).includes(query))
  const exists = places.some((place) => placeKey(place.name) === query)
  return { places: matches, add: exists ? null : typed.trim().slice(0, PLACE_NAME_MAX_LENGTH).trim() }
}

// The list after the server returns a new or changed place. Only one place can be home.
export function withPlace(places: Place[], changed: Place): Place[] {
  const others = places.filter((place) => place.id !== changed.id)
    .map((place) => (changed.is_home && place.is_home ? { ...place, is_home: false } : place))
  return orderPlaces([...others, changed])
}

// The value on the Settings row.
export function placesSummary(places: Place[]): string {
  const home = homePlace(places)
  if (home) return home.name
  if (places.length === 0) return "None yet"
  return places.length === 1 ? "1 place" : `${places.length} places`
}

export function placePlaysLabel(count: number): string {
  if (count === 0) return "No plays yet"
  return count === 1 ? "1 play" : `${count} plays`
}
