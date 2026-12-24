import { Capacitor } from "@capacitor/core"

// Public store listings for com.plutonightlabs.shelfpick. Plain links only:
// no campaign, affiliate or tracking parameters, and nothing is sent by the app.
export const APP_STORE_URL = "https://apps.apple.com/app/id6833957995"
export const GOOGLE_PLAY_URL = "https://play.google.com/store/apps/details?id=com.plutonightlabs.shelfpick"

export type ReviewLink = { url: string; opensIn: string }

// Where "Leave a review" goes: Google Play in the Android app or an Android browser, else the App Store.
export function reviewLinkFor(platform: string, userAgent: string): ReviewLink {
  return platform === "android" || (platform === "web" && /Android/i.test(userAgent))
    ? { url: GOOGLE_PLAY_URL, opensIn: "opens Google Play" }
    : { url: `${APP_STORE_URL}?action=write-review`, opensIn: "opens the App Store" }
}

export const REVIEW_LINK = reviewLinkFor(Capacitor.getPlatform(), typeof navigator === "undefined" ? "" : navigator.userAgent)
