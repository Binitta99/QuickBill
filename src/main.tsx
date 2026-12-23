import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/bricolage-grotesque/opsz.css'
import './index.css'
import App from './App'
import { db } from './db'
import { registerOnlineListener, pullSync, pushSync } from './sync'
import { shopId } from './data'

// Open the database immediately so IndexedDB is ready
db.open()

// Register the online listener so a full sync fires whenever connectivity returns
registerOnlineListener()

async function bootstrap() {
  const root = createRoot(document.getElementById('root')!)

  // Show a loading screen while we wait for the initial pull
  root.render(
    <StrictMode>
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: 'system-ui, sans-serif',
        color: '#0c4a6e',
        gap: 12,
      }}>
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none"
          stroke="#0284c7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="17 8 12 3 7 8" />
          <line x1="12" y1="3" x2="12" y2="15" />
        </svg>
        <p style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>
          {navigator.onLine ? 'Loading latest data…' : 'Loading offline data…'}
        </p>
      </div>
    </StrictMode>
  )

  // If logged in and online — pull fresh data first, then render
  // If logged in and offline — skip pull, render immediately from Dexie
  // If not logged in — render immediately (Login screen handles its own flow)
  if (shopId() && navigator.onLine) {
    try {
      await pullSync()   // wait for fresh data before showing the app
      pushSync()         // push any pending local changes in the background
    } catch {
      // Network error mid-pull — still render with whatever Dexie has
      console.warn('[bootstrap] pull failed, rendering from local data')
    }
  }

  // Render the app
  root.render(
    <StrictMode>
      <App />
    </StrictMode>
  )
}

bootstrap()
