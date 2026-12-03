import { createRoot } from 'react-dom/client'
import { App } from './app/App.js'
import { setupTheme } from './app/theme.js'
import { setupInsets } from './app/insets.js'
import './app/theme.css'
import './app/global.css'

setupInsets()
setupTheme()

createRoot(document.getElementById('root') as HTMLElement).render(<App />)
