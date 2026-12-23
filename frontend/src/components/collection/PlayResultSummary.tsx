import { useId } from "react"
import { Link } from "react-router-dom"

import type { AvatarId } from "../../avatar-catalog"
import type { PlaySummary } from "../../play-results"
import { playerStatsLabel } from "../../insights-format"
import { FROM_APP, playerPath } from "../../routes"
import { formatNumber } from "../../scoresheets/math-input"
import PlayerAvatar from "../ui/PlayerAvatar"

type Props = {
  summary: PlaySummary
  // Saved on this device only: there are no bests until it syncs.
  offline: boolean
  avatarFor: (name: string) => AvatarId | undefined
}

const BADGES = { top: "Top score", personal: "Personal best" } as const

function score(value: number | null) {
  return value === null ? "—" : formatNumber(value)
}

function CheckMark() {
  return (
    <svg className="won-check" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  )
}

// The result of the play just saved: who won, every place and score, new bests, and this group's record.
function PlayResultSummary({ summary, offline, avatarFor }: Props) {
  const groupId = useId()
  const shared = summary.outcomeType === "cooperative" || summary.outcomeType === "solo"
  const { group } = summary
  return (
    <section className="play-result" aria-label="Result">
      <p className="play-result-headline">{summary.headline}</p>

      <ol className="play-result-rows">
        {summary.rows.map((row, index) => {
          // Co-op and solo results are the headline; a tie for first shows Tied, never Won.
          const mark = shared ? null : row.outcome === "win" ? "Won" : row.outcome === "draw" ? "Tied" : null
          return (
          <li className={mark ? "play-result-row winner" : "play-result-row"} key={`${row.name}-${index}`}>
            <span className="play-result-place">
              {row.place !== null && <><span className="sr-only">Place </span>{row.place}</>}
            </span>
            <PlayerAvatar name={row.name} variant={avatarFor(row.name)} className="play-result-avatar" />
            <span className="play-result-who">
              {row.playerId === null
                ? <span className="play-result-name">{row.name}</span>
                : (
                  <Link className="play-result-name play-result-player-link" to={playerPath(row.playerId)} state={FROM_APP}
                    aria-label={playerStatsLabel(row.name)}>
                    {row.name}
                  </Link>
                )}
              {(row.team || mark || row.badge) && (
                <span className="play-result-meta">
                  {row.team && <span>{row.team}</span>}
                  {mark === "Won" && <span className="won"><CheckMark />Won</span>}
                  {mark === "Tied" && <span className="won">Tied</span>}
                  {row.badge && <span className="play-result-badge">{BADGES[row.badge]}</span>}
                </span>
              )}
            </span>
            <span className="play-result-score"><span className="sr-only">Score </span>{score(row.score)}</span>
          </li>
          )
        })}
      </ol>

      {group && (
        <section className="play-result-group" aria-labelledby={groupId}>
          <div className="play-result-group-head">
            <h3 id={groupId} className="section-label">This group</h3>
            <span>{group.plays === 1 ? "1 play" : `${group.plays} plays`}</span>
          </div>
          <table className="play-result-table">
            <thead>
              <tr>
                <th scope="col">Player</th>
                <th scope="col">Wins</th>
                <th scope="col"><abbr title="Average">Avg</abbr></th>
                <th scope="col">Best</th>
              </tr>
            </thead>
            <tbody>
              {group.players.map((player, index) => (
                <tr key={`${player.name}-${index}`}>
                  <th scope="row">{player.name}</th>
                  <td>{player.wins}</td>
                  <td>{score(player.average)}</td>
                  <td>{score(player.best)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {offline && <p className="play-saved-note">Stats appear once this play syncs.</p>}
    </section>
  )
}

export default PlayResultSummary
