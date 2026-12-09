import {
  StrictMode,
} from "react"

import {
  createRoot,
} from "react-dom/client"

import {
  BrowserRouter,
} from "react-router-dom"

import {
  registerSW,
} from "virtual:pwa-register"

import { Capacitor } from "@capacitor/core"

import App
  from "./App.tsx"
import AnalyticsChoice from "./components/AnalyticsChoice.tsx"
import AppErrorBoundary from "./components/AppErrorBoundary.tsx"

import { startAnalytics } from "./analytics"
import { startNativeBack } from "./native-back.ts"

import "./index.css"

startAnalytics()
startNativeBack()

if (Capacitor.isNativePlatform()) {
  if (Capacitor.getPlatform() === "ios") document.documentElement.dataset.nativeIos = "true"
  document.querySelector('meta[name="viewport"]')?.setAttribute(
    "content",
    "width=device-width, initial-scale=1.0, viewport-fit=cover",
  )
}


if (!Capacitor.isNativePlatform()) registerSW({
  immediate: true,

  onRegisteredSW(
    _swUrl,
    registration,
  ) {
    if (!registration) {
      return
    }

    window.setInterval(
      () => {
        registration
          .update()
          .catch(
            (error) => {
              console.warn(
                "Service worker update check failed",
                error,
              )
            },
          )
      },
      60 * 60 * 1000,
    )
  },

  onRegisterError(error) {
    console.error(
      "Service worker registration failed",
      error,
    )
  },
})


createRoot(
  document.getElementById(
    "root",
  )!,
).render(
  <StrictMode>
    <AnalyticsChoice />
    <AppErrorBoundary>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </AppErrorBoundary>
  </StrictMode>,
)
