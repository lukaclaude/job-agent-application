import { useMemo, useState } from 'react'
import { listFiles, searchLibrary, readFile, parseYaml, exportSession } from '@/services/tauri'
import { composeSystemPrompt, buildComposeUserPrompt, claimsSystemPrompt, buildClaimsUserPrompt, planSystemPrompt, buildPlanUserPrompt } from '@/lib/prompts'
import { composeWithChatGPT, buildClaimsWithChatGPT, sanitizeDraftWithChatGPT, suggestPlanWithChatGPT } from '@/services/llm'
import { retrieveEvidence } from '@/services/retrieval'
import { buildProfileMemory } from '@/services/memory'
import { validateClaims } from '@/services/validate'
import { buildAngleBridge } from '@/services/angle'
import { buildSuggestion } from '@/services/suggest'

type Message = { role: 'user'|'assistant'; content: string }

export default function Compose() {
  const [company, setCompany] = useState('')
  const [title, setTitle] = useState('')
  const [jd, setJd] = useState('')
  const [notes, setNotes] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [hits, setHits] = useState<any[]>([])
  const [draft, setDraft] = useState<string>('')
  const [evidenceMap, setEvidenceMap] = useState<any | null>(null)
  const [busy, setBusy] = useState(false)
  const [retrievalLog, setRetrievalLog] = useState<any[]|null>(null)
  const [chatLines, setChatLines] = useState<string[]|null>(null)
  const [claims, setClaims] = useState<any[]|null>(null)
  const [memory, setMemory] = useState<any|null>(null)
  const [debug, setDebug] = useState<any|null>(null)
  const [claimsModel, setClaimsModel] = useState<string|undefined>(undefined)
  const [composeModel, setComposeModel] = useState<string|undefined>(undefined)
  const disabled = useMemo(()=>!(company && title && jd), [company,title,jd])

  async function suggestPlan() {
    if (disabled) return
    setBusy(true)
    setMessages(m => [...m, { role:'user', content: 'Suggest a plan for this JD.' }])
    try {
      const settings = JSON.parse(localStorage.getItem('settings') || '{}')
      if (!settings.apiKey) {
        setMessages(m => [...m, { role:'assistant', content: 'Please add your OpenAI API key in Settings.' }])
        setBusy(false)
        return
      }
      if (!memory) {
        const mem = await buildProfileMemory()
        setMemory(mem)
      }
      const user = buildPlanUserPrompt({ jd, notes, memory: memory || undefined })
      const out = await suggestPlanWithChatGPT({ apiKey: settings.apiKey, systemPrompt: planSystemPrompt, userPrompt: user, model: settings.model || 'gpt-5', onToolCall: (entry)=>console.debug('plan.tool', entry) })
      const planText = (out.text || '').trim()
      if (planText) {
        setNotes(planText)
        setMessages(m => [...m, { role:'assistant', content: 'Inserted a suggested plan into Notes.' }])
        // Append plan retrieval log into existing log for transparency
        setRetrievalLog(prev => ([...(prev||[]), { step:'plan', model: out.modelUsed }, ...(out.retrievalLog||[])]))
        // Add to debug
        setDebug(prev => ({ ...(prev||{}), plan: { text: planText, model: out.modelUsed } }))
      } else {
        setMessages(m => [...m, { role:'assistant', content: 'No plan content returned.' }])
      }
    } catch (e:any) {
      setMessages(m => [...m, { role:'assistant', content: `Plan error: ${e.message || e}` }])
    } finally {
      setBusy(false)
    }
  }

  function pickKeywords(text: string) {
    return Array.from(new Set(text.toLowerCase().match(/[a-zæøåA-ZÆØÅ]{3,}/g) ?? []))
      .filter(w => w.length > 3)
      .slice(0, 8)
  }

  async function initialize() {
    setBusy(true)
    try {
      const mem = await buildProfileMemory()
      setMemory(mem)
      setMessages(m => [...m, { role:'assistant', content: 'Initialized profile memory for this session.' }])
    } catch (e:any) {
      setMessages(m => [...m, { role:'assistant', content: `Init failed: ${e.message || e}` }])
    } finally {
      setBusy(false)
    }
  }

  async function draftNow() {
    if (disabled) return
    setBusy(true)
    setMessages(m => [...m, { role:'user', content: `Generate draft for ${title} at ${company}.` }])
    try {
      const settings = JSON.parse(localStorage.getItem('settings') || '{}')
      if (!settings.apiKey) {
        setMessages(m => [...m, { role:'assistant', content: 'Please add your OpenAI API key in Settings.' }])
        setBusy(false)
        return
      }
      // Retrieve evidence first to enforce grounding
      const { evidence, log, hasCurrentRole } = await retrieveEvidence(jd, notes)
      setRetrievalLog(log)
      if (evidence.experience_bullets.length === 0 && evidence.achievements.length === 0 && evidence.projects.length === 0) {
        setMessages(m => [...m, { role:'assistant', content: 'No suitable evidence found in your library for this JD. Try adding a few keywords to Notes (e.g., domain, tools, outcomes) and try again.' }])
        setBusy(false)
        return
      }
      // Stage 1: Build claims
      if (!memory) {
        const mem = await buildProfileMemory()
        setMemory(mem)
      }
      const claimsUser = buildClaimsUserPrompt({ jd, notes, language: undefined, evidence, memory: memory || undefined, hasCurrentRole })
      const claimsOut = await buildClaimsWithChatGPT({ apiKey: settings.apiKey, systemPrompt: claimsSystemPrompt, userPrompt: claimsUser, model: settings.model || 'gpt-5' })
      const { validated, violations, perClaimDebug } = validateClaims(claimsOut.claims, evidence, hasCurrentRole)
      setClaims(validated)
      setClaimsModel(claimsOut.modelUsed)
      if (violations.length > 0) {
        console.warn('Claim violations', violations)
      }
      if (validated.length === 0) {
        setMessages(m => [...m, { role:'assistant', content: 'Could not build any validated claims from your evidence for this JD. Try adjusting Notes or choose a different angle.' }])
        setBusy(false)
        return
      }

      // Build angle bridge (one-sentence differentiator) if eligible
      const angleBridge = buildAngleBridge(jd, notes, validated)
      const suggestionLine = buildSuggestion(jd, notes, validated, (settings.suggestionIntensity || 'subtle'))
      // Stage 2: Compose strictly from validated claims
      const composeUser = buildComposeUserPrompt({ company, title, jd, notes, evidence, hasCurrentRole, claims: validated, memory: memory || undefined, angleBridge, suggestionLine, portfolioRequested: jdRequestsPortfolio(jd) })
      const out = await composeWithChatGPT({
        apiKey: settings.apiKey,
        systemPrompt: composeSystemPrompt,
        userPrompt: composeUser,
        strictMode: !!settings.strictMode,
        model: settings.model || 'gpt-5',
        onToolCall: (entry) => { console.debug('tool', entry) }
      })
      setComposeModel(out.modelUsed)
      // Validate evidence_map not empty
      const result = out.result
      if (!result.evidence_map || (
        (result.evidence_map.experience_bullets?.length ?? 0) === 0 &&
        (result.evidence_map.achievements?.length ?? 0) === 0 &&
        (result.evidence_map.projects?.length ?? 0) === 0
      )) {
        setMessages(m => [...m, { role:'assistant', content: 'Draft rejected: no citations were returned. Please try again or tweak Notes.' }])
        setBusy(false)
        return
      }
      // Normalize portfolio rendering per policy
      const site = (memory && (memory as any).portfolio_site) ? String((memory as any).portfolio_site) : undefined
      const normalized = normalizePortfolioRendering(result.cover_letter_md, site, jdRequestsPortfolio(jd))
      setDraft(normalized)
      setEvidenceMap(result.evidence_map)
      setRetrievalLog([...(log||[]), ...(out.retrievalLog||[])])
      const chatDump = out.chat.map(m => JSON.stringify(m))
      setChatLines(chatDump)
      setDebug({ memory: memory || null, rawClaims: claimsOut.claims, validatedClaims: validated, violations, perClaimDebug, angleBridge, suggestionLine, model: { claims: claimsOut.modelUsed, compose: out.modelUsed } })
      setMessages(m => [...m, { role:'assistant', content: 'Draft generated. Review on the right and export when ready.' }])
    } catch (e: any) {
      setMessages(m => [...m, { role:'assistant', content: `Error: ${e.message || e}` }])
    } finally {
      setBusy(false)
    }
  }

  async function exportAll() {
    if (disabled) return
    const res = await exportSession({ title, company, jd, notes, coverLetterMd: draft, evidenceMap: evidenceMap ?? undefined, retrievalLog: retrievalLog ?? undefined, chatLines: chatLines ?? undefined, claims: claims ?? undefined, debug: debug ?? undefined, model: { claims: claimsModel, compose: composeModel } })
    setMessages(m => [...m, { role:'assistant', content: `Exported to ${res.folder}` }])
  }

  function normalizePortfolioRendering(md: string, site?: string, portfolioRequested?: boolean): string {
    try {
      let out = md || ''
      const s = (site || '').trim()
      if (s) {
        const host = s.replace(/^https?:\/\//i, '').replace(/\/$/, '').replace(/\/.*/, '')
        const plain = host.startsWith('www.') ? host : `www.${host}`
        const hostEsc = host.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        // Replace Markdown links to the site with plain text
        const mdLinkRe = new RegExp(`\\[[^\\]]*${hostEsc}[^\\]]*\\]\\([^)]*${hostEsc}[^)]*\\)`, 'gi')
        out = out.replace(mdLinkRe, plain)
        // Replace raw http(s) links to plain text
        const urlRe = new RegExp(`https?:\\/\\/${hostEsc}`, 'gi')
        out = out.replace(urlRe, plain)
        // Remove in-body portfolio mention unless JD explicitly requested
        if (!portfolioRequested) {
          const lines = out.split(/\r?\n/)
          const filtered = lines.filter(l => !/selected work.*portfolio/i.test(l))
          out = filtered.join('\n')
        }
        // Ensure a single site line exists; if not, append at end
        if (!out.includes(plain)) {
          out = out.replace(/\s*$/, `\n\n${plain}`)
        }
      }
      return out
    } catch {
      return md
    }
  }

  async function sanitizeNow() {
    if (!draft || !claims) return
    setBusy(true)
    try {
      const settings = JSON.parse(localStorage.getItem('settings') || '{}')
      let rewritten = await sanitizeDraftWithChatGPT({ apiKey: settings.apiKey, model: settings.model || 'gpt-5', draft, claims })
      // Local light sanitizer: avoid disallowed word "honed"
      rewritten = rewritten.replace(/\bhoned\b/gi, 'developed')
      setDraft(rewritten)
      setMessages(m => [...m, { role:'assistant', content: 'Sanitized draft applied.' }])
    } catch (e:any) {
      setMessages(m => [...m, { role:'assistant', content: `Sanitize failed: ${e.message || e}` }])
    } finally {
      setBusy(false)
    }
  }

  async function exportInputs() {
    if (!company || !title || !jd) return
    const res = await exportSession({ title, company, jd, notes })
    setMessages(m => [...m, { role:'assistant', content: `Saved inputs to ${res.folder}` }])
  }

  return (
    <>
      <div className="left">
        <h2>Compose Cover Letter</h2>
        <div style={{marginBottom:8,fontSize:12,opacity:.8}}>Grounded mode: Facts‑only. The draft will only use evidence retrieved from your library.</div>
        <div style={{marginBottom:8,fontSize:12,opacity:.8}}>Model: {composeModel || claimsModel || '—'} {composeModel && composeModel !== (JSON.parse(localStorage.getItem('settings')||'{}').model||'gpt-5') ? '(fallback active)' : ''}</div>
        <div className="row">
          <div className="field" style={{flex:1}}>
            <label>Company</label>
            <input value={company} onChange={e=>setCompany(e.target.value)} placeholder="Company" />
          </div>
          <div className="field" style={{flex:1}}>
            <label>Title</label>
            <input value={title} onChange={e=>setTitle(e.target.value)} placeholder="Role title" />
          </div>
        </div>
        <div className="field">
          <label>Job Description</label>
          <textarea value={jd} onChange={e=>setJd(e.target.value)} placeholder="Paste JD here" />
        </div>
        <div className="field">
          <label>Thoughts / Rough Draft (optional)</label>
          <textarea value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Key points you want included" />
        </div>
        <div className="toolbar">
          <button onClick={initialize} disabled={busy}>Initialize</button>
          <button onClick={suggestPlan} disabled={disabled || busy}>Suggest Plan</button>
          <button onClick={draftNow} disabled={disabled || busy}>{busy ? 'Generating…' : 'Generate Draft'}</button>
          <button onClick={exportInputs} disabled={disabled || busy}>Export Inputs</button>
          <button onClick={exportAll} disabled={disabled || !draft || busy}>Export Draft</button>
          <button onClick={sanitizeNow} disabled={!draft || !claims || busy}>Sanitize Draft</button>
        </div>

        <div className="chat">
          {messages.map((m, i) => (
            <div key={i} className={`msg ${m.role==='user'?'user':'bot'}`}>{m.content}</div>
          ))}
        </div>
      </div>
      <div className="right">
        <h3>Draft</h3>
        {!draft && <div>No draft yet. Click Generate Draft.</div>}
        {draft && (
          <>
            <pre style={{whiteSpace:'pre-wrap'}}>{draft}</pre>
            <h4>Evidence Map</h4>
            <pre style={{whiteSpace:'pre-wrap'}}>{JSON.stringify(evidenceMap, null, 2)}</pre>
            <h4>Validated Claims</h4>
            <pre style={{whiteSpace:'pre-wrap'}}>{JSON.stringify(claims, null, 2)}</pre>
            <h4>Debug</h4>
            <pre style={{whiteSpace:'pre-wrap'}}>{JSON.stringify(debug, null, 2)}</pre>
          </>
        )}
        <h3 style={{marginTop:24}}>Evidence (quick scan)</h3>
        {hits.length === 0 && <div>No results yet. Use Suggest Plan to draft notes.</div>}
        {hits.map((h, i) => (
          <div key={i} style={{marginBottom:8}}>
            <div style={{fontWeight:600}}>{h.path}:{h.line}</div>
            <div style={{whiteSpace:'pre-wrap'}}>{h.text}</div>
          </div>
        ))}
      </div>
    </>
  )
}
  function jdRequestsPortfolio(text: string) {
    const t = (text || '').toLowerCase()
    return t.includes('portfolio') || t.includes('work samples') || t.includes('showreel') || t.includes('writing samples') || t.includes('links to work')
  }
