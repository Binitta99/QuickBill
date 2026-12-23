import { useRegisterSW } from 'virtual:pwa-register/react'

// Shows a banner when a new service worker is waiting to activate.
// The user can tap "Update now" to reload with the new version.
//
// We only show the banner when:
// 1. A new SW is waiting (needRefresh = true)
// 2. The current page was served by a service worker (not a hard refresh)
//
// On a hard refresh the browser bypasses the SW and fetches directly —
// the user already has the latest files, so the banner is not needed.
const servedBySW = !!navigator.serviceWorker?.controller

export default function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(swUrl, registration) {
      // Poll for updates every 60 seconds while the app is open
      if (registration) {
        setInterval(() => {
          registration.update().catch(console.error)
        }, 60_000)
      }
      console.log('[pwa] service worker registered:', swUrl)
    },
    onRegisterError(error) {
      console.error('[pwa] service worker registration failed:', error)
    },
  })

  // Don't show if the page wasn't served by SW (hard refresh = already up to date)
  if (!needRefresh || !servedBySW) return null

  return (
    <div className="update-banner" role="alert" aria-live="polite">
      <span>🆕 New version available</span>
      <div style={{ display: 'flex', gap: 8 }}>
        <button
          type="button"
          className="update-btn"
          onClick={() => updateServiceWorker(true)}
        >
          Update now
        </button>
        <button
          type="button"
          className="update-btn"
          style={{ background: 'transparent', color: '#fff', border: '1px solid #fff' }}
          onClick={() => setNeedRefresh(false)}
        >
          Later
        </button>
      </div>
    </div>
  )
}
