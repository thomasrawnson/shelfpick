import { Capacitor } from "@capacitor/core"
import { useEffect, useId, useState } from "react"
import { Link } from "react-router-dom"

import { dismissAnnouncement, fetchAnnouncement, isDismissed, isForThisApp, type Announcement } from "../../announcement"
import { APP_STORE_URL, GOOGLE_PLAY_URL } from "../../store-links"

const ICONS = {
  news: "M4 10v4h3l7 4V6L7 10ZM17.5 9a4 4 0 0 1 0 6M8 14.5l1 4.5h2.5",
  update: "M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 20h14",
  service: "M12 4 3 19.5h18ZM12 10v4.5M12 17h.01",
} as const

const platform = Capacitor.getPlatform()

// Kept between visits to Tonight so the card does not arrive late each time the tab opens.
let latest: Announcement | null = null

function AnnouncementCard() {
  const headingId = useId()
  const [item, setItem] = useState(latest)
  const [dismissedId, setDismissedId] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    const check = () => {
      if (document.hidden) return
      void fetchAnnouncement(Capacitor.isNativePlatform()).then(next => {
        latest = next
        if (active) setItem(next)
      }).catch(() => { /* A message is optional; keep what is there. */ })
    }
    check()
    // Phones keep the app open for days, so look again whenever it comes back.
    document.addEventListener("visibilitychange", check)
    return () => {
      active = false
      document.removeEventListener("visibilitychange", check)
    }
  }, [])

  if (!item || item.id === dismissedId || isDismissed(item.id) || !isForThisApp(item, platform)) return null

  const { id, kind, title, message, link } = item
  function dismiss() {
    dismissAnnouncement(id)
    setDismissedId(id)
  }

  return (
    <section className="announcement-card" data-kind={kind} aria-labelledby={headingId}>
      <div className="announcement-row">
        <svg className="announcement-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={ICONS[kind]} /></svg>
        <div className="announcement-text">
          <h2 id={headingId}>{title}</h2>
          <p>{message}</p>
          {link && <Link to={link.path} onClick={dismiss}>{link.label}</Link>}
          {kind === "update" && (
            <a href={platform === "android" ? GOOGLE_PLAY_URL : APP_STORE_URL} target="_blank" rel="noopener noreferrer">
              Update ShelfPick
              <span className="sr-only"> (opens {platform === "android" ? "Google Play" : "the App Store"})</span>
            </a>
          )}
        </div>
        <button type="button" aria-label="Dismiss message" onClick={dismiss}>
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m7 7 10 10M17 7 7 17" /></svg>
        </button>
      </div>
    </section>
  )
}

export default AnnouncementCard
