import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/bricolage-grotesque/opsz.css'
import './index.css'
import App from './App'
import { db } from './db'
import { registerOnlineListener, fullSync } from './sync'

// Open the database immediately so IndexedDB is ready before any component mounts
db.open()

// Register the online listener so a full sync fires whenever connectivity returns
registerOnlineListener()

// If the user is already logged in (page refresh), run full sync right away
fullSync()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
