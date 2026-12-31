import type { MonthlyRecapGame, YearRecap } from "./api/client"
import {
  SHARE_CARD,
  containImageRect,
  drawPoweredByBgg,
  fillRoundedRect,
  fitShareText,
  loadCoverArtwork,
  loadShareImage,
  wrapShareText,
  type ImageRect,
} from "./share-card"
import { SHORT_YEAR_PLAY_LIMIT, isNewGame, monthName, plural, yearCardFacts } from "./year-recap"

export const YEAR_CARD_SIZE = { width: 1080, height: 1920 } as const
const MARGIN = 72
const CONTENT_WIDTH = YEAR_CARD_SIZE.width - MARGIN * 2
const CENTRE = YEAR_CARD_SIZE.width / 2
const FOOTER_TOP = 1740
const SANS = "'Nunito Sans', system-ui, sans-serif"
const SERIF = "Lora, Georgia, serif"

const NIGHT = {
  background: "#173328",
  bar: "#47705D",
  gold: "#E0B45C",
  text: "#F6F3EB",
  textSoft: "#BFD3C7",
} as const
// Distinct tones, all dark enough for white initials.
const FALLBACK_COVER_COLOURS = ["#4C7A3A", "#33697D", "#9A4A29", "#6B4C7D", "#7A5A1E"] as const

type PodiumPlace = { box: ImageRect; tilt: number; nameWidth: number }

// A fourth and fifth game need a row of their own, so the parts above and below move to make room.
type CardLayout = { heroSize: number; heroBaseline: number; podiumShift: number; monthsTitle: number; barHeight: number; factsGap: number }
const PODIUM_LAYOUT: CardLayout = { heroSize: 350, heroBaseline: 446, podiumShift: 0, monthsTitle: 1250, barHeight: 190, factsGap: 88 }
const FIVE_GAME_LAYOUT: CardLayout = { heroSize: 270, heroBaseline: 376, podiumShift: -82, monthsTitle: 1340, barHeight: 130, factsGap: 80 }
const RUNNERS_UP_TOP = 1124

// Places in rank order. The winner is largest; covers share a baseline.
function podiumPlaces(count: number, shift: number): PodiumPlace[] {
  return basePodiumPlaces(count).map(place => ({ ...place, box: { ...place.box, y: place.box.y + shift } }))
}

function basePodiumPlaces(count: number): PodiumPlace[] {
  const first = { box: { x: CENTRE - 225, y: 510, width: 450, height: 450 }, tilt: 0, nameWidth: 390 }
  if (count <= 1) return [{ ...first, nameWidth: CONTENT_WIDTH }]
  if (count === 2) {
    return [
      { ...first, box: { ...first.box, x: 90 }, nameWidth: 450 },
      { box: { x: 634, y: 616, width: 330, height: 330 }, tilt: 4, nameWidth: 380 },
    ]
  }
  return [
    first,
    { box: { x: 48, y: 634, width: 288, height: 288 }, tilt: -5, nameWidth: 290 },
    { box: { x: 744, y: 634, width: 288, height: 288 }, tilt: 5, nameWidth: 290 },
  ]
}

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2)
    .map(word => word[0]?.toUpperCase()).join("") || "SP"
}

// Sets the largest font up to `size` at which `text` fits, so short facts are never cut off.
function setFittedFont(context: CanvasRenderingContext2D, text: string, weight: number, size: number, family: string, maxWidth: number) {
  context.font = `${weight} ${size}px ${family}`
  const width = context.measureText(text).width
  if (width > maxWidth) context.font = `${weight} ${Math.floor(size * maxWidth / width)}px ${family}`
}

// Draws a game name on up to two lines, shrinking it by up to a quarter before any of it is cut off.
function drawGameName(context: CanvasRenderingContext2D, name: string, x: number, y: number, maxWidth: number, size: number): number {
  const smallest = Math.round(size * 0.75)
  let fitted = size
  for (; fitted > smallest; fitted -= 1) {
    context.font = `600 ${fitted}px ${SERIF}`
    let lines = 1
    let line = ""
    let tooWide = false
    for (const word of name.split(/\s+/)) {
      if (context.measureText(word).width > maxWidth) tooWide = true
      const next = line ? `${line} ${word}` : word
      if (context.measureText(next).width <= maxWidth) { line = next; continue }
      line = word
      lines += 1
    }
    if (lines <= 2 && !tooWide) break
  }
  context.font = `600 ${fitted}px ${SERIF}`
  return wrapShareText(context, name, x, y, maxWidth, fitted + 6, 2)
}

