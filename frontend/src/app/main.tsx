import React from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import app from '@product-app'
import AppShell from './AppShell'
import '../styles.css'
import './app.css'

/** Entry point of a standalone product app; the build decides which product via the alias "@product-app". */
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <HashRouter>
      <AppShell app={app} />
    </HashRouter>
  </React.StrictMode>
)
