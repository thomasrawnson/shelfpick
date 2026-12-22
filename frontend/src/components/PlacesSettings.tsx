import { useEffect, useRef, useState, type FormEvent } from "react"

import { createPlace, deletePlace, getPlaces, setPlaceHome, type Place } from "../api/client"
import { PLACE_NAME_MAX_LENGTH, orderPlaces, placePlaysLabel } from "../places"
import SavedCopyNotice from "./offline/SavedCopyNotice"
import ConfirmSheet from "./ui/ConfirmSheet"
import RetryNotice from "./ui/RetryNotice"
import Skeleton from "./ui/Skeleton"

type Loaded = { attempt: number; places: Place[] | null }

// Settings → Places: the places you play at, which one is home, adding and removing them. The location
// picker in Log play offers these. Removing a place only stops it being offered; plays keep their location.
function PlacesSettings() {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [name, setName] = useState("")
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")
  const [removing, setRemoving] = useState<Place | null>(null)
  const pending = useRef(false)

  useEffect(() => {
    let active = true
    getPlaces().then(
      (places) => { if (active) setLoaded({ attempt, places: orderPlaces(places) }) },
      (err: unknown) => {
        console.error(err)
        if (active) setLoaded({ attempt, places: null })
      },
    )
    return () => { active = false }
  }, [attempt])

  const current = loaded?.attempt === attempt ? loaded : null
  const places = current?.places ?? null

  // One change at a time; the list is then read again so play counts and order come from the server.
  async function run(key: string, change: () => Promise<string>) {
    if (pending.current) return
    pending.current = true
    setBusy(key)
    setMessage("")
    setError("")
    try {
      const done = await change()
      const fresh = orderPlaces(await getPlaces())
      setLoaded({ attempt, places: fresh })
      setMessage(done)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.")
    } finally {
      pending.current = false
      setBusy(null)
    }
  }

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) {
      setError("Enter a place name.")
      return
    }
    void run("add", async () => {
      const { place, created } = await createPlace(trimmed)
      setName("")
      return created ? `Added ${place.name}.` : `${place.name} is already in your places.`
    })
  }

  function toggleHome(place: Place) {
    void run(`home-${place.id}`, async () => {
      const changed = await setPlaceHome(place.id, !place.is_home)
      return changed.is_home ? `${changed.name} is your home place.` : `${changed.name} is no longer your home place.`
    })
  }

  function remove(place: Place) {
    // The sheet closes either way, so a failure message is not hidden behind it.
    void run(`remove-${place.id}`, async () => {
      await deletePlace(place.id)
      return `Removed ${place.name}. Plays there keep their location.`
    }).then(() => setRemoving(null))
  }

  return <>
    <p className="settings-field-note places-intro">
      Choose a place when you log a play. A new play starts at your home place, unless that game was last played somewhere else.
    </p>

    <form className="setup-card places-add" onSubmit={add} noValidate>
      <label className="setup-label" htmlFor="place-name">Add a place</label>
      <div className="places-add-row">
        <input id="place-name" className="setup-input" value={name} maxLength={PLACE_NAME_MAX_LENGTH}
          placeholder="e.g. The Dice Cup" autoComplete="off" disabled={busy !== null}
          onChange={(event) => { setName(event.target.value); setError("") }} />
        <button type="submit" className="primary-button" disabled={busy !== null}>
          {busy === "add" ? "Adding…" : "Add"}
        </button>
      </div>
    </form>

    <div className="places-status" aria-live="polite">
      {message && <p className="setup-success" role="status">{message}</p>}
    </div>
    {error && <p className="error-message" role="alert">{error}</p>}

    <SavedCopyNotice names={["places"]} what="your places" />

    {current === null && <Skeleton rows={3} label="Loading your places" />}

    {current !== null && places === null && (
      <RetryNotice message="Couldn't load your places." onRetry={() => setAttempt((value) => value + 1)} />
    )}

    {places !== null && places.length === 0 && (
      <div className="settings-info-panel places-empty">
        <h2>No places yet</h2>
        <p>Add one above, or type a location when you log a play and it will be saved here.</p>
      </div>
    )}

    {places !== null && places.length > 0 && (
      <section className="settings-section" aria-labelledby="places-list-title">
        <h2 id="places-list-title">Your places</h2>
        <ul className="settings-list places-list">
          {places.map((place) => (
            <li key={place.id} className="places-row">
              <span className="places-row-body">
                <span className="places-row-name">
                  {place.name}
                  {place.is_home && <span className="places-home-tag">Home</span>}
                </span>
                <span className="places-row-detail">{placePlaysLabel(place.play_count)}</span>
              </span>
              <span className="places-row-actions">
                <button type="button" className="text-action" disabled={busy !== null}
                  aria-label={place.is_home ? `Stop using ${place.name} as home` : `Make ${place.name} home`}
                  onClick={() => toggleHome(place)}>
                  {busy === `home-${place.id}` ? "Saving…" : place.is_home ? "Clear home" : "Make home"}
                </button>
                <button type="button" className="text-action places-remove" disabled={busy !== null}
                  aria-label={`Remove ${place.name}`} onClick={() => { setError(""); setRemoving(place) }}>
                  Remove
                </button>
              </span>
            </li>
          ))}
        </ul>
      </section>
    )}

    {removing && (
      <ConfirmSheet
        title={`Remove ${removing.name}?`}
        confirmLabel="Remove place"
        busyLabel="Removing…"
        busy={busy === `remove-${removing.id}`}
        onConfirm={() => remove(removing)}
        onCancel={() => setRemoving(null)}
      >
        It won't be offered when you log a play{removing.is_home ? " and you'll have no home place" : ""}. Plays already logged there keep their location.
      </ConfirmSheet>
    )}
  </>
}

export default PlacesSettings
