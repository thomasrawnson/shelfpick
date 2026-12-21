// Start-player pick for the Log play sheet. Nothing here is saved with a play.

export type StartPlayerMark = { index: number; name: string }

type Random = () => number

const normalise = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ")

function namedIndexes(names: string[]): number[] {
  const indexes: number[] = []
  names.forEach((name, index) => { if (name.trim() !== "") indexes.push(index) })
  return indexes
}

// Index of a uniformly chosen player with a name, or null with fewer than two.
export function pickStartPlayer(names: string[], random: Random = Math.random): number | null {
  const named = namedIndexes(names)
  if (named.length < 2) return null
  return named[Math.min(named.length - 1, Math.floor(random() * named.length))]
}

// Keeps the mark on the same player when rows shift; clears it if they were removed or renamed.
export function startPlayerAfterChange(previous: StartPlayerMark | null, names: string[]): StartPlayerMark | null {
  if (!previous) return null
  const key = normalise(previous.name)
  if (key === "") return null
  if (names[previous.index] !== undefined && normalise(names[previous.index]) === key) {
    return { index: previous.index, name: names[previous.index] }
  }
  // The row at the old index changed: the player moved if exactly one row still carries their name, else they were removed or renamed.
  const matches = names.map((name, index) => (normalise(name) === key ? index : -1)).filter((index) => index >= 0)
  return matches.length === 1 ? { index: matches[0], name: names[matches[0]] } : null
}

// The rows the highlight visits, ending on `chosen`. Only named rows appear, and no row repeats back to back.
export function shuffleSequence(names: string[], chosen: number, steps: number, random: Random = Math.random): number[] {
  const named = namedIndexes(names)
  if (!named.includes(chosen) || steps < 1) return [chosen]
  // Built backwards from the choice so no row repeats back to back.
  const reversed = [chosen]
  for (let step = 1; step < steps; step += 1) {
    const options = named.length > 1 ? named.filter((index) => index !== reversed[step - 1]) : named
    reversed.push(options[Math.min(options.length - 1, Math.floor(random() * options.length))])
  }
  const sequence = reversed.reverse()
  return sequence
}
