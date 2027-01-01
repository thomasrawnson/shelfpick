import type { MonthlyRecapGame, YearRecap } from "./api/client"
import {
  SHARE_CARD,
  containImageRect,
  coverCropRect,
  drawPoweredByBgg,
  fillRoundedRect,
  fitShareText,
  loadCoverArtwork,
  loadShareImage,
  type ImageRect,
} from "./share-card"
import { SHORT_YEAR_PLAY_LIMIT, isNewGame, monthName, plural, yearCardFacts, yearCardTotals, type YearHeroStat } from "./year-recap"

export const YEAR_CARD_SIZE = { width: 1080, height: 1920 } as const
const MARGIN = 60
const CONTENT_WIDTH = YEAR_CARD_SIZE.width - MARGIN * 2
const CENTRE = YEAR_CARD_SIZE.width / 2
const FOOTER_TOP = 1766
const SANS = "'Nunito Sans', system-ui, sans-serif"
const SERIF = "Lora, Georgia, serif"

const NIGHT = {
  background: "#06281F",
  bar: "#7CCBA2",
  gold: "#FBC02D",
  line: "#5E8F78",
  text: "#FBF3E0",
  textSoft: "#A5DDBD",
} as const
// Distinct tones, all dark enough for white initials.
const FALLBACK_COVER_COLOURS = ["#4C7A3A", "#33697D", "#9A4A29", "#6B4C7D", "#7A5A1E"] as const

const WALL: ImageRect = { x: 30, y: 446, width: 1020, height: 592 }
const TILE_GAP = 12
// A cover fills its tile unless that would hide more than this share of it.
const MAX_CROP = 0.25

// Tiles in rank order: the most played game is largest and the rest share the space beside it.
function wallTiles(count: number): ImageRect[] {
  if (count <= 1) return [WALL]
  const half = (WALL.width - TILE_GAP) / 2
  const right = WALL.x + half + TILE_GAP
  const first = { ...WALL, width: half }
  if (count === 2) return [first, { ...first, x: right }]
  const rowHeight = (WALL.height - TILE_GAP) / 2
  const lower = WALL.y + rowHeight + TILE_GAP
  const small = (half - TILE_GAP) / 2
  const wide = (y: number) => ({ x: right, y, width: half, height: rowHeight })
  const pair = (y: number) => [0, 1].map(column => ({ x: right + column * (small + TILE_GAP), y, width: small, height: rowHeight }))
  if (count === 3) return [first, wide(WALL.y), wide(lower)]
  if (count === 4) return [first, wide(WALL.y), ...pair(lower)]
  return [first, ...pair(WALL.y), ...pair(lower)]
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

async function loadArtwork(game: MonthlyRecapGame, allowCoverArtwork: boolean): Promise<HTMLImageElement | null> {
  if (!allowCoverArtwork || !game.image_url) return null
  try {
    return await loadCoverArtwork(game.image_url)
  } catch {
    return null
  }
}

function drawHeader(context: CanvasRenderingContext2D, recap: YearRecap) {
  context.fillStyle = NIGHT.text
  context.font = `700 70px ${SERIF}`
  context.fillText("My year in games", MARGIN, 126)
  context.fillStyle = NIGHT.gold
  context.textAlign = "right"
  context.font = `700 82px ${SERIF}`
  context.fillText(String(recap.year), YEAR_CARD_SIZE.width - MARGIN, 128)
  context.textAlign = "left"
}

// Equal columns with a thin line between them.
function drawStatRow(
  context: CanvasRenderingContext2D,
  stats: YearHeroStat[],
  { baseline, size, labelSize, labelGap, firstColour }: { baseline: number; size: number; labelSize: number; labelGap: number; firstColour: string },
) {
  const column = CONTENT_WIDTH / Math.max(stats.length, 1)
  context.textAlign = "center"
  stats.forEach(({ value, label }, index) => {
    const x = MARGIN + (index + 0.5) * column
    context.fillStyle = index === 0 ? firstColour : NIGHT.text
    setFittedFont(context, value, 700, size, SERIF, column - 36)
    context.fillText(value, x, baseline)
    context.fillStyle = NIGHT.textSoft
    setFittedFont(context, label, 800, labelSize, SANS, column - 36)
    context.fillText(label, x, baseline + labelGap)
    if (index > 0) {
      context.fillStyle = NIGHT.line
      context.fillRect(MARGIN + index * column - 1.5, baseline - size * 0.72, 3, size * 0.72 + labelGap)
    }
  })
  context.textAlign = "left"
}

function drawCover(context: CanvasRenderingContext2D, image: HTMLImageElement, tile: ImageRect) {
  const crop = coverCropRect(image.width, image.height, tile)
  const visible = (crop.width * crop.height) / (image.width * image.height)
  if (visible >= 1 - MAX_CROP) {
    context.drawImage(image, crop.x, crop.y, crop.width, crop.height, tile.x, tile.y, tile.width, tile.height)
    return
  }
  // An unusual shape stays whole, over a soft copy of its own colours.
  const soft = document.createElement("canvas")
  soft.width = 8
  soft.height = 8
  const softContext = soft.getContext("2d", { willReadFrequently: true })
  if (softContext) {
    softContext.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, 8, 8)
    context.imageSmoothingEnabled = true
    context.drawImage(soft, 0.5, 0.5, 7, 7, tile.x, tile.y, tile.width, tile.height)
    context.fillStyle = "rgba(0, 0, 0, 0.25)"
    context.fillRect(tile.x, tile.y, tile.width, tile.height)
  }
  const whole = containImageRect(image.width, image.height, tile)
  context.drawImage(image, whole.x, whole.y, whole.width, whole.height)
}

