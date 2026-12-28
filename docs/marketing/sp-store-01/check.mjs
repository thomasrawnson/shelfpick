// Checks the copy and screenshots in this folder and rewrites MANIFEST.md. Reads local files only.
// Run: node docs/marketing/sp-store-01/check.mjs
import { createHash } from "node:crypto"
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = path.dirname(fileURLToPath(import.meta.url))
const live = "Public store page, checked 27 Dec 2026"
const fields = [
  { store: "Apple", name: "App name", file: "ios/en-GB/name.txt", limit: 30, current: "ShelfPick: Board Game Picker", source: live, why: "No change. Says what the app does." },
  { store: "Apple", name: "Subtitle", file: "ios/en-GB/subtitle.txt", limit: 30, current: "Collection, plays & group vote", source: live, why: "No change. Adds the three jobs the name leaves out." },
  { store: "Apple", name: "Promotional text", file: "ios/en-GB/promotional-text.txt", limit: 170, current: "Your 2026 Year in Review is here. Pick tonight’s game, let friends vote on their phones and log every play. Free with an account; optional ShelfPick Pro.", source: live, why: "Evergreen replacement. Switch on 1 February 2027, once the Year in Review campaign ends." },
  { store: "Apple", name: "Keywords", file: "ios/en-GB/keywords.txt", limit: 100, bytes: true, current: "Not public. The last plan in this repository is “game night,game picker,play tracker,score tracker,scoresheet,stats,recap,decide,random,friends,shelf”; read the real field in App Store Connect first.", source: "fastlane/store_listing.rb and docs/marketing/custom-product-pages.md", why: "Keeps the four phrases the custom pages use. Swaps recap, friends and shelf for tabletop and library. See Keywords in README.md." },
  { store: "Apple", name: "Description", file: "ios/en-GB/description.txt", limit: 4000, current: "Same opening lines, sections in the order pick, vote, collection, plays, year, discover.", source: live, why: "Moves scores and wins up to third, to match the screenshots, and says the host needs an account. The Pro, billing, legal and BoardGameGeek text is unchanged." },
  { store: "Google", name: "Title", file: "android/en-GB/title.txt", limit: 30, current: "ShelfPick", source: live, why: "“ShelfPick” alone does not say what the app does. Matches Apple." },
  { store: "Google", name: "Short description", file: "android/en-GB/short-description.txt", limit: 80, current: "Pick your next board game, log plays and remember every game night.", source: live, why: "Adds the group vote, the clearest difference." },
  { store: "Google", name: "Full description", file: "android/en-GB/full-description.txt", limit: 4000, current: "Opens “ShelfPick helps you choose what to play…”, with voting last.", source: live, why: "Opens with the problem and puts pick, vote and scores first. No Pro or billing text, because recorded Android builds have purchases off. The BoardGameGeek credit is unchanged." },
]
const PAGE_KEYWORDS = ["game night", "game picker", "play tracker", "score tracker"]
const SHOTS = ["01-pick.png", "02-group-vote.png", "03-result.png", "04-shelf.png", "05-scoresheet.png", "06-month.png"]
const LEGAL_LINKS = ["https://plutonightlabs.com/shelfpick/terms/", "https://plutonightlabs.com/shelfpick/privacy/"]

const read = (file) => readFileSync(path.join(root, file), "utf8")
const results = []
const check = (what, pass, detail = "") => results.push({ what, pass, detail })

for (const field of fields) {
  const text = read(field.file)
  field.characters = [...text].length
  field.utf8 = Buffer.byteLength(text)
  check(`${field.store} ${field.name} within ${field.limit} ${field.bytes ? "bytes" : "characters"}`, (field.bytes ? field.utf8 : field.characters) <= field.limit, `${field.characters} characters, ${field.utf8} bytes`)
  check(`${field.store} ${field.name} has no stray whitespace`, text === text.trim() && !/[ \t]\n|\t| {2}/.test(text))
}

const keywords = read("ios/en-GB/keywords.txt").split(",")
const titleWords = `${read("ios/en-GB/name.txt")} ${read("ios/en-GB/subtitle.txt")}`.toLowerCase().match(/[a-z]+/g)
check("Keywords: no space beside a comma, no duplicates, each over two characters", keywords.every((word) => word === word.trim() && word.length > 2) && new Set(keywords).size === keywords.length)
check("Keywords: the four custom-page phrases are kept", PAGE_KEYWORDS.every((phrase) => keywords.includes(phrase)))
const repeated = keywords.filter((phrase) => phrase.split(" ").some((word) => titleWords.includes(word)))
check("Keywords: only the custom-page phrases repeat a word from the name or subtitle", repeated.every((phrase) => PAGE_KEYWORDS.includes(phrase)), repeated.join(", "))

const apple = read("ios/en-GB/description.txt")
const google = read("android/en-GB/full-description.txt")
for (const link of LEGAL_LINKS) check(`Both descriptions link ${link}`, apple.includes(link) && google.includes(link))
check("Apple description links Apple's standard terms", apple.includes("https://www.apple.com/legal/internet-services/itunes/dev/stdeula/"))
check("Google copy has no Pro, Apple or billing wording", !/\bPro\b|Apple|App Store|iPhone|subscription|purchase/i.test(google + read("android/en-GB/title.txt") + read("android/en-GB/short-description.txt")))

for (const [store, width, height] of [["ios", 1206, 2622], ["android", 1080, 1920]]) {
  const dir = path.join(root, store, "en-GB/screenshots/default")
  const files = existsSync(dir) ? readdirSync(dir).filter((file) => !file.startsWith(".")).sort() : []
  check(`${store}: exactly six ordered PNGs`, files.join() === SHOTS.join(), files.join(", "))
  const images = files.map((file) => readFileSync(path.join(dir, file)))
  // PNG header: width, height, bit depth, then colour type 2, which is RGB without alpha.
  check(`${store}: all ${width}x${height}, 8-bit RGB, no alpha, under 8 MB`, images.length > 0 && images.every((png) => png.toString("latin1", 1, 4) === "PNG" && png.readUInt32BE(16) === width && png.readUInt32BE(20) === height && png[24] === 8 && png[25] === 2 && !png.includes("tRNS") && png.length < 8e6))
  check(`${store}: all different`, new Set(images.map((png) => createHash("sha256").update(png).digest("hex"))).size === SHOTS.length)
}

const quote = (text) => text.length > 300 ? null : text
writeFileSync(path.join(root, "MANIFEST.md"), `# SP-STORE-01 manifest

Written by \`check.mjs\`. Edit the text files, then run it again.

${fields.map((field) => `## ${field.store}: ${field.name}

- **Current:** ${field.current}
- **Proposed:** ${quote(read(field.file)) ?? "see the file"}
- **File:** [${field.file}](${field.file})
- **Size:** ${field.characters} characters, ${field.utf8} bytes (limit ${field.limit} ${field.bytes ? "bytes" : "characters"})
- **Source of current value:** ${field.source}
- **Why:** ${field.why}
`).join("\n")}
## Check results

| Check | Result | Detail |
| --- | --- | --- |
${results.map(({ what, pass, detail }) => `| ${what} | ${pass ? "Pass" : "**FAIL**"} | ${detail} |`).join("\n")}
`)
for (const { what, pass, detail } of results) if (!pass) console.log(`FAIL ${what} ${detail}`)
console.log(`${results.filter(({ pass }) => pass).length} of ${results.length} checks passed`)
process.exitCode = results.every(({ pass }) => pass) ? 0 : 1
