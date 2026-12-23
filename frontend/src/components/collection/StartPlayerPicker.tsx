import { useEffect, useId, useRef, useState } from "react"
import { pickStartPlayer, shuffleSequence, type StartPlayerMark } from "../../start-player"

const STEPS = 9
const FIRST_DELAY = 50
const LAST_DELAY = 190

type Props = {
  names: string[]
  value: StartPlayerMark | null
  onChange: (next: StartPlayerMark | null) => void
  onHighlight?: (index: number | null) => void
}

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
}

// "Goes first" label for the chosen player's row.
export function GoesFirstMark() {
  return <span className="goes-first-mark">Goes first</span>
}

export function StartPlayerPicker({ names, value, onChange, onHighlight }: Props) {
  const hintId = useId()
  const [animating, setAnimating] = useState(false)
  const timer = useRef<number | null>(null)
  const highlight = useRef(onHighlight)
  useEffect(() => { highlight.current = onHighlight })
  const named = names.filter((name) => name.trim() !== "").length

  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    highlight.current?.(null)
  }, [])

  function pick() {
    const chosen = pickStartPlayer(names)
    if (chosen === null || animating) return
    const finish = () => {
      timer.current = null
      highlight.current?.(null)
      setAnimating(false)
      onChange({ index: chosen, name: names[chosen] })
    }
    if (prefersReducedMotion()) { finish(); return }
    const sequence = shuffleSequence(names, chosen, STEPS)
    setAnimating(true)
    const step = (position: number) => {
      highlight.current?.(sequence[position])
      if (position === sequence.length - 1) { timer.current = window.setTimeout(finish, LAST_DELAY); return }
      const progress = position / (sequence.length - 1)
      timer.current = window.setTimeout(() => step(position + 1), FIRST_DELAY + (LAST_DELAY - FIRST_DELAY) * progress * progress)
    }
    step(0)
  }

  return (
    <>
      <button
        type="button"
        className="play-tool"
        aria-label={value ? undefined : "Pick start player"}
        disabled={named < 2 || animating}
        data-animating={animating ? "true" : undefined}
        aria-describedby={named < 2 ? hintId : undefined}
        onClick={pick}
      >
        <svg className="play-tool-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <rect x="4" y="4" width="16" height="16" rx="3.5" />
          <path className="play-tool-pips" d="M8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01" />
        </svg>
        {value ? "Pick again" : "Start player"}
      </button>
      {named < 2 && <p id={hintId} className="play-tool-note">Name two or more players to pick who goes first.</p>}
      <span className="sr-only" role="status">{value && !animating ? `${value.name.trim()} goes first.` : ""}</span>
    </>
  )
}
