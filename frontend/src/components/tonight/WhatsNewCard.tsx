import { useId, useState } from "react"
import { Link } from "react-router-dom"

import { APP_PATHS } from "../../routes"
import { markWhatsNewSeen, unseenRelease } from "../../whats-new"

const SHOWN = 3

// Once after each app update, at the top of Tonight: the first few changes, with the full list in Settings.
function WhatsNewCard() {
  const headingId = useId()
  const [release, setRelease] = useState(() => unseenRelease())
  if (release === null) return null

  return (
    <aside className="whats-new-card" aria-labelledby={headingId}>
      <h2 id={headingId}>What’s new in {release.version}</h2>
      <ul>
        {release.items.slice(0, SHOWN).map((item) => <li key={item}>{item}</li>)}
      </ul>
      <div className="whats-new-card-actions">
        <Link to={APP_PATHS.settingsWhatsNew} onClick={() => markWhatsNewSeen()}>See everything</Link>
        <button type="button" onClick={() => { markWhatsNewSeen(); setRelease(null) }}>Got it</button>
      </div>
    </aside>
  )
}

export default WhatsNewCard
