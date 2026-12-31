import { APP_VERSION } from "./app-links"
import { safeReturnPath } from "./routes"

// One message at a time, read from public/announcement.json on the live website, so it can change
// without an app build. How to write and send one: docs/announcements.md.
const WEBSITE_URL = "https://board-game-picker-web.onrender.com"
const FILE = "/announcement.json"

export const ANNOUNCEMENT_DISMISSED_KEY = "shelfpick-announcement-dismissed"
export const TITLE_LIMIT = 40
export const MESSAGE_LIMIT = 120
export const LINK_LIMIT = 24

const KINDS = ["news", "update", "service"] as const
const PLATFORMS = ["ios", "android", "web"] as const
type Platform = typeof PLATFORMS[number]

export interface Announcement {
  id: string
  kind: typeof KINDS[number]
  title: string
  message: string
  // A screen in the app. Updates link to the store instead.
  link?: { label: string; path: string }
  // The last day it shows, in the reader's own time zone.
  until?: string
  platforms?: Platform[]
  // Only for app versions older than this one. Required for updates.
  beforeVersion?: string
}

type Store = Pick<Storage, "getItem" | "setItem">

const isText = (value: unknown, limit: number): value is string =>
  typeof value === "string" && value.trim() !== "" && value.length <= limit
const isVersion = (value: unknown): value is string => typeof value === "string" && /^\d+(\.\d+)*$/.test(value)
const isDay = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value))

// Null for no message, and for anything malformed: a bad file must never break Tonight.
export function parseAnnouncement(data: unknown): Announcement | null {
  if (typeof data !== "object" || data === null) return null
  const { id, kind, title, message, link, until, platforms, beforeVersion } = data as Record<string, unknown>
  if (!isText(id, 60) || !isText(title, TITLE_LIMIT) || !isText(message, MESSAGE_LIMIT)) return null
  if (!KINDS.includes(kind as Announcement["kind"])) return null
  if (until !== undefined && !isDay(until)) return null
  if (beforeVersion !== undefined ? !isVersion(beforeVersion) : kind === "update") return null
  if (platforms !== undefined
    && !(Array.isArray(platforms) && platforms.length > 0 && platforms.every(item => PLATFORMS.includes(item)))) return null
  if (link !== undefined) {
    const { label, path } = (link ?? {}) as Record<string, unknown>
    if (kind === "update" || !isText(label, LINK_LIMIT) || safeReturnPath(path) === null) return null
  }
  return data as Announcement
}

function isOlder(version: string, than: string): boolean {
  const [left, right] = [version, than].map(value => value.split(".").map(Number))
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const difference = (left[i] ?? 0) - (right[i] ?? 0)
    if (difference !== 0) return difference < 0
  }
  return false
}

export function isForThisApp(
  item: Announcement,
  platform: string,
  now = new Date(),
  version: string = APP_VERSION,
): boolean {
  // The website is always the newest version.
  if (item.kind === "update" && platform === "web") return false
  if (item.platforms && !item.platforms.includes(platform as Platform)) return false
  if (item.beforeVersion && !isOlder(version, item.beforeVersion)) return false
  if (!item.until) return true
  const [year, month, day] = item.until.split("-").map(Number)
  return now < new Date(year, month - 1, day + 1)
}

export function isDismissed(id: string, storage?: Store): boolean {
  try { return (storage ?? localStorage).getItem(ANNOUNCEMENT_DISMISSED_KEY) === id } catch { return true }
}

export function dismissAnnouncement(id: string, storage?: Store): void {
  try { (storage ?? localStorage).setItem(ANNOUNCEMENT_DISMISSED_KEY, id) } catch { /* Dismissal is best effort. */ }
}

// Plain fetch, not the API client: a website problem must not mark the API as unreachable.
export async function fetchAnnouncement(isNative: boolean): Promise<Announcement | null> {
  const response = await fetch(`${isNative ? WEBSITE_URL : ""}${FILE}`, { cache: "no-store" })
  if (!response.ok) throw new Error("No announcement file")
  return parseAnnouncement(await response.json())
}
