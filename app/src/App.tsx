import { useState } from 'react'
import Compose from './pages/Compose'
import Settings from './pages/Settings'

type Tab = 'compose' | 'settings'

export default function App() {
  const [tab, setTab] = useState<Tab>('compose')

  return (
    <>
      <header>
        <nav>
          <button onClick={() => setTab('compose')} aria-pressed={tab==='compose'}>Compose</button>
          <button onClick={() => setTab('settings')} aria-pressed={tab==='settings'}>Settings</button>
        </nav>
      </header>
      <main>
        <div className="container">
          {tab === 'compose' ? <Compose /> : <Settings />}
        </div>
      </main>
    </>
  )
}

