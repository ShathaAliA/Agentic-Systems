import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/readex-pro/arabic-400.css'
import '@fontsource/readex-pro/arabic-500.css'
import '@fontsource/readex-pro/arabic-600.css'
import '@fontsource/readex-pro/arabic-700.css'
import '@fontsource/readex-pro/latin-400.css'
import '@fontsource/readex-pro/latin-600.css'
import '@fontsource/readex-pro/latin-700.css'
import '@fontsource/lalezar/arabic-400.css'
import '@fontsource/lalezar/latin-400.css'
import './styles/fonts.css'
import './styles/tokens.css'
import './index.css'
import App from './App.tsx'
import './styles/flat.css' // after App, so it comes after every screen stylesheet
import './styles/glass.css' // liquid glass surfaces over the frame; must stay last

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
