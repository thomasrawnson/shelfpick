import { useId } from "react"
import { Link } from "react-router-dom"

import type { AvatarId } from "../../avatar-catalog"
import { listNames, type PlaySummary } from "../../play-results"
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

const BADGES = { top: "All-time best", personal: "Personal best" } as const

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

// The result of the play just saved: who won, the game's all-time best, every place and score with
// each player's own best, and this group's record from its second play.
function PlayResultSummary({ summary, offline, avatarFor }: Props) {
  const groupId = useId()
  const shared = summary.outcomeType === "cooperative" || summary.outcomeType === "solo"
  const { allTimeBest, group } = summary
  return (
    <section className="play-result" aria-label="Result">
      <p className="play-result-headline">{summary.headline}</p>

      {allTimeBest && (
        <dl className="play-result-best">
          <dt>{allTimeBest.isNew ? "New all-time best" : "All-time best"}</dt>
          <dd>
            <strong>{score(allTimeBest.score)}</strong>
            <span>{listNames(allTimeBest.names)}</span>
            {allTimeBest.previous && (
              <span className="play-result-beaten">previously {score(allTimeBest.previous.score)} by {listNames(allTimeBest.previous.names)}</span>
            )}
          </dd>
        </dl>
      )}

      <ol className="play-result-rows">
        {summary.rows.map((row, index) => {
          // Co-op and solo results are the headline, and first place already says who won, so Won is
          // only for rows without places. A tie for first shows Tied, never Won.
          const mark = shared ? null : row.outcome === "draw" ? "Tied" : row.outcome === "win" && row.place === null ? "Won" : null
          return (
          <li className="play-result-row" key={`${row.name}-${index}`}>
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
              {(row.team || mark || row.badge || row.best !== null) && (
                <span className="play-result-meta">
                  {row.team && <span>{row.team}</span>}
                  {mark === "Won" && <span className="won"><CheckMark />Won</span>}
                  {mark === "Tied" && <span className="won">Tied</span>}
                  {row.badge
                    ? <span className="play-result-badge">{BADGES[row.badge]}</span>
                    : row.best !== null && <span>Best {score(row.best)}</span>}
                </span>
              )}
            </span>
            <span className="play-result-score"><span className="sr-only">Score </span>{score(row.score)}</span>
          </li>
          )
        })}
        {summary.automaScore !== null && (
          <li className="play-result-row">
            <span className="play-result-place" />
            <PlayerAvatar name="Automa" variant="dice" className="play-result-avatar" />
            <span className="play-result-who"><span className="play-result-name">Automa</span></span>
            <span className="play-result-score"><span className="sr-only">Score </span>{score(summary.automaScore)}</span>
          </li>
        )}
      </ol>

      {group && (
        <section className="play-result-group" aria-labelledby={groupId}>
          <div className="play-result-group-head">
            <h3 id={groupId} className="section-label">This group</h3>
            <span>{group.plays} plays</span>
          </div>
          <table className="play-result-table">
            <thead>
              <tr>
                <th scope="col">Player</th>
                <th scope="col">Wins</th>
                <th scope="col"><abbr title="Average">Avg</abbr></th>
              </tr>
            </thead>
            <tbody>
              {group.players.map((player, index) => (
                <tr key={`${player.name}-${index}`}>
                  <th scope="row">{player.name}</th>
                  <td>{player.wins}</td>
                  <td>{score(player.average)}</td>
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
