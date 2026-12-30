// Lays out the store images from the app's own screens (./screens) and the invented box art (../covers).
// Usage, from the repository root: node docs/marketing/sp-store-02/compose.mjs [ios|android|feature]   (Google Chrome)
// screens/ comes from frontend/e2e/app-store-screenshots.spec.ts, test "default page screens".
import { mkdirSync, readFileSync, rmSync } from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"

const here = path.dirname(fileURLToPath(import.meta.url))
const { chromium } = createRequire(path.join(here, "../../../frontend/package.json"))("@playwright/test")
const uri = (file, type) => `data:image/${type};base64,${readFileSync(path.join(here, file)).toString("base64")}`

// Box art: the painted front and the colour of the box's sides.
const BOXES = {
  harbour: ["harbour-council", "Harbour Council", "#8E3328"], lantern: ["lantern-grove", "Lantern Grove", "#241A5A"],
  clockwork: ["clockwork-market", "Clockwork Market", "#123F43"], orchard: ["tiny-orchard", "Tiny Orchard", "#3B7B34"],
  courier: ["night-courier", "Night Courier", "#56205E"], salt: ["salt-and-sail", "Salt and Sail", "#0C5A66"],
  ember: ["ember-vale", "Ember Vale", "#7A1626"], archive: ["quiet-archive", "Quiet Archive", "#14305F"],
}
const art = Object.fromEntries(Object.entries(BOXES).map(([key, [file]]) => [key, uri(`../covers/${file}.jpg`, "jpeg")]))
const screens = Object.fromEntries(["tonight", "pick", "invite", "ballot", "votes", "result", "scoresheet", "shelf", "stats", "year", "imported"].map((name) => [name, uri(`screens/${name}.png`, "png")]))

// A game box standing at x (its centre) and bottom, both in layout pixels. turn is in degrees; tilt leans it.
function box(key, x, bottom, size, turn = 0, tilt = 0) {
  const [, title, side] = BOXES[key]
  const depth = size * 0.26
  const edge = turn > 0 ? "left" : "right"
  return `<div style="position:absolute;left:${x - size / 2}px;bottom:${bottom}px;width:${size}px;height:${size}px;perspective:${size * 5}px;transform:rotate(${tilt}deg);transform-origin:50% 100%">
    <div style="position:absolute;left:6%;right:6%;bottom:-3%;height:9%;background:rgba(0,0,0,.6);filter:blur(${size * 0.05}px)"></div>
    <div style="position:absolute;inset:0;transform-style:preserve-3d;transform:rotateX(-5deg) rotateY(${turn}deg)">
      <div style="position:absolute;${edge}:0;top:0;width:${depth}px;height:100%;background:linear-gradient(to ${edge === "left" ? "right" : "left"},rgba(0,0,0,.42),rgba(0,0,0,.12)),${side};transform-origin:${edge} center;transform:translateZ(${depth / 2}px) rotateY(${edge === "left" ? 90 : -90}deg);display:flex;align-items:center;justify-content:center;overflow:hidden">
        <span style="writing-mode:vertical-rl;transform:scaleX(-1);color:#FFEFC9;font:700 ${size * 0.088}px Lora;white-space:nowrap">${title}</span></div>
      <div style="position:absolute;left:0;top:0;width:100%;height:${depth}px;background:linear-gradient(rgba(255,255,255,.12),rgba(255,255,255,.3)),${side};transform-origin:center top;transform:translateZ(${depth / 2}px) rotateX(-90deg)"></div>
      <img src="${art[key]}" style="position:absolute;inset:0;width:100%;height:100%;border-radius:${size * 0.012}px;transform:translateZ(${depth / 2}px);box-shadow:inset 0 0 0 1px rgba(255,255,255,.3)">
    </div></div>`
}

// Part of an app screen on a plain card: Google asks for no device pictures. from and to are shares of the screen's height.
function card(name, { x, top, width, from = 0, to = 1, ratio, tilt = 0, fade = false }) {
  const full = width * ratio
  return `<div style="position:absolute;left:${x}px;top:${top}px;width:${width}px;height:${full * (to - from)}px;overflow:hidden;border-radius:22px;background:#F6F3EB;box-shadow:0 18px 44px rgba(0,0,0,.42),0 0 0 1px rgba(255,255,255,.25);transform:rotate(${tilt}deg)">
    <img src="${screens[name]}" style="position:absolute;left:0;top:${-full * from}px;width:100%">${fade ? '<div style="position:absolute;left:0;right:0;bottom:0;height:40px;background:linear-gradient(transparent,rgba(0,0,0,.16))"></div>' : ""}</div>`
}

