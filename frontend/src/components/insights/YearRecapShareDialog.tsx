import { useEffect, useRef, useState } from "react"
import type { YearRecap } from "../../api/client"
import { resolveExportCoverArtworkPermission } from "../../export-artwork-policy"
import { requestReviewAfter } from "../../review-prompt"
import { renderYearRecapCard } from "../../year-recap-card"
import { yearRecapAltText, yearRecapFileName } from "../../year-recap"
import { CAN_DOWNLOAD_IMAGE, SHARE_FAILED_MESSAGE, canShareImage, downloadImage, isShareCancellation, shareImage } from "../../share-image"

type Props = { recap: YearRecap; onClose: () => void }

function YearRecapShareDialog({ recap, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [includeNames, setIncludeNames] = useState(false)
  const [blob, setBlob] = useState<Blob | null>(null)
  const [previewUrl, setPreviewUrl] = useState("")
  const [generating, setGenerating] = useState(true)
  const [error, setError] = useState("")
  const [status, setStatus] = useState("")
  const [attempt, setAttempt] = useState(0)

  useEffect(() => { dialogRef.current?.showModal(); dialogRef.current?.focus() }, [])
  useEffect(() => {
    let active = true
    void resolveExportCoverArtworkPermission()
      .then(allowCovers => renderYearRecapCard(recap, includeNames, allowCovers))
      .then(nextBlob => {
      if (!active) return
      const nextUrl = URL.createObjectURL(nextBlob)
      setBlob(nextBlob)
      setPreviewUrl(previous => {
        if (previous) URL.revokeObjectURL(previous)
        return nextUrl
      })
    }).catch(() => {
      if (active) setError("Couldn't generate the image. Try again.")
    }).finally(() => {
      if (active) setGenerating(false)
    })
    return () => { active = false }
  }, [recap, includeNames, attempt])
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl) }, [previewUrl])

  const fileName = yearRecapFileName(recap.year)
  const file = blob && typeof File === "function"
    ? new File([blob], fileName, { type: "image/png" })
    : null
  const shareAvailable = canShareImage(file)

  function retry() {
    setGenerating(true)
    setError("")
    setStatus("")
    setAttempt(current => current + 1)
  }

  function toggleNames(checked: boolean) {
    setGenerating(true)
    setError("")
    setStatus("")
    setIncludeNames(checked)
  }

  function download() {
    if (!previewUrl) return
    downloadImage(previewUrl, fileName)
    setStatus("Image downloaded. Nothing was posted automatically.")
  }

  async function share() {
    if (!canShareImage(file)) return
    setStatus("")
    try {
      await shareImage(file, `${recap.year} ShelfPick Year in Review`)
      setStatus("Share sheet closed. ShelfPick did not post the image itself.")
      void requestReviewAfter("recap_shared")
    } catch (shareError) {
      if (isShareCancellation(shareError)) {
        setStatus("Sharing cancelled.")
        return
      }
      setError(SHARE_FAILED_MESSAGE)
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="play-share-dialog year-recap-share-dialog"
      tabIndex={-1}
      aria-labelledby="year-recap-share-title"
      onCancel={event => { event.preventDefault(); dialogRef.current?.close() }}
      onClose={onClose}
    >
      <div className="play-share-header">
        <h2 id="year-recap-share-title">Share {recap.year}</h2>
        <button type="button" className="ghost-button" onClick={() => dialogRef.current?.close()}>Close</button>
      </div>
      <div className="play-share-layout">
        <div className="play-share-preview year-recap-share-preview" aria-live="polite" aria-busy={generating}>
          {generating && <p role="status">Generating preview…</p>}
          {!generating && error && (
            <div className="play-share-error">
              <p role="alert">{error}</p>
              <button type="button" className="secondary-button" onClick={retry}>Retry</button>
            </div>
          )}
          {!generating && !error && previewUrl && <img src={previewUrl} alt={yearRecapAltText(recap, includeNames)} />}
        </div>
        <div className="play-share-options">
          <fieldset>
            <legend>Include in image</legend>
            <label>
              <input
                type="checkbox"
                checked={includeNames}
                disabled={recap.co_players.length === 0}
                onChange={event => toggleNames(event.target.checked)}
              />
              Player names{recap.co_players.length === 0 ? " (none recorded)" : ""}
            </label>
          </fieldset>
          <p className="play-share-privacy">
            Player names start hidden. Photos, scores, locations and email addresses are never included.
          </p>
          <div className="play-share-actions">
            {shareAvailable && <button type="button" className="primary-button" disabled={generating || Boolean(error)} onClick={() => void share()}>Share image</button>}
            {CAN_DOWNLOAD_IMAGE && <button type="button" className={shareAvailable ? "secondary-button" : "primary-button"} disabled={generating || Boolean(error)} onClick={download}>Download image</button>}
          </div>
          {status && <p className="success-message" role="status">{status}</p>}
        </div>
      </div>
    </dialog>
  )
}

export default YearRecapShareDialog
