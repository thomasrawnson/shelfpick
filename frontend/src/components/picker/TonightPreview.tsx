import { useEffect, useState } from "react"
import { getPickerPreview, type PickerPreview } from "../../api/client"
import ResilientGameArtwork from "../ResilientGameArtwork"

type Props = {
  query: string
  hasPlayers: boolean
}

// Only show an answer for the current filter combination. A slow request
// must never overwrite the next one, even if the transport ignores abort.
export default function TonightPreview({ query, hasPlayers }: Props) {
  const [answer, setAnswer] = useState<{ query: string; data: PickerPreview | null }>()
  useEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      try {
        const data = await getPickerPreview(query, controller.signal)
        if (!controller.signal.aborted) setAnswer({ query, data })
      } catch {
        if (!controller.signal.aborted) setAnswer({ query, data: null })
      }
    }, 180)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [query])

  const data = answer?.query === query ? answer.data : undefined
  const covers = data === undefined ? answer?.data?.covers ?? [] : data?.covers ?? []
  const count = data?.count ?? 0
  const label = !hasPlayers ? "Pick your group size"
    : data === undefined ? "Checking your shelf…"
    : data === null ? "Match count unavailable"
    : count === 0 ? "No games fit these filters"
    : count === 1 ? "1 game fits" : `${count} games fit`

  return (
    <div className="tonight-preview" aria-live="polite" aria-atomic="true">
      <div className="tonight-stack" data-loading={data === undefined} aria-hidden="true">
        {covers.length > 0 ? covers.map(({ name, url }) => (
          <div className="tonight-box" key={url + name}>
            <ResilientGameArtwork src={url} alt="" gameName={name} />
          </div>
        )) : (
          <svg viewBox="0 0 104 76" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round">
            <g transform="rotate(-14 30 36)">
              <rect x="6" y="9" width="48" height="48" rx="9" />
              <circle cx="19" cy="22" r="2" /><circle cx="41" cy="22" r="2" />
              <circle cx="19" cy="44" r="2" /><circle cx="41" cy="44" r="2" />
            </g>
            <g transform="rotate(12 72 44)">
              <rect x="48" y="20" width="48" height="48" rx="9" fill="var(--color-bg)" />
              <circle cx="61" cy="33" r="2" /><circle cx="72" cy="44" r="2" /><circle cx="83" cy="55" r="2" />
            </g>
          </svg>
        )}
      </div>
      <p>{label}</p>
    </div>
  )
}