function drawTile(context: CanvasRenderingContext2D, game: MonthlyRecapGame, index: number, tile: ImageRect, artwork: HTMLImageElement | null) {
  const large = index === 0
  context.save()
  context.beginPath()
  context.roundRect(tile.x, tile.y, tile.width, tile.height, 6)
  context.clip()
  if (artwork) {
    drawCover(context, artwork, tile)
  } else {
    context.fillStyle = FALLBACK_COVER_COLOURS[index]
    context.fillRect(tile.x, tile.y, tile.width, tile.height)
    const size = Math.min(tile.width, tile.height) * 0.36
    context.fillStyle = "#FFFFFF"
    context.textAlign = "center"
    context.font = `700 ${size}px ${SERIF}`
    context.fillText(initials(game.name), tile.x + tile.width / 2, tile.y + tile.height / 2 + size * 0.2)
  }
  context.restore()

  const label = large ? plural(game.play_count, "play") : String(game.play_count)
  const height = large ? 62 : 44
  const inset = large ? 12 : 7
  context.font = `800 ${large ? 38 : 32}px ${SANS}`
  const width = Math.max(context.measureText(label).width + (large ? 32 : 18), height)
  const x = tile.x + inset
  const y = tile.y + tile.height - height - inset
  context.fillStyle = NIGHT.text
  fillRoundedRect(context, x - 3, y - 3, width + 6, height + 6, 17)
  context.fillStyle = NIGHT.background
  fillRoundedRect(context, x, y, width, height, 14)
  context.fillStyle = NIGHT.text
  context.textAlign = "center"
  context.fillText(label, x + width / 2, y + height / 2 + (large ? 14 : 11))
  context.textAlign = "left"
}

function drawNewBurst(context: CanvasRenderingContext2D, tile: ImageRect, large: boolean) {
  const radius = large ? 66 : 46
  const points = 14
  context.save()
  // Kept inside the image edge for tiles that touch the right-hand side.
  context.translate(Math.min(tile.x + tile.width - radius * 0.5, YEAR_CARD_SIZE.width - radius - 6), tile.y + radius * 0.35)
  context.rotate(8 * Math.PI / 180)
  context.beginPath()
  for (let point = 0; point < points * 2; point += 1) {
    const reach = point % 2 === 0 ? radius : radius * 0.8
    const angle = point * Math.PI / points
    context.lineTo(Math.cos(angle) * reach, Math.sin(angle) * reach)
  }
  context.closePath()
  context.lineJoin = "round"
  context.lineWidth = 6
  context.strokeStyle = NIGHT.background
  context.stroke()
  context.fillStyle = NIGHT.gold
  context.fill()
  context.fillStyle = NIGHT.background
  context.textAlign = "center"
  context.font = `800 ${radius * 0.56}px ${SANS}`
  context.fillText("NEW", 0, radius * 0.2)
  context.restore()
}

function drawCrown(context: CanvasRenderingContext2D, x: number, y: number) {
  context.fillStyle = NIGHT.gold
  context.beginPath()
  const outline = [[0, 8], [15, 22], [29, 0], [43, 22], [58, 8], [51, 36], [7, 36]]
  outline.forEach(([dx, dy]) => context.lineTo(x + dx, y + dy))
  context.closePath()
  context.fill()
  fillRoundedRect(context, x + 7, y + 40, 44, 7, 3)
}

