import { useId, useState, type KeyboardEvent } from "react"

import type { Place } from "../../api/client"
import { PLACE_NAME_MAX_LENGTH, placeChoices } from "../../places"

type Props = {
  inputId: string
  value: string
  places: Place[]
  onChange: (value: string) => void
  // Saves the typed name as a place; resolves to the saved name, or null if it couldn't be saved now.
  onAddPlace: (name: string) => Promise<string | null>
}

type Option =
  | { kind: "place"; place: Place }
  | { kind: "add"; name: string }
  | { kind: "start-adding" }

// The Location field of Log play: a text box that lists your places (home first, then the most recent)
// when it is focused, filters them as you type and offers to add what you typed as a new place. Any text
// is still saved with the play, offline too; the server saves it as a place when the play is saved.
function PlacePicker({ inputId, value, places, onChange, onAddPlace }: Props) {
  const listId = useId()
  const [open, setOpen] = useState(false)
  // Typed since the list opened: only then does the list filter, so a filled-in place still shows them all.
  const [typing, setTyping] = useState(false)
  const [adding, setAdding] = useState(false)
  const [active, setActive] = useState(-1)
  const [saving, setSaving] = useState(false)
  const [note, setNote] = useState("")

  const choices = placeChoices(adding ? [] : places, typing || adding ? value : "")
  const options: Option[] = [
    ...choices.places.map((place) => ({ kind: "place", place }) as const),
    ...(choices.add ? [{ kind: "add", name: choices.add } as const] : []),
    ...(!typing && !adding ? [{ kind: "start-adding" } as const] : []),
  ]
  const expanded = open && options.length > 0
  const optionId = (index: number) => `${listId}-option-${index}`

  function show() {
    setOpen(true)
    setTyping(false)
    setActive(-1)
  }

  function close() {
    setOpen(false)
    setTyping(false)
    setAdding(false)
    setActive(-1)
  }

  async function choose(option: Option) {
    setNote("")
    if (option.kind === "place") {
      onChange(option.place.name)
      close()
      return
    }
    if (option.kind === "start-adding") {
      onChange("")
      setAdding(true)
      // Focus stays in the field (the list never takes it), ready for the new name.
      setActive(-1)
      return
    }
    close()
    onChange(option.name)
    setSaving(true)
    const saved = await onAddPlace(option.name)
    setSaving(false)
    if (saved === null) setNote(`${option.name} will be saved as a place with this play.`)
    else {
      onChange(saved)
      setNote(`${saved} added to your places.`)
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault()
      if (!open) { show(); return }
      if (options.length === 0) return
      const step = event.key === "ArrowDown" ? 1 : -1
      setActive((current) => (current + step + options.length) % options.length)
      return
    }
    if (event.key === "Enter" && expanded && active >= 0 && options[active]) {
      event.preventDefault()
      void choose(options[active])
      return
    }
    if (event.key === "Escape" && open) {
      // Close the list, not the sheet around it.
      event.preventDefault()
      event.stopPropagation()
      close()
    }
  }

  return (
    <div
      className="place-picker"
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) close() }}
    >
      <input
        id={inputId}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={expanded && active >= 0 ? optionId(active) : undefined}
        aria-busy={saving}
        maxLength={PLACE_NAME_MAX_LENGTH}
        autoComplete="off"
        placeholder={adding ? "Name the new place" : "e.g. The Dice Cup"}
        value={value}
        onFocus={show}
        onClick={() => { if (!open) show() }}
        onKeyDown={onKeyDown}
        onChange={(event) => {
          onChange(event.target.value)
          setNote("")
          setOpen(true)
          // Clearing the field shows every place again.
          setTyping(event.target.value.trim() !== "")
          setActive(-1)
        }}
      />
      <ul id={listId} role="listbox" aria-label="Your places" className="place-picker-list" hidden={!expanded}>
        {expanded && options.map((option, index) => (
          <li
            key={option.kind === "place" ? `place-${option.place.id}` : option.kind}
            id={optionId(index)}
            role="option"
            aria-selected={index === active}
            className={`place-picker-option${index === active ? " is-active" : ""}${option.kind !== "place" ? " is-action" : ""}`}
            // Keep focus in the field so choosing does not close the list first.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => { void choose(option) }}
          >
            {option.kind === "place" && <>
              <span className="place-picker-name">{option.place.name}</span>
              {option.place.is_home && <span className="place-picker-home">Home</span>}
            </>}
            {option.kind === "add" && <span className="place-picker-name">Add “{option.name}” as a place</span>}
            {option.kind === "start-adding" && <span className="place-picker-name">Add a place</span>}
          </li>
        ))}
      </ul>
      <p className="place-picker-note" role="status">{note}</p>
    </div>
  )
}

export default PlacePicker
