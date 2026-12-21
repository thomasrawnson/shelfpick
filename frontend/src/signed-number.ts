// The iPhone number pads have no minus key, so number boxes that may hold a
// negative value get a ± button that flips the sign of the typed text.
export function flipSign(text: string): string {
  const trimmed = text.trim()
  if (trimmed.startsWith("-")) return trimmed.slice(1)
  return `-${trimmed}`
}