function drawMostPlayed(context: CanvasRenderingContext2D, game: MonthlyRecapGame) {
  const label = "Most played: "
  const crown = 82
  context.font = `500 46px ${SERIF}`
  const labelWidth = context.measureText(label).width
  const room = CONTENT_WIDTH - crown - labelWidth
  context.font = `700 46px ${SERIF}`
  // A long name shrinks to 34px before any of it is cut off.
  const size = Math.max(34, Math.min(46, Math.floor(46 * room / context.measureText(game.name).width)))
  context.font = `700 ${size}px ${SERIF}`
  const name = fitShareText(context, game.name, room)
  const x = CENTRE - (crown + labelWidth + context.measureText(name).width) / 2
  context.fillStyle = NIGHT.text
  context.fillText(name, x + crown + labelWidth, 1116)
  context.font = `500 46px ${SERIF}`
  context.fillText(label, x + crown, 1116)
  drawCrown(context, x, 1074)
}

function drawMonths(context: CanvasRenderingContext2D, recap: YearRecap, barHeight: number): number {
  const title = 1230
  if (!recap.busiest_month) return title
  const peak = recap.plays_by_month[recap.busiest_month - 1]
  context.font = `800 46px ${SANS}`
  context.fillStyle = NIGHT.gold
  context.textAlign = "right"
  context.fillText(plural(peak, "play"), YEAR_CARD_SIZE.width - MARGIN, title)
  context.textAlign = "left"
  context.fillStyle = NIGHT.text
  context.font = `700 47px ${SERIF}`
  context.fillText(
    recap.total_plays < SHORT_YEAR_PLAY_LIMIT
      ? monthName(recap.busiest_month)
      : `${monthName(recap.busiest_month)} was my busiest month`,
    MARGIN, title,
  )
  const slot = CONTENT_WIDTH / 12
  const base = title + 42 + barHeight
  recap.plays_by_month.forEach((count, index) => {
    const height = count > 0 ? Math.max(18, count / peak * barHeight) : 6
    context.fillStyle = recap.busiest_month === index + 1 ? NIGHT.gold : NIGHT.bar
    fillRoundedRect(context, MARGIN + index * slot + 8, base - height, slot - 16, height, Math.min(10, height / 2))
    context.fillStyle = NIGHT.text
    context.textAlign = "center"
    context.font = `800 30px ${SANS}`
    context.fillText(monthName(index + 1).slice(0, 1), MARGIN + (index + 0.5) * slot, base + 42)
  })
  context.textAlign = "left"
  return base + 42
}

async function drawFooter(context: CanvasRenderingContext2D) {
  context.fillStyle = SHARE_CARD.background
  context.fillRect(0, FOOTER_TOP, YEAR_CARD_SIZE.width, YEAR_CARD_SIZE.height - FOOTER_TOP)
  try {
    const logo = await loadShareImage("/branding/shelfpick-logo-light.svg")
    context.drawImage(logo, MARGIN - 12, 1793, 349, 100)
  } catch {
    context.fillStyle = SHARE_CARD.forest
    context.font = `700 56px ${SANS}`
    context.fillText("ShelfPick", MARGIN, 1862)
  }
  await drawPoweredByBgg(context, YEAR_CARD_SIZE.width - MARGIN, 1796, 300)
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
  drawHeader(context, recap)
  drawStatRow(context, yearCardTotals(recap), { baseline: 326, size: 166, labelSize: 46, labelGap: 62, firstColour: NIGHT.gold })

  const games = recap.top_games.slice(0, 5)
  const tiles = wallTiles(games.length)
  const artwork = await Promise.all(games.map(game => loadArtwork(game, allowCoverArtwork)))
  games.forEach((game, index) => drawTile(context, game, index, tiles[index], artwork[index]))
  // After every tile, so a neighbour never covers a badge.
  games.forEach((game, index) => { if (isNewGame(recap, game)) drawNewBurst(context, tiles[index], index === 0) })
  if (games[0]) drawMostPlayed(context, games[0])

  const showNames = includePlayerNames && recap.co_players.length > 0
  const monthsEnd = drawMonths(context, recap, showNames ? 100 : 154)
  context.fillStyle = NIGHT.line
  context.fillRect(MARGIN, monthsEnd + 38, CONTENT_WIDTH, 3)
  drawStatRow(context, yearCardFacts(recap), { baseline: monthsEnd + 138, size: 78, labelSize: 38, labelGap: 54, firstColour: NIGHT.text })
  if (showNames) {
    context.textAlign = "center"
    context.fillStyle = NIGHT.gold
    context.font = `800 36px ${SANS}`
    context.fillText(
      fitShareText(context, `Played most with ${recap.co_players.map(player => player.name).join(" · ")}`, CONTENT_WIDTH),
      CENTRE, 1734,
    )
    context.textAlign = "left"
  }
  await drawFooter(context)

  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Couldn't create the PNG.")), "image/png")
  })
}
