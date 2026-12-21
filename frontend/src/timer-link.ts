import { App } from "@capacitor/app"
import { Capacitor } from "@capacitor/core"
import { APP_PATHS } from "./routes"

// Tapping the play timer on the Lock Screen or in the Dynamic Island opens
// shelfpick://timer. The link only names the screen; it carries no data.

export function pathForAppLink(url: string): string | null {
  let parsed: URL
  try { parsed = new URL(url) }
  catch { return null }
  if (parsed.protocol !== "shelfpick:") return null
  // "shelfpick://timer" puts "timer" in the host; accept "shelfpick:timer" too.
  const target = parsed.host || parsed.pathname.replace(/^\/+/, "")
  return target === "timer" ? APP_PATHS.liveTimer : null
}

export type AppLinkDeps = {
  isIOS: () => boolean
  launchUrl: () => Promise<string | null>
  onOpen: (listener: (url: string) => void) => () => void
  // iOS reports the launch link for the whole run, so it is followed once,
  // by whichever listener is current when it arrives.
  launch: { handled: boolean; open: ((path: string) => void) | null }
}

// Calls `open` for a link that started the app and for links that arrive
// while it runs. Returns a function that stops listening, so callers can
// listen again (for example with a new navigate function) safely.
export function listenForAppLinks(deps: AppLinkDeps, open: (path: string) => void): () => void {
  if (!deps.isIOS()) return () => {}
  deps.launch.open = open
  if (!deps.launch.handled) {
    deps.launch.handled = true
    void deps.launchUrl().then(url => {
      const path = url ? pathForAppLink(url) : null
      if (path) deps.launch.open?.(path)
    }, () => {})
  }
  const stop = deps.onOpen(url => {
    const path = pathForAppLink(url)
    if (path) open(path)
  })
  return () => {
    if (deps.launch.open === open) deps.launch.open = null
    stop()
  }
}

export const nativeAppLinks: AppLinkDeps = {
  isIOS: () => Capacitor.getPlatform() === "ios",
  launchUrl: async () => (await App.getLaunchUrl())?.url ?? null,
  onOpen: listener => {
    const handle = App.addListener("appUrlOpen", event => listener(event.url))
    return () => { void handle.then(registered => registered.remove()) }
  },
  launch: { handled: false, open: null },
}
