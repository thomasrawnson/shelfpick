import { memo, useLayoutEffect, useMemo, useRef, useState } from "react"
import { Link } from "react-router-dom"

import type { GamePlay } from "../api/client"
import { playerStatsLabel, savedPlayerId } from "../insights-format"
import { namesThatFit, playLine } from "../plays-feed"
import { FROM_APP, playerPath } from "../routes"
import SettingsIcon from "./ui/SettingsIcon"

type Props = { play: GamePlay; gameName: string }

// The result and the players on one line. Names that don't fit are counted in "+N"; with very large text
// the line wraps instead (see .plays-people in shell.css), so nobody is hidden.
function PlayPeopleLine({ play, gameName }: Props) {
  const line = useMemo(() => playLine(play), [play])
  const names = [...line.leaders, ...line.others]
  const root = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState(names.length)
  const alwaysMore = line.unlisted.length > 0

  useLayoutEffect(() => {
    const element = root.current
    if (!element) return
    function measure() {
      if (!element) return
      const items = [...element.querySelectorAll<HTMLElement>("[data-name]")]
      if (items.length === 0) return
      if (getComputedStyle(element).flexWrap === "wrap") { setFit(items.length); return }
      const widths = items.map(item => item.getBoundingClientRect().width)
      const width = (selector: string) => element.querySelector(selector)?.getBoundingClientRect().width ?? 0
      setFit(namesThatFit(widths, element.clientWidth - width(".plays-result"), width(".plays-more"), alwaysMore))
    }
    measure()
    // The first name also changes size when the font arrives or the text size changes.
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    const first = element.querySelector("[data-name]")
    if (first) observer.observe(first)
    return () => observer.disconnect()
  }, [line, alwaysMore])

  if (names.length === 0 && !line.label) return null
  const hidden = [...names.slice(fit), ...line.unlisted]

  return (
    <div className="plays-people" ref={root}>
      {(line.trophy || line.label) && (
        <span className={line.trophy ? "plays-result is-win" : "plays-result"}>
          {line.trophy && <SettingsIcon name="trophy" />}
          {line.trophy && !line.label && <span className="sr-only">Won by </span>}
          {line.label}
        </span>
      )}
      {names.length > 0 && (
        <ul className="plays-names" aria-label={`Players in this ${gameName} play`}>
          {names.map((player, index) => {
            const leader = index < line.leaders.length
            const separator = index === 0 ? (line.label ? " · " : "") : leader ? ", " : " · "
            const playerId = savedPlayerId(player)
            return (
              <li
                key={player.id}
                data-name
                className={`${leader && !line.label ? "is-winner" : ""}${index >= fit ? " is-hidden" : ""}`}
              >
                {separator && <span aria-hidden="true">{separator}</span>}
                {playerId === null
                  ? <span className="plays-name">{player.name}</span>
                  : <Link className="plays-name plays-player-link" to={playerPath(playerId)} state={FROM_APP} aria-label={playerStatsLabel(player.name)}>{player.name}</Link>}
              </li>
            )
          })}
        </ul>
      )}
      <span className={hidden.length > 0 ? "plays-more" : "plays-more is-hidden"}>
        <span aria-hidden="true">+{hidden.length || names.length}</span>
        {hidden.length > 0 && <span className="sr-only">Also played: {hidden.map(player => player.name).join(", ")}</span>}
      </span>
    </div>
  )
}

export default memo(PlayPeopleLine)
