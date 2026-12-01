import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/globals.css'
import './i18n'
import { App } from './app/App'
import { registerServiceWorker } from './features/pwa/registerSW'
import { startInstallPromptCapture } from './features/pwa/useInstallPrompt'

startInstallPromptCapture()

const root = document.getElementById('root')
if (!root) throw new Error('#root not found')

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

registerServiceWorker()
