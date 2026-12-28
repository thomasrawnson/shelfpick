import { Capacitor } from "@capacitor/core"
import { Directory, Filesystem } from "@capacitor/filesystem"
import { Share } from "@capacitor/share"

// The Android app's web view has no share sheet and ignores downloads, so images there go through
// native plugins. The iPhone app and browsers use the web share sheet, with a download beside it.
const isAndroidApp = Capacitor.getPlatform() === "android"

export const CAN_DOWNLOAD_IMAGE = !isAndroidApp
export const SHARE_FAILED_MESSAGE = CAN_DOWNLOAD_IMAGE
  ? "Couldn't open sharing. Download the image instead."
  : "Couldn't open sharing. Try again."

export function canShareImage(file: File | null): file is File {
  if (!file) return false
  if (isAndroidApp) return true
  try {
    return typeof navigator.share === "function" && Boolean(navigator.canShare?.({ files: [file] }))
  } catch {
    return false
  }
}

export function isShareCancellation(error: unknown): boolean {
  if (error instanceof DOMException) return error.name === "AbortError"
  return error instanceof Error && error.message === "Share canceled"
}

function toBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(",")[1])
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

export async function shareImage(file: File, title: string): Promise<void> {
  if (!isAndroidApp) return navigator.share({ files: [file], title })
  const { uri } = await Filesystem.writeFile({ path: file.name, data: await toBase64(file), directory: Directory.Cache })
  await Share.share({ files: [uri], title })
}

export function downloadImage(url: string, fileName: string): void {
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = fileName
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
}
