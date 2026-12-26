import { useEffect, useId, useRef, useState } from "react"
import { Link } from "react-router-dom"

import { Analytics } from "../../analytics"
import { APP_PATHS } from "../../routes"
import { markWhatsNewSeen, unseenRelease } from "../../whats-new"

function WhatsNewDialog() {
  const headingId = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  // Leave the first-launch privacy choice uninterrupted, whichever answer the user selects.
  const [release, setRelease] = useState(() => Analytics.hasChoice() ? unseenRelease() : null)

  useEffect(() => {
    const element = dialog.current
    if (!element) return
    element.showModal()
    return () => element.close()
  }, [release])

  if (!release) return null

  function dismiss() {
    markWhatsNewSeen()
    setRelease(null)
  }

  return (
    <dialog
      ref={dialog}
      className="whats-new-dialog"
      aria-modal="true"
      aria-labelledby={headingId}
      onCancel={dismiss}
      onKeyDown={event => {
        // Android Back also sends an Escape keydown.
        if (event.key === "Escape") {
          event.preventDefault()
          dismiss()
        }
      }}
    >
      <h2 id={headingId}>What’s new in {release.version}</h2>
      <ul>
        {release.items.slice(0, 3).map(item => <li key={item}>{item}</li>)}
      </ul>
      <button type="button" className="primary-button" onClick={dismiss}>Got it</button>
      <Link to={APP_PATHS.settingsWhatsNew} onClick={dismiss}>See everything</Link>
    </dialog>
  )
}

export default WhatsNewDialog
