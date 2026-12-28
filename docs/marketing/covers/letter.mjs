// Sets each invented game's title on its painting and writes the finished 800px box fronts next to this file.
// Usage: node docs/marketing/covers/letter.mjs   (macOS fonts, Google Chrome)
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"

const here = path.dirname(fileURLToPath(import.meta.url))
const { chromium } = createRequire(path.join(here, "../../../frontend/package.json"))("@playwright/test")

// at: where the title sits. inset: share of the painting cut from each edge, for paintings that came with a white margin.
// gap: space above or below the title. light: brightens a painting that is too dark at thumbnail size.
const COVERS = {
  "clockwork-market": { lines: ["Clockwork", "Market"], at: "top", font: "700 128px Copperplate", colour: "#FFD98A", edge: "#2A1405", light: 1.45 },
  "lantern-grove": { lines: ["Lantern", "Grove"], at: "top", font: "400 158px 'Luminari'", colour: "#FFE3A1", edge: "#1A1036", inset: 0.1 },
  "harbour-council": { lines: ["Harbour", "Council"], at: "top", font: "900 140px 'Big Caslon', 'Baskerville'", colour: "#FFF6E0", edge: "#7A2320" },
  "tiny-orchard": { lines: ["Tiny", "Orchard"], at: "top", font: "700 160px 'Chalkboard SE'", colour: "#FFFFFF", edge: "#2C6B2F" },
  "night-courier": { lines: ["Night", "Courier"], at: "bottom", font: "italic 900 150px 'Avenir Next Condensed'", colour: "#FFFFFF", edge: "#5A1B63", light: 1.2 },
  "salt-and-sail": { lines: ["Salt", "and Sail"], at: "bottom", font: "700 128px 'Phosphate', 'Rockwell'", colour: "#FFD23F", edge: "#07363F", inset: 0.07 },
  "ember-vale": { lines: ["Ember Vale"], at: "top", font: "700 146px 'Trattatello', 'Papyrus'", colour: "#FFC04D", edge: "#4A0A12", gap: 58 },
  "quiet-archive": { lines: ["Quiet", "Archive"], at: "bottom", font: "600 138px 'Didot'", colour: "#F6E3B4", edge: "#0B1B3A" },
}

const browser = await chromium.launch({ channel: "chrome" })
const page = await browser.newPage({ viewport: { width: 800, height: 800 } })
for (const [name, { lines, at, font, colour, edge, inset = 0, gap = 26, light = 1 }] of Object.entries(COVERS)) {
  const art = readFileSync(path.join(here, "art", `${name}.png`)).toString("base64")
  const size = 100 / (1 - 2 * inset)
  await page.setContent(`<body style="margin:0;width:800px;height:800px;overflow:hidden;position:relative">
    <img src="data:image/png;base64,${art}" style="position:absolute;width:${size}%;height:${size}%;left:${-inset * size}%;top:${-inset * size}%;filter:brightness(${light}) saturate(1.12)">
    <div style="position:absolute;inset:0;background:linear-gradient(to ${at === "top" ? "bottom" : "top"},${edge}CC,${edge}66 26%,transparent 46%)"></div>
    <h1 style="position:absolute;left:0;right:0;${at}:${gap}px;margin:0;text-align:center;font:${font};line-height:.94;color:${colour};
      -webkit-text-stroke:14px ${edge};paint-order:stroke fill;filter:drop-shadow(0 6px 6px rgba(0,0,0,.45))">${lines.map((line) => `<span style="display:inline-block;white-space:nowrap">${line}</span>`).join("<br>")}</h1>
    <div style="position:absolute;inset:0;box-shadow:inset 0 0 0 3px rgba(255,255,255,.16),inset 0 0 60px rgba(0,0,0,.28)"></div></body>`)
  // Shrinks a title that is wider than the box.
  await page.evaluate(async () => {
    await document.fonts.ready
    await document.images[0].decode()
    const title = document.querySelector("h1")
    const widest = Math.max(...Array.from(title.querySelectorAll("span"), (line) => line.offsetWidth))
    if (widest > 710) title.style.fontSize = `${parseFloat(getComputedStyle(title).fontSize) * 710 / widest}px`
  })
  await page.screenshot({ path: path.join(here, `${name}.jpg`), type: "jpeg", quality: 88 })
}
await browser.close()
