import { App } from "@capacitor/app"
import { Capacitor } from "@capacitor/core"

type BackDeps = {
  hasOverlay: () => boolean
  closeOverlay: () => void
  goBack: () => void
  exit: () => void
}

// Android Back, in order: close an open sheet or menu, then step back through the app's history, and only
// when there is nowhere left to go, leave the app. Without this the system closes the app on the first press.
export function createBackHandler({ hasOverlay, closeOverlay, goBack, exit }: BackDeps) {
  return ({ canGoBack }: { canGoBack: boolean }) => {
    if (hasOverlay()) closeOverlay()
    else if (canGoBack) goBack()
    else exit()
  }
}

// Sheets and menus already close on Escape, so Back sends them the same key.
const overlay = '[role="dialog"], [aria-modal="true"], [role="menu"]'

export function startNativeBack() {
  if (Capacitor.getPlatform() !== "android") return
  const handle = createBackHandler({
    hasOverlay: () => document.querySelector(overlay) !== null,
    closeOverlay: () => (document.activeElement ?? document).dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    ),
    goBack: () => window.history.back(),
    exit: () => { void App.exitApp() },
  })
  void App.addListener("backButton", handle)
}