// The gold meeple from ShelfPick's own icon, cut out.
const meepleArt = uri("meeple.png", "png")
const meeple = (x, bottom, size) => `<div style="position:absolute;left:${x - size * 0.45}px;bottom:${bottom}px;width:${size * 0.95}px;height:8%;background:rgba(0,0,0,.5);filter:blur(7px);max-height:16px"></div><img src="${meepleArt}" style="position:absolute;left:${x - size / 2}px;bottom:${bottom}px;width:${size}px">`

const shelfBoard = (height) => `<div style="position:absolute;left:0;right:0;bottom:0;height:${height}px;background:repeating-linear-gradient(91deg,rgba(60,25,5,.16) 0 2px,transparent 2px 19px,rgba(255,220,160,.08) 19px 21px,transparent 21px 47px),linear-gradient(#C98544,#A9642C 22%,#8A4C1E);box-shadow:inset 0 3px 0 #E8AE6B,0 -10px 24px rgba(0,0,0,.28)"></div>`

// Each store's canvas in layout pixels (rendered at 3x), and where the shelf's top edge sits.
const STORES = {
  ios: { w: 402, h: 874, top: 46, size: 50, board: 40, out: "ios/en-GB/screenshots" },
  android: { w: 360, h: 640, top: 20, size: 41, board: 26, out: "android/en-GB/screenshots" },
}
const PHONE = 780 / 390

// caption lines, background colours (light, dark), and the layout for each store. b is where boxes stand.
const SLIDES = [
  ["01-pick", ["Pick tonight’s", "board game"], ["#2F8A62", "#0E3A28"], {
    ios: (b) => box("clockwork", 26, b, 190, 34) + box("ember", 384, b, 190, -34) + card("pick", { x: 20, top: 172, width: 362, to: 0.424, ratio: PHONE }) + box("harbour", 196, b, 306, -24),
    android: (b) => box("clockwork", 30, b, 166, 34) + box("ember", 336, b, 166, -34) + card("pick", { x: 20, top: 122, width: 320, to: 0.355, ratio: PHONE }) + box("harbour", 176, b, 246, -24),
  }],
  ["02-group-vote", ["Friends vote,", "no app needed"], ["#2E86C1", "#0E3558"], {
    ios: (b) => card("ballot", { x: 20, top: 172, width: 362, ratio: RATIO.ballot }) + card("votes", { x: 52, top: 566, width: 316, from: 0.172, to: 0.306, ratio: RATIO.votes, tilt: 2 }) + box("salt", 72, b, 138, 30) + box("clockwork", 330, b, 138, -30) + box("harbour", 200, b - 4, 154, -20),
    android: (b) => card("ballot", { x: 22, top: 122, width: 316, to: 0.665, ratio: RATIO.ballot }) + card("votes", { x: 52, top: 344, width: 270, from: 0.172, to: 0.306, ratio: RATIO.votes, tilt: 2 }) + box("salt", 64, b, 150, 30) + box("clockwork", 296, b, 150, -30) + box("harbour", 178, b - 3, 164, -20),
  }],
  ["03-scores", ["Track scores", "and who won"], ["#D2503F", "#64161A"], {
    ios: (b) => card("result", { x: 23, top: 168, width: 356, to: 0.985, ratio: RATIO.result }) + box("harbour", 116, b, 184, 30) + meeple(300, b - 2, 156),
    android: (b) => card("result", { x: 22, top: 122, width: 316, to: 0.668, ratio: RATIO.result }) + box("harbour", 110, b, 196, 30) + meeple(270, b - 2, 154),
  }],
  ["04-collection", ["Your whole", "collection"], ["#22A39A", "#0A4348"], {
    ios: (b) => card("shelf", { x: 50, top: 170, width: 302, to: 0.872, ratio: PHONE }) + box("archive", 64, b, 138, 32) + box("courier", 338, b, 138, -32) + box("salt", 202, b, 116, -20),
    android: (b) => card("shelf", { x: 36, top: 122, width: 288, to: 0.585, ratio: PHONE }) + box("archive", 66, b, 158, 32) + box("courier", 296, b, 158, -32) + box("salt", 180, b, 128, -20),
  }],
  ["05-scoresheet", ["Scoresheets", "that add it up"], ["#8A5BC0", "#2F1650"], {
    ios: (b) => card("scoresheet", { x: 20, top: 172, width: 362, from: 0.51, ratio: RATIO.scoresheet }) + meeple(82, b - 2, 128) + box("harbour", 262, b, 276, -26),
    android: (b) => card("scoresheet", { x: 20, top: 122, width: 320, from: 0.51, ratio: RATIO.scoresheet }) + meeple(76, b - 2, 112) + box("harbour", 236, b, 184, -26),
  }],
  ["06-stats", ["Your board", "game stats"], ["#EF8A35", "#8A3A0C"], {
    ios: (b) => card("stats", { x: 20, top: 172, width: 362, from: 0.176, to: 0.888, ratio: PHONE }) + box("orchard", 70, b, 142, 32) + box("lantern", 334, b, 142, -32) + box("ember", 202, b, 112, -20),
    android: (b) => card("stats", { x: 24, top: 122, width: 312, from: 0.176, to: 0.648, ratio: PHONE }) + box("orchard", 72, b, 170, 32) + box("lantern", 290, b, 170, -32) + box("ember", 182, b, 134, -20),
  }],
  ["07-year", ["Share your year", "in games"], ["#E8A21C", "#8A4B08"], {
    ios: (b) => card("year", { x: 47, top: 172, width: 308, ratio: RATIO.year, tilt: -2 }) + box("lantern", 60, b, 116, 32) + meeple(202, b - 2, 88) + box("clockwork", 344, b, 116, -32),
    android: (b) => box("lantern", 34, b, 126, 32) + box("clockwork", 328, b, 126, -32) + card("year", { x: 58, top: 124, width: 244, ratio: RATIO.year, tilt: -2 }),
  }],
]

