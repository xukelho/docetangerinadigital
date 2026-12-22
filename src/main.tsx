import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/michroma'
import '@fontsource-variable/sora'
import './styles.css'
import App from './App'

if (import.meta.env.DEV) void import('./fontPreview')

// The journey always starts at the top.
history.scrollRestoration = 'manual'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
