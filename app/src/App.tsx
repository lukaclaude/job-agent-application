import { useState } from 'react'
import Compose from './pages/Compose'
import Settings from './pages/Settings'
import History from './pages/History'

type Tab = 'compose' | 'history' | 'settings'

export default function App() {
  const [tab, setTab] = useState<Tab>('compose')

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
