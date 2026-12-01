import { useEffect, useState } from "react"
import { getYearRecap } from "../../api/client"
import { yearRecapBannerYear, yearRecapDismissKey } from "../../year-recap"

type Props = { onOpen: () => void }

function readDismissed(year: number): boolean {
  try { return localStorage.getItem(yearRecapDismissKey(year)) === "1" } catch { return false }
}

// Shown on Pick from 1 December to 31 January, only when the year has plays.
function YearRecapBanner({ onOpen }: Props) {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
  const year = yearRecapBannerYear(new Date(), timezone)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (year === null || readDismissed(year)) return
    let active = true
    void getYearRecap(year, timezone).then(recap => {
      if (active && recap.total_plays > 0) setVisible(true)
    }).catch(() => { /* A banner is optional; stay hidden on failure. */ })
    return () => { active = false }
  }, [year, timezone])

  if (year === null || !visible) return null

  function dismiss() {
    try { localStorage.setItem(yearRecapDismissKey(year as number), "1") } catch { /* Dismissal is best effort. */ }
    setVisible(false)
  }

  return (
    <aside className="year-recap-banner" aria-label={`${year} Year in Review`}>
      <p>Your {year} in games is ready</p>
      <button type="button" className="year-recap-banner-view" onClick={onOpen}>View</button>
      <button type="button" className="year-recap-banner-dismiss" aria-label="Dismiss" onClick={dismiss}>
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m7 7 10 10M17 7 7 17" /></svg>
      </button>
    </aside>
  )
}

export default YearRecapBanner
