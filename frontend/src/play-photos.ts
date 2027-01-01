import { Capacitor } from "@capacitor/core"
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem"

import type { GamePlay } from "./api/client"

// One optional photo per play, kept in the app's private storage on this device. It is never sent to
// ShelfPick, so it does not appear on the website or on another device.
//
// A photo is filed under the play's server id, or under its client_id while the play waits to sync.
// Each file holds a data URL, which an <img> can show as it is.

const LONGEST_SIDE = 1600
const JPEG_QUALITY = 0.82

// Only the phone apps: a browser can clear its storage at any time.
export function canKeepPhotos(): boolean {
  return Capacitor.isNativePlatform()
}

export function photoKey(play: Pick<GamePlay, "id" | "pending" | "client_id">): string {
  return play.pending && play.client_id ? play.client_id : String(play.id)
}

export function fitWithin(width: number, height: number, longest: number): { width: number; height: number } {
  const scale = Math.min(1, longest / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

function folder(userId: number): string {
  return `play-photos/${userId}`
}

function photoFile(userId: number, key: string) {
  return { path: `${folder(userId)}/${key}.txt`, directory: Directory.Library }
}

// A smaller JPEG of the chosen picture. Drawing it again also leaves out the place and camera details
// a phone stores inside its photos.
export async function preparePhoto(file: Blob): Promise<string> {
  const source = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = source
    await image.decode()
    const size = fitWithin(image.naturalWidth, image.naturalHeight, LONGEST_SIDE)
    const canvas = document.createElement("canvas")
    canvas.width = size.width
    canvas.height = size.height
    const context = canvas.getContext("2d")
    if (!context) throw new Error("No canvas to draw the photo on.")
    context.drawImage(image, 0, 0, size.width, size.height)
    return canvas.toDataURL("image/jpeg", JPEG_QUALITY)
  } finally {
    URL.revokeObjectURL(source)
  }
}

async function hasPhoto(userId: number, key: string): Promise<boolean> {
  try {
    await Filesystem.stat(photoFile(userId, key))
    return true
  } catch {
    return false
  }
}

export async function readPlayPhoto(userId: number, key: string): Promise<string | null> {
  if (!canKeepPhotos() || !(await hasPhoto(userId, key))) return null
  const { data } = await Filesystem.readFile({ ...photoFile(userId, key), encoding: Encoding.UTF8 })
  return typeof data === "string" ? data : data.text()
}

export async function savePlayPhoto(userId: number, key: string, photo: string): Promise<void> {
  await Filesystem.writeFile({ ...photoFile(userId, key), data: photo, encoding: Encoding.UTF8, recursive: true })
}

export async function removePlayPhoto(userId: number, key: string): Promise<void> {
  if (!canKeepPhotos() || !(await hasPhoto(userId, key))) return
  await Filesystem.deleteFile(photoFile(userId, key))
}

// A play logged offline has reached the server: file its photo under the id it now has.
export async function moveSyncedPhoto(userId: number, clientId: string, playId: number): Promise<void> {
  if (!canKeepPhotos() || !(await hasPhoto(userId, clientId))) return
  const from = photoFile(userId, clientId)
  const to = photoFile(userId, String(playId))
  await Filesystem.rename({ from: from.path, to: to.path, directory: from.directory, toDirectory: to.directory })
}

// Account deletion: the photos go with the account.
export async function clearPlayPhotos(userId: number): Promise<void> {
  if (!canKeepPhotos()) return
  try {
    await Filesystem.rmdir({ path: folder(userId), directory: Directory.Library, recursive: true })
  } catch {
    // No photo was ever kept for this account.
  }
}