const pngRatio = (name) => { const b = readFileSync(path.join(here, `screens/${name}.png`)); return b.readUInt32BE(20) / b.readUInt32BE(16) }
const RATIO = Object.fromEntries(Object.keys(screens).map((name) => [name, pngRatio(name)]))

const head = `<meta name="viewport" content="width=device-width,initial-scale=1"><link href="https://fonts.googleapis.com/css2?family=Lora:wght@700&display=block" rel="stylesheet">`
const backdrop = ([light, dark]) => `radial-gradient(120% 62% at 50% 34%,${light},${dark})`

const browser = await chromium.launch({ channel: "chrome" })
// zoom, not a device scale: Chrome draws 3D layers at layout size, which left the box art soft.
async function shoot(file, width, height, scale, background, body) {
  const page = await (await browser.newContext({ viewport: { width: width * scale, height: height * scale }, deviceScaleFactor: 1 })).newPage()
  await page.setContent(`${head}<body style="zoom:${scale};margin:0;width:${width}px;height:${height}px;overflow:hidden;position:relative;background:${background}">${body}</body>`)
  await page.evaluate(async () => {
    await document.fonts.load("700 38px Lora")
    if (!document.fonts.check("700 38px Lora")) throw new Error("Caption font did not load")
    await Promise.all(Array.from(document.images, (image) => image.decode()))
    for (const line of document.querySelectorAll("h1 span")) if (line.getBoundingClientRect().width > innerWidth * 0.94) throw new Error(`Caption line is too wide: ${line.textContent}`)
  })
  await page.screenshot({ path: file })
  await page.close()
}
const only = process.argv[2]
for (const [store, { w, h, top, size, board, out }] of Object.entries(STORES)) {
  if (only && only !== store) continue
  const dir = path.join(here, out)
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })
  for (const [name, lines, colours, layout] of SLIDES) {
    const caption = `<h1 style="position:absolute;left:0;right:0;top:${top}px;margin:0;text-align:center;color:#fff;font:700 ${size}px/1.06 Lora,serif;letter-spacing:-.015em;text-shadow:0 2px 0 rgba(0,0,0,.18),0 4px 18px rgba(0,0,0,.35)">${lines.map((line) => `<span style="display:inline-block;white-space:nowrap">${line}</span>`).join("<br>")}</h1>`
    await shoot(path.join(dir, `${name}.png`), w, h, 3, backdrop(colours), shelfBoard(board) + caption + layout[store](board - 6))
  }
}
if (!only || only === "feature") {
  const b = 40
  await shoot(path.join(here, "android/en-GB/feature-graphic.png"), 1024, 500, 1, backdrop(["#2F8A62", "#0B2E20"]), shelfBoard(48)
    + `<h1 style="position:absolute;left:0;right:0;top:44px;margin:0;text-align:center;color:#fff;font:700 70px/1.06 Lora,serif;letter-spacing:-.015em;text-shadow:0 3px 0 rgba(0,0,0,.2),0 6px 22px rgba(0,0,0,.4)"><span style="display:inline-block">What shall we play tonight?</span></h1>`
    + box("orchard", 84, b, 180, 32) + box("ember", 944, b, 180, -32) + box("salt", 266, b, 222, 28) + box("lantern", 752, b, 222, -28) + box("harbour", 496, b, 290, -22) + meeple(622, b - 6, 86))
}
await browser.close()
