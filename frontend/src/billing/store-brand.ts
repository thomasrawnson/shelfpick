import { Capacitor } from "@capacitor/core"

// The store the purchase sheet belongs to, named the way that store names itself. Wording that sits
// beside a price must match the store the person is paying through.
export type StoreBrand = {
  // "the App Store" / "Google Play", as used mid-sentence: "Couldn't load plans from ...".
  store: string
  // The same name opening a sentence: "The App Store couldn't ...".
  storeStart: string
  // Whose account is charged.
  account: string
  // Where a subscription is managed, as a menu path.
  manage: string
  // Fallback link to the store's subscription page when RevenueCat gives none.
  subscriptionsUrl: string
  // How the store words the renewal cut-off.
  renewalNotice: string
}

const APPLE: StoreBrand = {
  store: "the App Store",
  storeStart: "The App Store",
  account: "Apple Account",
  manage: "Settings > Apple Account > Subscriptions",
  subscriptionsUrl: "https://apps.apple.com/account/subscriptions",
  renewalNotice:
    "It renews every year at the price shown unless you cancel at least 24 hours before the end of the current period, " +
    "and your account is charged for renewal within 24 hours before that period ends. ",
}

const GOOGLE: StoreBrand = {
  store: "Google Play",
  storeStart: "Google Play",
  account: "Google Account",
  manage: "Google Play > Payments & subscriptions > Subscriptions",
  subscriptionsUrl: "https://play.google.com/store/account/subscriptions",
  renewalNotice:
    "It renews every year at the price shown unless you cancel before the end of the current period. ",
}

// Android sells through Google Play; iOS and the browser preview use Apple's wording.
export function storeBrandFor(platform: string): StoreBrand {
  return platform === "android" ? GOOGLE : APPLE
}

export const STORE_BRAND = storeBrandFor(Capacitor.getPlatform())
