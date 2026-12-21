// Pro plans and the wording the stores require beside a price.

import { STORE_BRAND, type StoreBrand } from "./store-brand"

export type PlanId = "lifetime" | "yearly"

export type PlanOffer = {
  id: PlanId
  // Localised price string from the store.
  price: string
  // Opaque handle the purchase layer needs to buy this plan.
  handle: unknown
}

export type PlanCopy = { name: string; period: string; renews: boolean; summary: string }

export function planCopy(brand: StoreBrand): Record<PlanId, PlanCopy> {
  return {
    lifetime: {
      name: "Pro Lifetime",
      period: "one-time purchase",
      renews: false,
      summary: "Pay once and keep Pro on your account. No subscription.",
    },
    yearly: {
      name: "Pro Yearly",
      period: "per year, renews automatically",
      renews: true,
      summary: `Billed every year until you cancel. Cancel any time in your ${brand.account}.`,
    },
  }
}

export function subscriptionTerms(brand: StoreBrand): string {
  return "Pro Yearly is an auto-renewing subscription. " +
    `Payment is charged to your ${brand.account} when you confirm the purchase. ` +
    brand.renewalNotice +
    `Manage or cancel it in ${brand.manage}. ` +
    "Pro Lifetime is a one-time purchase and does not renew."
}

export const PLAN_COPY = planCopy(STORE_BRAND)

export const SUBSCRIPTION_TERMS = subscriptionTerms(STORE_BRAND)

export const LAPSE_NOTE =
  "If Pro ends, nothing you made with it is deleted: your custom scoresheets, rankings and plays stay readable. " +
  "The Pro tools lock until you buy Pro again."

export type ProStatus = {
  pro: boolean
  source: "purchase" | "grant" | null
  plan: string | null
  expiresAt: string | null
}

export function describeProStatus(status: ProStatus): { headline: string; detail: string } {
  if (!status.pro) return { headline: "You’re on Free", detail: "Free features stay available on your account." }
  if (status.source === "grant") return { headline: "Pro is active", detail: "Pro was added to your account by ShelfPick." }
  if (status.plan === "LIFETIME") return { headline: "Pro Lifetime is active", detail: "You own Pro. It never expires." }
  if (status.plan === "YEARLY" && status.expiresAt) {
    const date = new Date(status.expiresAt)
    const when = Number.isNaN(date.getTime())
      ? "the end of the current period"
      : date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })
    return { headline: "Pro Yearly is active", detail: `Current period ends on ${when}. Renews automatically unless cancelled.` }
  }
  return { headline: "Pro is active", detail: "All benefits below are available on your account." }
}
