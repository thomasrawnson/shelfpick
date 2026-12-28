import { useEffect, useRef, useState } from "react"
import type { Game, GamePlay } from "../../api/client"
import { resolveExportCoverArtworkPermission } from "../../export-artwork-policy"
import {
  buildShareCardContent,
  DEFAULT_SHARE_PRIVACY,
  renderPlayShareCard,
  shareFileName,
  type SharePrivacyOptions,
} from "../../share-card"
import { CAN_DOWNLOAD_IMAGE, SHARE_FAILED_MESSAGE, canShareImage, downloadImage, isShareCancellation, shareImage } from "../../share-image"

type Props = { game: Game; play: GamePlay; onClose: () => void }

function PlayShareDialog({ game, play, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [privacy, setPrivacy] = useState<SharePrivacyOptions>(DEFAULT_SHARE_PRIVACY)
  const [blob, setBlob] = useState<Blob | null>(null)
  const [previewUrl, setPreviewUrl] = useState("")
  const [generating, setGenerating] = useState(true)
  const [error, setError] = useState("")
  const [status, setStatus] = useState("")
  const generation = useRef(0)

  useEffect(() => {
    dialogRef.current?.showModal()
    dialogRef.current?.focus()
  }, [])

  useEffect(() => {
    const current = ++generation.current
    let active = true
    void resolveExportCoverArtworkPermission()
      .then(allowCoverArtwork => renderPlayShareCard(
        game,
        play,
        privacy,
        allowCoverArtwork,
      )).then(nextBlob => {
      if (!active || generation.current !== current) return
      const nextUrl = URL.createObjectURL(nextBlob)
      setBlob(nextBlob)
      setPreviewUrl(previous => { if (previous) URL.revokeObjectURL(previous); return nextUrl })
    }).catch(() => {
      if (active && generation.current === current) setError("Couldn't generate the image. Try again.")
    }).finally(() => {
      if (active && generation.current === current) setGenerating(false)
    })
    return () => { active = false }
  }, [game, play, privacy])

  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl) }, [previewUrl])

  const content = buildShareCardContent(game, play, privacy)
  const fileName = shareFileName(game.name)
  const file = blob && typeof File === "function"
    ? new File([blob], fileName, { type: "image/png" })
    : null
  const shareAvailable = canShareImage(file)

  function updatePrivacy(key: keyof SharePrivacyOptions, value: boolean) {
    setGenerating(true)
    setError("")
    setStatus("")
    setPrivacy(current => ({ ...current, [key]: value }))
  }

  function retry() {
    setGenerating(true)
    setError("")
    setPrivacy(current => ({ ...current }))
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
      await shareImage(file, `${game.name} play`)
      setStatus("Share sheet closed. ShelfPick did not post the image itself.")
    } catch (shareError) {
      if (isShareCancellation(shareError)) {
        setStatus("Sharing cancelled.")
        return
      }
      setError(SHARE_FAILED_MESSAGE)
    }
  }

  function close() {
    dialogRef.current?.close()
  }

  return (
    <dialog
      ref={dialogRef}
      className="play-share-dialog"
      tabIndex={-1}
      aria-labelledby="play-share-title"
      onCancel={event => { event.preventDefault(); close() }}
      onClose={onClose}
    >
      <div className="play-share-header">
        <h2 id="play-share-title">Share this play</h2>
        <button type="button" className="ghost-button" onClick={close}>Close</button>
      </div>

      <div className="play-share-layout">
        <div className="play-share-preview" aria-live="polite" aria-busy={generating}>
          {generating && <p role="status">Generating preview…</p>}
          {!generating && error && <div className="play-share-error"><p role="alert">{error}</p><button type="button" className="secondary-button" onClick={retry}>Retry</button></div>}
          {!generating && !error && previewUrl && (
            <img
              src={previewUrl}
              alt={`Share image for ${content.title}, played ${content.date}${content.duration ? `, ${content.duration}` : ""}${content.location ? `, at ${content.location}` : ""}.`}
            />
          )}
        </div>

        <div className="play-share-options">
          <fieldset>
            <legend>Include in image</legend>
            <label><input type="checkbox" checked={privacy.includePlayerNames} onChange={event => updatePrivacy("includePlayerNames", event.target.checked)} />Player names</label>
            <label><input type="checkbox" checked={privacy.includeScores} onChange={event => updatePrivacy("includeScores", event.target.checked)} />Scores</label>
            <label><input type="checkbox" checked={privacy.includeLocation} disabled={!play.location} onChange={event => updatePrivacy("includeLocation", event.target.checked)} />Location{!play.location ? " (not recorded)" : ""}</label>
          </fieldset>
          <p className="play-share-privacy">Names and location start hidden. Account details and email addresses are never included.</p>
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

export default PlayShareDialog
