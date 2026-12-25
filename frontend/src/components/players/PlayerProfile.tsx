import { useEffect, useState } from "react"
import { Link } from "react-router-dom"

import { getPlayerStats, type PlayerStats } from "../../api/client"
import { countCopy, decidedWinRateCopy, winRateCopy } from "../../insights-format"
import { FROM_APP, playerPath } from "../../routes"
import ResilientGameArtwork from "../ResilientGameArtwork"
import LoadingMessage from "../ui/LoadingMessage"
import PlayerAvatar from "../ui/PlayerAvatar"

type Props = {
  playerId: number
  // The account owner's own player, labelled "You".
  profilePlayerId: number | null
  onBack: () => void
  onOpenGame: (bggId: number) => void
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" }).format(new Date(value))
}

const outcomeLabels = {
  win: "Win",
  loss: "Loss",
  draw: "Tied",
  unknown: "Not recorded",
} as const

type Loaded = { playerId: number; attempt: number; stats: PlayerStats | null; error: string }

function BackButton({ onBack }: { onBack: () => void }) {
  return <button type="button" className="player-profile-back" onClick={onBack}>← Back</button>
}

// One player's record: totals, every game they have played with their record at it, recent plays
// and the people they play with most. Opened from Stats, the Plays feed and play results.
function PlayerProfile({ playerId, profilePlayerId, onBack, onOpenGame }: Props) {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    getPlayerStats(playerId).then(
      (stats) => { if (active) setLoaded({ playerId, attempt, stats, error: "" }) },
      (err: unknown) => {
        console.error(err)
        if (active) setLoaded({ playerId, attempt, stats: null, error: "Couldn't load this player's stats." })
      },
    )
    return () => { active = false }
  }, [playerId, attempt])

  const current = loaded?.playerId === playerId && loaded.attempt === attempt ? loaded : null

  if (current === null) {
    return (
      <section className="screen insights-screen player-profile" aria-busy="true">
        <BackButton onBack={onBack} />
        <p className="eyebrow">Player profile</p>
        <h1>
          <LoadingMessage messages={["Pulling up their stats...", "Tallying their wins..."]} />
        </h1>
      </section>
    )
  }

  const { stats } = current
  if (!stats) {
    return (
      <section className="screen insights-screen player-profile">
        <BackButton onBack={onBack} />
        <p className="eyebrow">Player profile</p>
        <h1>Player stats</h1>
        <p className="error-message" role="alert">{current.error}</p>
        <button type="button" className="secondary-button" onClick={() => setAttempt((value) => value + 1)}>
          Retry
        </button>
      </section>
    )
  }

  const isYou = profilePlayerId !== null && stats.player.id === profilePlayerId

  return (
    <section className="screen insights-screen player-profile" aria-labelledby="player-profile-name">
      <BackButton onBack={onBack} />

      <header className="player-profile-header">
        <PlayerAvatar name={stats.player.name} variant={stats.player.avatar_key} className="player-profile-avatar" />
        <div className="player-profile-heading">
          <p className="eyebrow">Player profile</p>
          <h1 id="player-profile-name">
            {stats.player.name}
            {isYou && <span className="player-you-tag"><span className="sr-only">, </span>You</span>}
          </h1>
        </div>
      </header>

      {stats.total_plays > 0 && <div className="player-profile-stats">
        <article className="stat-card"><strong>{stats.total_plays}</strong><span>Plays</span></article>
        <article className="stat-card">
          <strong>{winRateCopy(stats.win_rate)}</strong>
          <span>Win rate</span>
          <small>
            {stats.decided_plays > 0
              ? `${stats.decided_plays} decided ${stats.decided_plays === 1 ? "play" : "plays"}`
              : "No decided outcomes"}
          </small>
        </article>
        <article className="stat-card"><strong>{stats.wins}</strong><span>Wins</span></article>
        <article className="stat-card"><strong>{stats.losses}</strong><span>Losses</span></article>
        <article className="stat-card"><strong>{stats.draws}</strong><span>Draws</span></article>
        <article className="stat-card"><strong>{stats.unique_games}</strong><span>Games</span></article>
        {stats.unknown_results > 0 && <article className="stat-card"><strong>{stats.unknown_results}</strong><span>Outcome not recorded</span></article>}
      </div>}

      <article className="player-profile-section" aria-labelledby="player-games-title">
        <div className="player-profile-section-header">
          <p className="insight-label">By game</p>
          <h2 id="player-games-title">Games played</h2>
        </div>
        {stats.games.length === 0
          ? <p className="player-profile-empty">No plays recorded for {isYou ? "you" : stats.player.name} yet.</p>
          : (
            <ul className="player-profile-list player-game-list">
              {stats.games.map((game) => (
                <li key={game.bgg_id}>
                  <button type="button" className="player-profile-row player-game-row" onClick={() => onOpenGame(game.bgg_id)}>
                    <span className="player-game-cover">
                      <ResilientGameArtwork src={game.thumbnail_url} alt="" gameName={game.name} loading="lazy" />
                    </span>
                    <span className="player-profile-row-main">
                      <strong>{game.name}</strong>
                      <span>{countCopy(game.play_count, "play", "plays")} · {countCopy(game.wins, "win", "wins")}</span>
                    </span>
                    <span className="player-game-rate">{decidedWinRateCopy(game.win_rate, game.decided_plays)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
      </article>

      {stats.recent_games.length > 0 && (
        <article className="player-profile-section" aria-labelledby="player-recent-title">
          <div className="player-profile-section-header">
            <p className="insight-label">Latest</p>
            <h2 id="player-recent-title">Recent plays</h2>
          </div>
          <div className="player-profile-list">
            {stats.recent_games.map((game) => (
              <div className="player-profile-row" key={game.play_id}>
                <div className="player-profile-row-main">
                  <strong>{game.name}</strong>
                  <span>{formatDate(game.played_at)}</span>
                </div>
                <div className="player-recent-result">
                  <span className={game.outcome === "win" ? "player-win-badge" : "player-played-badge"}>
                    {outcomeLabels[game.outcome]}
                  </span>
                  {game.score !== null && <span className="player-score">{game.score} pts</span>}
                </div>
              </div>
            ))}
          </div>
        </article>
      )}

      {stats.common_partners.length > 0 && (
        <article className="player-profile-section" aria-labelledby="player-partners-title">
          <div className="player-profile-section-header">
            <p className="insight-label">Table mates</p>
            <h2 id="player-partners-title">Plays with</h2>
          </div>
          <ul className="player-profile-list">
            {stats.common_partners.map((partner) => (
              <li key={partner.id}>
                <Link className="player-profile-row player-partner-row" to={playerPath(partner.id)} state={FROM_APP}>
                  <span className="player-profile-row-main">
                    <strong>{partner.name}</strong>
                    <span>{countCopy(partner.play_count, "game together", "games together")}</span>
                  </span>
                  <span className="player-row-chevron" aria-hidden="true">›</span>
                </Link>
              </li>
            ))}
          </ul>
        </article>
      )}
    </section>
  )
}

export default PlayerProfile
