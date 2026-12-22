import { useEffect, useState } from "react"
import { Link } from "react-router-dom"

import { getPlayers, type Player } from "../../api/client"
import { orderPlayers } from "../../insights-format"
import { FROM_APP, playerPath } from "../../routes"
import SavedCopyNotice from "../offline/SavedCopyNotice"
import PlayerAvatar from "../ui/PlayerAvatar"
import Skeleton from "../ui/Skeleton"

type Props = {
  profilePlayerId: number | null
  onBack: () => void
}

type Loaded = { attempt: number; players: Player[] | null }

// Everyone who has played at your table, you first. Each opens their stats.
function AllPlayers({ profilePlayerId, onBack }: Props) {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    getPlayers().then(
      (players) => { if (active) setLoaded({ attempt, players }) },
      (err: unknown) => {
        console.error(err)
        if (active) setLoaded({ attempt, players: null })
      },
    )
    return () => { active = false }
  }, [attempt])

  const current = loaded?.attempt === attempt ? loaded : null
  const players = current?.players ? orderPlayers(current.players, profilePlayerId) : null

  return (
    <section className="screen insights-screen all-players" aria-labelledby="all-players-title">
      <button type="button" className="player-profile-back" onClick={onBack}>← Back</button>
      <header className="player-profile-heading">
        <p className="eyebrow">Stats</p>
        <h1 id="all-players-title">All players</h1>
      </header>

      <SavedCopyNotice names={["players"]} what="your players" />

      {current === null && <Skeleton rows={4} label="Loading your players" />}

      {current !== null && players === null && (
        <div className="plays-state" role="alert">
          <p>Couldn't load your players.</p>
          <button type="button" className="secondary-button" onClick={() => setAttempt((value) => value + 1)}>Retry</button>
        </div>
      )}

      {players !== null && players.length === 0 && (
        <article className="stats-empty-card">
          <span aria-hidden="true">◌</span>
          <h2>No players yet</h2>
          <p>Log a play with the people you played with and they will appear here.</p>
        </article>
      )}

      {players !== null && players.length > 0 && (
        <ul className="all-players-list">
          {players.map((player) => {
            const isYou = player.id === profilePlayerId
            return (
              <li key={player.id}>
                <Link
                  className="all-players-row"
                  to={playerPath(player.id)}
                  state={FROM_APP}
                  aria-label={`${player.name}${isYou ? ", you" : ""}. See stats`}
                >
                  <PlayerAvatar name={player.name} variant={player.avatar_key} className="all-players-avatar" />
                  <span className="all-players-name">{player.name}</span>
                  {isYou && <span className="player-you-tag" aria-hidden="true">You</span>}
                  <span className="player-row-chevron" aria-hidden="true">›</span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

export default AllPlayers
