// Checks the store text and images in this folder. Reads local files only.
// Run: node docs/marketing/sp-store-02/check.mjs
import { createHash } from "node:crypto"
import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = path.dirname(fileURLToPath(import.meta.url))
const read = (file) => readFileSync(path.join(root, file), "utf8")
let failed = 0
const check = (what, pass, detail = "") => {
  if (!pass) failed += 1
  console.log(`${pass ? "ok  " : "FAIL"} ${what}${detail ? ` (${detail})` : ""}`)
}

const LIMITS = [
  ["ios/en-GB/name.txt", 30], ["ios/en-GB/subtitle.txt", 30], ["ios/en-GB/keywords.txt", 100],
  ["ios/en-GB/promotional-text.txt", 170], ["ios/en-GB/promotional-text-from-february.txt", 170],
  ["ios/en-GB/description.txt", 4000],
  ["android/en-GB/title.txt", 30], ["android/en-GB/short-description.txt", 80], ["android/en-GB/full-description.txt", 4000],
]
for (const [file, limit] of LIMITS) {
  const text = read(file)
  check(`${file} fits`, [...text].length <= limit && text === text.trim(), `${[...text].length} of ${limit}`)
}

const apple = read("ios/en-GB/description.txt")
const google = ["title", "short-description", "full-description"].map((name) => read(`android/en-GB/${name}.txt`)).join("\n")
const words = read("ios/en-GB/keywords.txt").split(",")
const named = `${read("ios/en-GB/name.txt")} ${read("ios/en-GB/subtitle.txt")}`.toLowerCase().match(/[a-z]+/g)
check("keywords: single words, no spaces, no repeats", words.every((word) => /^[a-z]+$/.test(word)) && new Set(words).size === words.length)
check("keywords: none repeat the name or subtitle", words.every((word) => !named.includes(word)))
check("Google text has no Pro, Apple or billing wording", !/\bPro\b|Apple|App Store|iPhone|subscription|purchase|BG Stats/i.test(google))
check("no capital-letter headings", ![apple, google].some((text) => /^[A-Z' ()]{8,}$/m.test(text)))
for (const link of ["https://plutonightlabs.com/shelfpick/terms/", "https://plutonightlabs.com/shelfpick/privacy/"]) {
  check(`both descriptions link ${link}`, apple.includes(link) && google.includes(link))
}
const live = read("live-2026-12-30/apple/description.txt")
const legal = live.slice(live.indexOf("Everything above is free"))
check("Apple Pro, billing and legal text is unchanged from live", legal.length > 500 && apple.endsWith(legal))
for (const line of read("android/en-GB/alt-text.txt").split("\n")) {
  const text = line.slice(line.indexOf(": ") + 2)
  check(`alt text ${line.split(":")[0]}`, text.length <= 140, `${text.length} of 140`)
}

const png = (file, width, height, maxBytes) => {
  const data = readFileSync(path.join(root, file))
  // PNG header: width, height, bit depth, then colour type 2, which is RGB without alpha.
  check(file, data.readUInt32BE(16) === width && data.readUInt32BE(20) === height && data[24] === 8 && data[25] === 2 && data.length < maxBytes,
    `${data.readUInt32BE(16)}x${data.readUInt32BE(20)}, colour type ${data[25]}, ${Math.round(data.length / 1000)} KB`)
  return createHash("sha256").update(data).digest("hex")
}
for (const [store, width, height] of [["ios", 1206, 2622], ["android", 1080, 1920]]) {
  const dir = `${store}/en-GB/screenshots`
  const files = readdirSync(path.join(root, dir)).filter((file) => file.endsWith(".png")).sort()
  const hashes = files.map((file) => png(`${dir}/${file}`, width, height, 8e6))
  check(`${store}: seven different images`, files.length === 7 && new Set(hashes).size === 7)
}
png("android/en-GB/feature-graphic.png", 1024, 500, 15e6)
console.log(failed ? `${failed} failed` : "All checks passed")
process.exitCode = failed ? 1 : 0
