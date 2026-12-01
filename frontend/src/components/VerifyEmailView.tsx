import { useEffect, useState } from "react"

import { confirmEmailVerification } from "../api/client"
import BrandLogo from "./ui/BrandLogo"

type Outcome =
  | { status: "verifying" | "verified" | "invalid" }
  | { status: "failed"; message: string }

// Opened from the sign-up email, usually in a phone browser by someone who uses the app,
// so the page sends people back to the app and keeps web sign-in secondary.
export default function VerifyEmailView() {
  const token = new URLSearchParams(window.location.search).get("token")
  const [outcome, setOutcome] = useState<Outcome>({ status: token ? "verifying" : "invalid" })

  useEffect(() => {
    if (!token) return
    confirmEmailVerification(token)
      .then(() => setOutcome({ status: "verified" }))
      .catch((err) => {
        const message = err instanceof Error ? err.message : "Verification failed"
        setOutcome(/invalid|expired/i.test(message) ? { status: "invalid" } : { status: "failed", message })
      })
  }, [token])

  return <section className="auth-screen"><div className="auth-card">
    <header className="auth-header">
      <BrandLogo />
      <h1>{outcome.status === "verified" ? "Email verified" : "Email verification"}</h1>
    </header>
    <div role="status">
      {outcome.status === "verifying" && <p className="subtitle">Verifying your email...</p>}
      {outcome.status === "verified" && <p className="auth-lead">Open ShelfPick on your phone and sign in.</p>}
    </div>
    {outcome.status === "invalid" && <>
      <p className="error-message" role="alert">This verification link is invalid, expired or already used.</p>
      <p className="auth-lead">Already verified? Open ShelfPick on your phone and sign in.</p>
      <p className="auth-guidance">Need a new link? In ShelfPick, choose Register and sign up again with the same email address. Your original password still applies.</p>
    </>}
    {outcome.status === "failed" && <>
      <p className="error-message" role="alert">{outcome.message}</p>
      <p className="auth-guidance">Open the link in your email again to retry.</p>
    </>}
    {outcome.status !== "verifying" && <a className="auth-web-link" href="/login">Using ShelfPick on the web? Log in</a>}
  </div></section>
}
