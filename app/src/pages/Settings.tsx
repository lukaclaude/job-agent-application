import { useEffect, useState } from 'react'

export default function Settings() {
  const [apiKey, setApiKey] = useState('')
  const [strictMode, setStrictMode] = useState(true)
  const [languageAuto, setLanguageAuto] = useState(true)
  const [model, setModel] = useState('gpt-5')

  useEffect(() => {
    const saved = localStorage.getItem('settings')
    if (saved) {
      const s = JSON.parse(saved)
      setApiKey(s.apiKey ?? '')
      setStrictMode(s.strictMode ?? true)
      setLanguageAuto(s.languageAuto ?? true)
      setModel(s.model ?? 'gpt-5')
    }
  }, [])

  function save() {
    localStorage.setItem('settings', JSON.stringify({ apiKey, strictMode, languageAuto, model }))
    alert('Saved settings')
  }

  return (
    <div className="left">
      <h2>Settings</h2>
      <div className="field">
        <label>OpenAI API Key</label>
        <input type="password" value={apiKey} onChange={e=>setApiKey(e.target.value)} placeholder="sk-..." />
      </div>
      <div className="field">
        <label>
          <input type="checkbox" checked={strictMode} onChange={e=>setStrictMode(e.target.checked)} />
          Grounded mode (no fabricated facts)
        </label>
      </div>
      <div className="field">
        <label>
          <input type="checkbox" checked={languageAuto} onChange={e=>setLanguageAuto(e.target.checked)} />
          Auto‑detect language (EN/DA)
        </label>
      </div>
      <div className="field">
        <label>Model</label>
        <select value={model} onChange={e=>setModel(e.target.value)}>
          <option value="gpt-5">gpt-5 (default)</option>
          <option value="gpt-4o">gpt-4o</option>
          <option value="gpt-4o-mini">gpt-4o-mini</option>
        </select>
      </div>
      <div className="actions">
        <button onClick={save}>Save</button>
      </div>
    </div>
  )
}