async function loadArtwork(game: MonthlyRecapGame, allowCoverArtwork: boolean): Promise<HTMLImageElement | null> {
  if (!allowCoverArtwork || !game.image_url) return null
  try {
    return await loadCoverArtwork(game.image_url)
  } catch {
    return null
  }
}

function drawHeader(context: CanvasRenderingContext2D, recap: YearRecap, { heroSize, heroBaseline }: CardLayout) {
  context.fillStyle = NIGHT.text
  context.font = `600 62px ${SERIF}`
  context.fillText("My year in games", MARGIN, 128)
  context.fillStyle = NIGHT.gold
  fillRoundedRect(context, 828, 66, 180, 84, 42)
  context.fillStyle = NIGHT.background
  context.textAlign = "center"
  context.font = `800 44px ${SANS}`
  context.fillText(String(recap.year), 918, 124)
  context.textAlign = "left"

  const plays = String(recap.total_plays)
  setFittedFont(context, plays, 600, heroSize, SERIF, 540)
  context.fillStyle = NIGHT.gold
  context.fillText(plays, MARGIN - 8, heroBaseline)
  const besideX = MARGIN + context.measureText(plays).width + 28
  const besideWidth = YEAR_CARD_SIZE.width - MARGIN - besideX
  context.fillStyle = NIGHT.text
  context.font = `600 96px ${SERIF}`
  context.fillText(recap.total_plays === 1 ? "play" : "plays", besideX, heroBaseline - 78)
  context.fillStyle = NIGHT.textSoft
  const games = `across ${plural(recap.unique_games, "game")}`
  setFittedFont(context, games, 700, 46, SANS, besideWidth)
  context.fillText(games, besideX, heroBaseline - 6)
}

function drawNewBadge(context: CanvasRenderingContext2D, x: number, y: number, size: number) {
  context.save()
  context.translate(x, y)
  context.rotate(8 * Math.PI / 180)
  context.textAlign = "center"
  context.font = `800 ${size}px ${SANS}`
  const width = context.measureText("NEW").width + size * 1.1
  const height = size * 1.7
  context.fillStyle = NIGHT.background
  fillRoundedRect(context, -width / 2 - 5, -height / 2 - 5, width + 10, height + 10, height / 2 + 5)
  context.fillStyle = NIGHT.gold
  fillRoundedRect(context, -width / 2, -height / 2, width, height, height / 2)
  context.fillStyle = NIGHT.background
  context.fillText("NEW", 0, size * 0.36)
  context.restore()
}

function drawPodiumGame(
  context: CanvasRenderingContext2D,
  game: MonthlyRecapGame,
  index: number,
  { box, tilt, nameWidth }: PodiumPlace,
  artwork: HTMLImageElement | null,
  isNew: boolean,
) {
  const centreX = box.x + box.width / 2
  const bottom = box.y + box.height
  // Whole cover, never cropped: the frame hugs its real shape and stands on the baseline.
  const fitted = artwork ? containImageRect(artwork.width, artwork.height, box) : box
  const cover = { ...fitted, y: bottom - fitted.height }
  const frame = 10

  context.save()
  context.translate(centreX, bottom - cover.height / 2)
  context.rotate(tilt * Math.PI / 180)
  context.translate(-centreX, -(bottom - cover.height / 2))
  context.save()
  context.shadowColor = "rgba(0, 0, 0, 0.45)"
  context.shadowBlur = 36
  context.shadowOffsetY = 14
  context.fillStyle = NIGHT.text
  fillRoundedRect(context, cover.x - frame, cover.y - frame, cover.width + frame * 2, cover.height + frame * 2, 18)
  context.restore()
  context.textAlign = "center"
  if (artwork) {
    context.drawImage(artwork, cover.x, cover.y, cover.width, cover.height)
  } else {
    context.fillStyle = FALLBACK_COVER_COLOURS[index]
    fillRoundedRect(context, cover.x, cover.y, cover.width, cover.height, 10)
    context.fillStyle = "#FFFFFF"
    context.font = `600 ${box.width * 0.34}px ${SERIF}`
    context.fillText(initials(game.name), centreX, cover.y + cover.height / 2 + box.width * 0.12)
  }
  const winner = index === 0
  if (isNew) drawNewBadge(context, cover.x + cover.width - (winner ? 24 : 18), cover.y + 4, winner ? 34 : 26)
  context.restore()

  context.textAlign = "center"
  context.fillStyle = winner ? NIGHT.gold : NIGHT.text
  context.beginPath()
  context.arc(centreX, bottom + 10, winner ? 50 : 38, 0, Math.PI * 2)
  context.fill()
  context.fillStyle = NIGHT.background
  context.font = `700 ${winner ? 54 : 42}px ${SERIF}`
  context.fillText(String(index + 1), centreX, bottom + (winner ? 29 : 25))

  const nameSize = winner ? 48 : 36
  context.fillStyle = NIGHT.text
  const playsY = drawGameName(context, game.name, centreX, bottom + (winner ? 116 : 96), nameWidth, nameSize)
  context.fillStyle = winner ? NIGHT.gold : NIGHT.textSoft
  context.font = `800 ${winner ? 40 : 34}px ${SANS}`
  context.fillText(plural(game.play_count, "play"), centreX, playsY)
  context.textAlign = "left"
}

