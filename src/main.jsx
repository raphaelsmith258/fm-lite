import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import FootballManagerGame from './FootballManager.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <FootballManagerGame />
  </StrictMode>,
)
