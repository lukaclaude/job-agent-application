import { useEffect, useState } from 'react'
import { getCurrentWindow, LogicalSize } from '@tauri-apps/api/window'
import Compose from './pages/Compose'
import Settings from './pages/Settings'
import History from './pages/History'

type Tab = 'compose' | 'history' | 'settings'

export default function App() {
  const [tab, setTab] = useState<Tab>('compose')

  // Restore last used tab and window size
  useEffect(() => {
    try {
      const savedTab = localStorage.getItem('ui.lastTab') as Tab | null
      if (savedTab === 'compose' || savedTab === 'history' || savedTab === 'settings') setTab(savedTab)
    } catch {}
    ;(async () => {
      try {
        const raw = localStorage.getItem('ui.windowSize')
        if (raw) {
          const { w, h } = JSON.parse(raw)
          if (typeof w === 'number' && typeof h === 'number' && w > 400 && h > 300) {
            const win = getCurrentWindow()
            await win.setSize(new LogicalSize(w, h))
          }
        }
      } catch {}
    })()
    const onResize = async () => {
      try {
        const win = getCurrentWindow()
        const s = await win.innerSize()
        localStorage.setItem('ui.windowSize', JSON.stringify({ w: s.width, h: s.height }))
      } catch {}
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => { try { localStorage.setItem('ui.lastTab', tab) } catch {} }, [tab])

  return (
    <>
      <header>
        <nav>
          <button onClick={() => setTab('compose')} aria-pressed={tab==='compose'}>Compose</button>
          <button onClick={() => setTab('history')} aria-pressed={tab==='history'}>History</button>
          <button onClick={() => setTab('settings')} aria-pressed={tab==='settings'}>Settings</button>
        </nav>
      </header>
      <main>
        <div className="container">
          {tab === 'compose' ? <Compose /> : tab === 'history' ? <History /> : <Settings />}
        </div>
      </main>
    </>
  )
}