// Fourth and fifth: a small whole cover with the name beside it, two to a row.
function drawRunnersUp(context: CanvasRenderingContext2D, recap: YearRecap, artwork: Array<HTMLImageElement | null>) {
  const games = recap.top_games.slice(3, 5)
  const gap = 28
  const width = (CONTENT_WIDTH - gap) / 2
  const startX = games.length === 1 ? CENTRE - width / 2 : MARGIN
  games.forEach((game, offset) => {
    const index = offset + 3
    const x = startX + offset * (width + gap)
    const image = artwork[index]
    const box = { x, y: RUNNERS_UP_TOP, width: 120, height: 120 }
    const cover = image ? containImageRect(image.width, image.height, box) : box
    context.fillStyle = NIGHT.text
    fillRoundedRect(context, cover.x - 5, cover.y - 5, cover.width + 10, cover.height + 10, 10)
    if (image) {
      context.drawImage(image, cover.x, cover.y, cover.width, cover.height)
    } else {
      context.fillStyle = FALLBACK_COVER_COLOURS[index]
      fillRoundedRect(context, cover.x, cover.y, cover.width, cover.height, 6)
      context.fillStyle = "#FFFFFF"
      context.textAlign = "center"
      context.font = `600 42px ${SERIF}`
      context.fillText(initials(game.name), x + 60, RUNNERS_UP_TOP + 75)
      context.textAlign = "left"
    }
    const textX = x + 142
    context.fillStyle = NIGHT.text
    const playsY = drawGameName(context, `${index + 1}. ${game.name}`, textX, RUNNERS_UP_TOP + 34, width - 142, 34)
    context.fillStyle = NIGHT.textSoft
    context.font = `800 30px ${SANS}`
    const plays = plural(game.play_count, "play")
    context.fillText(plays, textX, playsY)
    if (isNewGame(recap, game)) {
      context.fillStyle = NIGHT.gold
      context.fillText("NEW", textX + context.measureText(`${plays}  `).width, playsY)
    }
  })
}

function drawMonths(context: CanvasRenderingContext2D, recap: YearRecap, title: number, barHeight: number): number {
  if (!recap.busiest_month) return title - 20
  const peak = recap.plays_by_month[recap.busiest_month - 1]
  context.font = `800 40px ${SANS}`
  context.fillStyle = NIGHT.gold
  context.textAlign = "right"
  context.fillText(plural(peak, "play"), YEAR_CARD_SIZE.width - MARGIN, title)
  context.textAlign = "left"
  context.fillStyle = NIGHT.text
  context.font = `600 50px ${SERIF}`
  context.fillText(
    recap.total_plays < SHORT_YEAR_PLAY_LIMIT
      ? monthName(recap.busiest_month)
      : `${monthName(recap.busiest_month)} was the big one`,
    MARGIN, title,
  )
  const slot = CONTENT_WIDTH / 12
  const base = title + 34 + barHeight
  recap.plays_by_month.forEach((count, index) => {
    const height = count > 0 ? Math.max(12, count / peak * barHeight) : 6
    context.fillStyle = recap.busiest_month === index + 1 ? NIGHT.gold : NIGHT.bar
    fillRoundedRect(context, MARGIN + index * slot + 8, base - height, slot - 16, height, Math.min(10, height / 2))
    context.fillStyle = NIGHT.textSoft
    context.textAlign = "center"
    context.font = `700 26px ${SANS}`
    context.fillText(monthName(index + 1).slice(0, 1), MARGIN + (index + 0.5) * slot, base + 38)
  })
  context.textAlign = "left"
  return base + 38
}

