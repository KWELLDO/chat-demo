import { createRoot } from 'react-dom/client'
import { App } from './app/App.js'
import { setupTheme } from './app/theme.js'
import { setupInsets } from './app/insets.js'
import './app/theme.css'
import './app/theme.ob.css'
import './app/global.css'
import './app/global.ob.css'

setupInsets()
setupTheme()

createRoot(document.getElementById('root') as HTMLElement).render(<App />)
