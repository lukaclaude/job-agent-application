import { useEffect, useState } from 'react'

export default function Settings() {
  const [apiKey, setApiKey] = useState('')
  const [strictMode, setStrictMode] = useState(true)
  const [languageAuto, setLanguageAuto] = useState(true)
  const [model, setModel] = useState('gpt-5')
  const [suggestionIntensity, setSuggestionIntensity] = useState<'off'|'subtle'|'bold'|'auto'>('subtle')
  const [planTone, setPlanTone] = useState<'minimal'|'guided'|'expressive'>('guided')
  const [planStrictFirst, setPlanStrictFirst] = useState<boolean>(false)
  // Per-step reasoning effort toggles
  const [reasoningPlan, setReasoningPlan] = useState<'minimal'|'low'|'medium'|'high'>('medium')
  const [reasoningClaims, setReasoningClaims] = useState<'minimal'|'low'|'medium'|'high'>('medium')
  const [reasoningCompose, setReasoningCompose] = useState<'minimal'|'low'|'medium'|'high'>('high')
  const [reasoningResume, setReasoningResume] = useState<'minimal'|'low'|'medium'|'high'>('medium')
  const [reasoningSanitize, setReasoningSanitize] = useState<'minimal'|'low'|'medium'|'high'>('minimal')

  useEffect(() => {
    const saved = localStorage.getItem('settings')
    if (saved) {
      const s = JSON.parse(saved)
      setApiKey(s.apiKey ?? '')
      setStrictMode(s.strictMode ?? true)
      setLanguageAuto(s.languageAuto ?? true)
      setModel(s.model ?? 'gpt-5')
      setSuggestionIntensity(s.suggestionIntensity ?? 'subtle')
      setPlanTone(s.planTone ?? 'guided')
      setPlanStrictFirst(!!s.planStrictFirst)
      setReasoningPlan(s.reasoningPlan ?? 'medium')
      setReasoningClaims(s.reasoningClaims ?? 'medium')
      setReasoningCompose(s.reasoningCompose ?? 'high')
      setReasoningResume(s.reasoningResume ?? 'medium')
      setReasoningSanitize(s.reasoningSanitize ?? 'minimal')
    }
  }, [])

  function save() {
    localStorage.setItem('settings', JSON.stringify({
      apiKey,
      strictMode,
      languageAuto,
      model,
      suggestionIntensity,
      planTone,
      planStrictFirst,
      reasoningPlan,
      reasoningClaims,
      reasoningCompose,
      reasoningResume,
      reasoningSanitize,
    }))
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
          <input type="checkbox" checked={planStrictFirst} onChange={e=>setPlanStrictFirst(e.target.checked)} />
          Suggest Plan — strict browsing on first run
        </label>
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
      <div className="field">
        <label>Suggestion intensity</label>
        <select value={suggestionIntensity} onChange={e=>setSuggestionIntensity(e.target.value as any)}>
          <option value="off">Off</option>
          <option value="subtle">Subtle</option>
          <option value="auto">Auto</option>
          <option value="bold">Bold</option>
        </select>
      </div>
      <div className="field">
        <label>Plan tone (Suggest Plan)</label>
        <select value={planTone} onChange={e=>setPlanTone(e.target.value as any)}>
          <option value="minimal">Minimal</option>
          <option value="guided">Guided (default)</option>
          <option value="expressive">Expressive</option>
        </select>
      </div>
      <div className="field">
        <label>Reasoning — Suggest Plan</label>
        <select value={reasoningPlan} onChange={e=>setReasoningPlan(e.target.value as any)}>
          <option value="minimal">minimal</option>
          <option value="low">low</option>
          <option value="medium">medium</option>
          <option value="high">high</option>
        </select>
      </div>
      <div className="field">
        <label>Reasoning — Claims</label>
        <select value={reasoningClaims} onChange={e=>setReasoningClaims(e.target.value as any)}>
          <option value="minimal">minimal</option>
          <option value="low">low</option>
          <option value="medium">medium</option>
          <option value="high">high</option>
        </select>
      </div>
      <div className="field">
        <label>Reasoning — Compose</label>
        <select value={reasoningCompose} onChange={e=>setReasoningCompose(e.target.value as any)}>
          <option value="minimal">minimal</option>
          <option value="low">low</option>
          <option value="medium">medium</option>
          <option value="high">high</option>
        </select>
      </div>
      <div className="field">
        <label>Reasoning — Resume (all)</label>
        <select value={reasoningResume} onChange={e=>setReasoningResume(e.target.value as any)}>
          <option value="minimal">minimal</option>
          <option value="low">low</option>
          <option value="medium">medium</option>
          <option value="high">high</option>
        </select>
      </div>
      <div className="field">
        <label>Reasoning — Sanitize/Refine</label>
        <select value={reasoningSanitize} onChange={e=>setReasoningSanitize(e.target.value as any)}>
          <option value="minimal">minimal</option>
          <option value="low">low</option>
          <option value="medium">medium</option>
          <option value="high">high</option>
        </select>
      </div>
      <div className="actions">
        <button onClick={save}>Save</button>
      </div>
    </div>
  )
}
