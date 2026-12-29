import type { BGGSearchResult } from "../api/client"
import { editionFacts } from "../add-game-state"
import ResilientGameArtwork from "./ResilientGameArtwork"

// A BoardGameGeek search result: cover, title, then year, publisher and expansion, so editions are easy to tell apart.
export default function SearchResultInfo({ result }: { result: BGGSearchResult }) {
  return (
    <span className="search-result-info">
      <span className="search-result-cover">
        <ResilientGameArtwork src={result.thumbnail_url} alt="" gameName={result.name} loading="lazy" />
      </span>
      <span className="search-result-text">
        <strong>{result.name}</strong>
        <span>{editionFacts(result).join(" · ") || "Year unknown"}</span>
      </span>
    </span>
  )
}
