import { useEffect, useState } from "react"

type Result<T> = { key: string; data: T | null; error: Error | null }

// The last answer for each request, kept for this session. Coming back to a tab shows it at once while a fresh
// request runs, instead of a skeleton on every visit.
const lastAnswers = new Map<string, unknown>()

// Signing out or deleting the account must not leave one person's numbers for the next.
export function clearRememberedStats() { lastAnswers.clear() }

// Loads one stats resource. `key` must change whenever the request does; the
// request in flight is aborted when it does, and `retry` repeats it.
export function useStats<T>(key: string, load: (signal: AbortSignal) => Promise<T>) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<Result<T> | null>(null)
  const fullKey = `${key}#${attempt}`

  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal).then(
      data => {
        if (controller.signal.aborted) return
        lastAnswers.set(key, data)
        setResult({ key: fullKey, data, error: null })
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setResult({ key: fullKey, data: null, error: error instanceof Error ? error : new Error("Request failed") })
        }
      },
    )
    return () => controller.abort()
    // `load` is a fresh closure each render; `fullKey` identifies the request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullKey])

  const current = result?.key === fullKey ? result : null
  const remembered = lastAnswers.has(key) ? lastAnswers.get(key) as T : null
  return {
    data: current?.data ?? (current?.error ? null : remembered),
    error: current?.error ?? null,
    loading: current === null && remembered === null,
    retry: () => setAttempt(value => value + 1),
  }
}
