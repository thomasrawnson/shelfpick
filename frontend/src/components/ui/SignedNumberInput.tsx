import { flipSign } from "../../signed-number"

type Props = {
  value: string
  onChange: (value: string) => void
  // Names the number, e.g. "Score for Ana". The ± button right after it is
  // "Make negative", so a label search for the box finds only the box.
  label: string
  // Hide the ± button until the box is being edited (tight rows).
  revealOnFocus?: boolean
  className?: string
  placeholder?: string
}

// A number box that can hold a negative value. iPhone number pads have no
// minus key, so a ± button flips the sign; on a keyboard, "-" still types.
export default function SignedNumberInput({ value, onChange, label, revealOnFocus = false, className, placeholder }: Props) {
  const negative = value.trim().startsWith("-")

  return (
    <span className={`signed-number${revealOnFocus ? " signed-number-reveal" : ""}`}>
      <input
        className={className}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        placeholder={placeholder}
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <button
        type="button"
        className="signed-number-sign"
        aria-label={negative ? "Make positive" : "Make negative"}
        // Keep the keyboard up: the tap must not take focus from the box.
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => onChange(flipSign(value))}
      >
        ±
      </button>
    </span>
  )
}