function drawFacts(context: CanvasRenderingContext2D, recap: YearRecap, y: number) {
  const facts = yearCardFacts(recap)
  const column = CONTENT_WIDTH / Math.max(facts.length, 1)
  context.textAlign = "center"
  facts.forEach(({ value, label }, index) => {
    const x = MARGIN + (index + 0.5) * column
    context.fillStyle = NIGHT.text
    setFittedFont(context, value, 600, 62, SERIF, column - 24)
    context.fillText(value, x, y)
    context.fillStyle = NIGHT.textSoft
    setFittedFont(context, label, 700, 32, SANS, column - 24)
    context.fillText(label, x, y + 46)
  })
  context.textAlign = "left"
}

async function drawFooter(context: CanvasRenderingContext2D) {
  context.fillStyle = SHARE_CARD.background
  context.fillRect(0, FOOTER_TOP, YEAR_CARD_SIZE.width, YEAR_CARD_SIZE.height - FOOTER_TOP)
  try {
    const logo = await loadShareImage("/branding/shelfpick-logo-light.svg")
    context.drawImage(logo, MARGIN, 1758, 286, 82)
  } catch {
    context.fillStyle = SHARE_CARD.forest
    context.font = `700 48px ${SANS}`
    context.fillText("ShelfPick", MARGIN, 1814)
  }
  context.fillStyle = SHARE_CARD.ink
  context.font = `700 30px ${SANS}`
  context.fillText("Track your own year in games", MARGIN, 1880)
  await drawPoweredByBgg(context, YEAR_CARD_SIZE.width - MARGIN, 1764)
}

export async function renderYearRecapCard(
  recap: YearRecap,
  includePlayerNames = false,
  allowCoverArtwork = false,
): Promise<Blob> {
  const canvas = document.createElement("canvas")
  canvas.width = YEAR_CARD_SIZE.width
  canvas.height = YEAR_CARD_SIZE.height
  // Software drawing: the accelerated canvas can lose earlier drawing while images load on Android WebView.
  const context = canvas.getContext("2d", { willReadFrequently: true })
  if (!context) throw new Error("Image generation is unavailable in this browser.")
  try { await document.fonts?.ready } catch { /* Safe local font fallbacks remain. */ }

  context.fillStyle = NIGHT.background
  context.fillRect(0, 0, canvas.width, canvas.height)
  const games = recap.top_games.slice(0, 5)
  const layout = games.length > 3 ? FIVE_GAME_LAYOUT : PODIUM_LAYOUT
  drawHeader(context, recap, layout)

  const podium = games.slice(0, 3)
  const places = podiumPlaces(podium.length, layout.podiumShift)
  const artwork = await Promise.all(games.map(game => loadArtwork(game, allowCoverArtwork)))
  podium.forEach((game, index) => drawPodiumGame(context, game, index, places[index], artwork[index], isNewGame(recap, game)))
  drawRunnersUp(context, recap, artwork)

  const showNames = includePlayerNames && recap.co_players.length > 0
  const monthsEnd = drawMonths(context, recap, layout.monthsTitle, showNames ? layout.barHeight - 70 : layout.barHeight)
  drawFacts(context, recap, monthsEnd + layout.factsGap)
  if (showNames) {
    context.textAlign = "center"
    context.fillStyle = NIGHT.gold
    context.font = `800 34px ${SANS}`
    context.fillText(
      fitShareText(context, `Played most with ${recap.co_players.map(player => player.name).join(" · ")}`, CONTENT_WIDTH),
      CENTRE, 1692,
    )
    context.textAlign = "left"
  }
  await drawFooter(context)

  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Couldn't create the PNG.")), "image/png")
  })
}
