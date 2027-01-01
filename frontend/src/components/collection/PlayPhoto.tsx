import { useEffect, useState } from "react"

import type { GamePlay } from "../../api/client"
import { usePlaySync } from "../../offline/play-sync-context"
import { photoKey, readPlayPhoto } from "../../play-photos"

// The photo kept on this phone for a play, or nothing.
function PlayPhoto({ play, alt }: { play: GamePlay; alt: string }) {
  const { userId } = usePlaySync()
  const [photo, setPhoto] = useState<string | null>(null)

  // Read again whenever the history reloads, since an edit can change the photo.
  useEffect(() => {
    let current = true
    readPlayPhoto(userId, photoKey(play))
      .then((next) => { if (current) setPhoto(next) })
      .catch((err) => console.error(err))
    return () => { current = false }
  }, [play, userId])

  return photo && <img className="recent-play-photo" src={photo} alt={alt} />
}

export default PlayPhoto
