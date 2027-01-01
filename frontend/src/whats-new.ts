import { APP_VERSION } from "./app-links"

export interface Release {
  version: string
  items: readonly string[]
}

// What changed in each app version, newest first. The first entry must match APP_VERSION
// (whats-new.test.mjs checks it), so a new version cannot ship without its notes.
export const RELEASES: readonly Release[] = [
  {
    version: "1.3.12",
    items: [
      "Add notes to a play, and keep a photo of it on your phone.",
      "Log Take Time on a grid of chapters and clocks, and see where to start next time.",
      "Record the difficulty level of a solo play, then see how often you win at each level on the game's page.",
      "Share your year in games with a new image: your top five covers, the games that were new to you and your longest play.",
      "See occasional news and service messages on Tonight, and dismiss them with a tap.",
    ],
  },
  {
    version: "1.3.10",
    items: [
      "See more of your play history at once, grouped by month and day. Swipe a play left to log it again.",
      "Add expansions to your shelf, and see covers and publishers when you search for a game.",
      "Add the automa's score to a solo play.",
    ],
  },
  {
    version: "1.3.9",
    items: [
      "Share your year in games with a bold new image led by your top three covers.",
    ],
  },
  {
    version: "1.3.8",
    items: [
      "See covers from your shelf and how many games fit as you adjust Tonight’s filters.",
      "Choose players, time and complexity with a tap.",
      "Swipe through your picks in either direction to revisit a game.",
    ],
  },
  {
    version: "1.3.7",
    items: [
      "Choose your own list of games for a group vote.",
      "See your 10 most played games in Stats.",
      "Spot the tick boxes on scoresheets more easily.",
    ],
  },
  {
    version: "1.3.6",
    items: [
      "Switch tabs faster and see recent plays while older ones load.",
      "Compare scores with personal bests while editing a play.",
      "See why a game fits your group on Tonight.",
      "Check the day of the week beside each game in Plays.",
    ],
  },
  {
    version: "1.3.5",
    items: [
      "New scoresheets for Final Titan and Take Time.",
      "Tonight's pick fits on one screen, with every choice in view.",
      "Game, player and saved play screens are easier to read, with facts and scores in a grid.",
      "Timed plays keep the full result on screen until you tap Done.",
    ],
  },
  {
    version: "1.3.4",
    items: [
      "See the full result after every play: who won, places, scores and new bests.",
      "Tap a player to see their games, wins and averages.",
      "Save the places you play and pick them when you log a game.",
      "The live timer shows on your iPhone's Lock Screen.",
      "Choose a random start player, and enter scores below zero.",
      "New scoresheets, including Flip 7, Hot Streak and Quest.",
      "Cleaner, more compact screens throughout.",
    ],
  },
  {
    version: "1.3",
    items: [
      "Log plays without a connection. They sync when you're back online.",
    ],
  },
  {
    version: "1.2",
    items: [
      "ShelfPick Pro, an optional upgrade: deeper statistics, custom scoresheets, For You suggestions and the live game timer. Everything that was free stays free.",
      "Stats has Trends, records and head-to-head views.",
      "Monthly and yearly recaps, with a cover collage you can share.",
      "Tonight puts Find a game and Start a group vote front and centre.",
    ],
  },
]

export const WHATS_NEW_SEEN_KEY = "shelfpick-whats-new-seen"

type Store = Pick<Storage, "getItem" | "setItem">

// The current version's notes until they are dismissed on this device; null after that.
export function unseenRelease(storage?: Store): Release | null {
  try {
    return (storage ?? localStorage).getItem(WHATS_NEW_SEEN_KEY) === APP_VERSION ? null : RELEASES[0]
  } catch {
    return null
  }
}

export function markWhatsNewSeen(storage?: Store): void {
  try { (storage ?? localStorage).setItem(WHATS_NEW_SEEN_KEY, APP_VERSION) } catch { /* Dismissal is best effort. */ }
}
