import { createDeviceStore, type KeyValueStore } from "./offline/store"
import { savedSessionUser } from "./offline/session-user"

// The place a new play starts with when its game has no earlier place. It lives on this device only,
// one value per account, and reaches our server only as part of a play the person saves.
export const HOME_PLACE_MAX_LENGTH = 200

export function homePlaceKey(userId: number): string {
  return `shelfpick.home-place.${userId}`
}

export async function readHomePlace(userId: number, store: KeyValueStore = createDeviceStore()): Promise<string> {
  try {
    return (await store.get(homePlaceKey(userId)))?.trim() ?? ""
  } catch {
    return ""
  }
}

export async function writeHomePlace(userId: number, value: string, store: KeyValueStore = createDeviceStore()): Promise<string> {
  const place = value.trim().slice(0, HOME_PLACE_MAX_LENGTH).trim()
  if (place) await store.set(homePlaceKey(userId), place)
  else await store.remove(homePlaceKey(userId))
  return place
}

export async function clearHomePlace(userId: number, store: KeyValueStore = createDeviceStore()): Promise<void> {
  try { await store.remove(homePlaceKey(userId)) } catch { /* storage unavailable */ }
}

export async function currentHomePlace(store: KeyValueStore = createDeviceStore()): Promise<string> {
  const user = savedSessionUser()
  return user ? readHomePlace(user.id, store) : ""
}

export function initialPlace(gameLastPlace: string | null | undefined, homePlace: string): string {
  return gameLastPlace?.trim() || homePlace.trim()
}
