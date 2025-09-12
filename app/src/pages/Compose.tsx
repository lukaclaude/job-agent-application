import { useEffect, useMemo, useState } from 'react'
import { listFiles, searchLibrary, readFile, parseYaml, exportSession } from '@/services/tauri'
import { composeSystemPrompt, buildComposeUserPrompt, claimsSystemPrompt, buildClaimsUserPrompt, planSystemPrompt, buildPlanUserPrompt } from '@/lib/prompts'
import { composeWithChatGPT, buildClaimsWithChatGPT, sanitizeDraftWithChatGPT, suggestPlanWithChatGPT, refineDraftWithChatGPT } from '@/services/llm'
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
  const [refineText, setRefineText] = useState<string>('')
  // Evidence filter state
  const [filterOpen, setFilterOpen] = useState<boolean>(false)
  const [filterTab, setFilterTab] = useState<'suggested'|'all'>('suggested')
  const [rawEvidence, setRawEvidence] = useState<any|null>(null)
  const [filterHasCurrentRole, setFilterHasCurrentRole] = useState<boolean>(false)
  const [selBullets, setSelBullets] = useState<Record<string, boolean>>({})
  const [selAchs, setSelAchs] = useState<Record<string, boolean>>({})
  const [selProjs, setSelProjs] = useState<Record<string, boolean>>({})
  const [includeEducation, setIncludeEducation] = useState<boolean>(true)
  const [filterActive, setFilterActive] = useState<boolean>(false)
  // All evidence view
  const [allEvidence, setAllEvidence] = useState<any|null>(null)
  const [selAllBullets, setSelAllBullets] = useState<Record<string, boolean>>({})
  const [selAllAchs, setSelAllAchs] = useState<Record<string, boolean>>({})
  const [selAllProjs, setSelAllProjs] = useState<Record<string, boolean>>({})
  const [allSkills, setAllSkills] = useState<{id:string; name?:string}[]|null>(null)
  const [selSkills, setSelSkills] = useState<Record<string, boolean>>({})
  const [evidenceSearch, setEvidenceSearch] = useState<string>('')
  const [confirmResetOpen, setConfirmResetOpen] = useState<boolean>(false)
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
      const user = buildPlanUserPrompt({ jd, notes, memory: memory || undefined, tone: (settings.planTone || 'guided') })
      let out = await suggestPlanWithChatGPT({ apiKey: settings.apiKey, systemPrompt: planSystemPrompt, userPrompt: user, model: settings.model || 'gpt-5', onToolCall: (entry)=>console.debug('plan.tool', entry) })
      // Enforce browse: if no tool calls were used, re-run once with strictBrowse=true
      const usedTools = (out.retrievalLog || []).some(x => x.tool)
      if (!usedTools) {
        const user2 = buildPlanUserPrompt({ jd, notes, memory: memory || undefined, tone: (settings.planTone || 'guided'), strictBrowse: true })
        out = await suggestPlanWithChatGPT({ apiKey: settings.apiKey, systemPrompt: planSystemPrompt, userPrompt: user2, model: settings.model || 'gpt-5', onToolCall: (entry)=>console.debug('plan.tool', entry) })
      }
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

  // Persist inputs across tab switches
  useEffect(() => {
    try {
      const saved = localStorage.getItem('composeInputs')
      if (saved) {
        const s = JSON.parse(saved)
        if (typeof s.company === 'string') setCompany(s.company)
        if (typeof s.title === 'string') setTitle(s.title)
        if (typeof s.jd === 'string') setJd(s.jd)
        if (typeof s.notes === 'string') setNotes(s.notes)
      }
    } catch {}
  }, [])

  useEffect(() => {
    const payload = { company, title, jd, notes }
    localStorage.setItem('composeInputs', JSON.stringify(payload))
  }, [company, title, jd, notes])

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
      // Retrieve evidence first to enforce grounding (always gather a fresh log)
      const { evidence, log, hasCurrentRole } = await retrieveEvidence(jd, notes)
      setRetrievalLog(log)
      let allowedEvidence = evidence
      if (filterActive) {
        // Build allowed evidence from union of selections in Suggested and All tabs
        const ebMap: Record<string, any> = {}
        for (const b of (rawEvidence?.experience_bullets || [])) if (selBullets[b.id]) ebMap[b.id] = b
        for (const b of (allEvidence?.experience_bullets || [])) if (selAllBullets[b.id]) ebMap[b.id] = b
        const eb: any[] = Object.values(ebMap)

        const eaMap: Record<string, any> = {}
        for (const a of (rawEvidence?.achievements || [])) if (selAchs[a.id]) eaMap[a.id] = a
        for (const a of (allEvidence?.achievements || [])) if (selAllAchs[a.id]) eaMap[a.id] = a
        const ea: any[] = Object.values(eaMap)

        const epMap: Record<string, any> = {}
        for (const p of (rawEvidence?.projects || [])) if (selProjs[p.id]) epMap[p.id] = p
        for (const p of (allEvidence?.projects || [])) if (selAllProjs[p.id]) epMap[p.id] = p
        const ep: any[] = Object.values(epMap)

        let ed = includeEducation ? (rawEvidence?.education_items || []) : []
        // Inject selected skills as training/familiarity education items
        const selectedSkills = Object.keys(selSkills).filter(k => selSkills[k])
        if (selectedSkills.length > 0) {
          const skillItems = selectedSkills.map(id => ({ institution: 'Self-directed training', degree: `Skill: ${id}`, text: `Training/familiarity with ${id}` }))
          ed = [...ed, ...skillItems]
        }
        const any = eb.length + ea.length + ep.length + ed.length
        if (any === 0) {
          setMessages(m => [...m, { role:'assistant', content: 'No evidence selected in the filter. Please adjust your selections.' }])
          setBusy(false)
          return
        }
        allowedEvidence = { experience_bullets: eb, achievements: ea, projects: ep, education_items: ed }
      }
      if ((allowedEvidence.experience_bullets?.length ?? 0) === 0 && (allowedEvidence.achievements?.length ?? 0) === 0 && (allowedEvidence.projects?.length ?? 0) === 0) {
        setMessages(m => [...m, { role:'assistant', content: 'No suitable evidence found in your library for this JD. Try adding a few keywords to Notes (e.g., domain, tools, outcomes) and try again.' }])
        setBusy(false)
        return
      }
      // Stage 1: Build claims
      if (!memory) {
        const mem = await buildProfileMemory()
        setMemory(mem)
      }
      const claimsUser = buildClaimsUserPrompt({ jd, notes, language: undefined, evidence: allowedEvidence, memory: memory || undefined, hasCurrentRole })
      const claimsOut = await buildClaimsWithChatGPT({ apiKey: settings.apiKey, systemPrompt: claimsSystemPrompt, userPrompt: claimsUser, model: settings.model || 'gpt-5' })
      const { validated, violations, perClaimDebug } = validateClaims(claimsOut.claims, allowedEvidence as any, hasCurrentRole)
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
      const composeUser = buildComposeUserPrompt({ company, title, jd, notes, evidence: allowedEvidence, hasCurrentRole, claims: validated, memory: memory || undefined, angleBridge, suggestionLine, portfolioRequested: jdRequestsPortfolio(jd) })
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
      const normalized = normalizePortfolioRendering(result.cover_letter_md, site, jdRequestsPortfolio(jd), result.evidence_map)
      setDraft(normalized)
      setEvidenceMap(result.evidence_map)
      setRetrievalLog([...(log||[]), ...(out.retrievalLog||[])])
      const chatDump = out.chat.map(m => JSON.stringify(m))
      setChatLines(chatDump)
      setDebug({ memory: memory || null, rawClaims: claimsOut.claims, validatedClaims: validated, violations, perClaimDebug, angleBridge, suggestionLine, evidenceFilter: { active: filterActive, selected: { bullets: Object.keys(selBullets).filter(k=>selBullets[k]), achievements: Object.keys(selAchs).filter(k=>selAchs[k]), projects: Object.keys(selProjs).filter(k=>selProjs[k]), includeEducation } }, model: { claims: claimsOut.modelUsed, compose: out.modelUsed } })
      setMessages(m => [...m, { role:'assistant', content: 'Draft generated. Review on the right and export when ready.' }])
    } catch (e: any) {
      setMessages(m => [...m, { role:'assistant', content: `Error: ${e.message || e}` }])
    } finally {
      setBusy(false)
    }
  }

  async function loadEvidenceForFilter() {
    if (disabled) return
    setBusy(true)
    try {
      const { evidence, hasCurrentRole, log } = await retrieveEvidence(jd, notes)
      setRetrievalLog(prev => ([...(prev||[]), ...(log||[])]))
      setRawEvidence(evidence)
      setFilterHasCurrentRole(hasCurrentRole)
      // Initialize selections to true
      const bSel: Record<string, boolean> = {}
      for (const b of (evidence.experience_bullets||[])) bSel[b.id] = true
      const aSel: Record<string, boolean> = {}
      for (const a of (evidence.achievements||[])) aSel[a.id] = true
      const pSel: Record<string, boolean> = {}
      for (const p of (evidence.projects||[])) pSel[p.id] = true
      setSelBullets(bSel); setSelAchs(aSel); setSelProjs(pSel)
      setIncludeEducation(!!evidence.education_items && evidence.education_items.length > 0)
      setFilterActive(false)
      setMessages(m => [...m, { role:'assistant', content: 'Evidence loaded into the filter.' }])
    } catch (e:any) {
      setMessages(m => [...m, { role:'assistant', content: `Load evidence failed: ${e.message || e}` }])
    } finally {
      setBusy(false)
    }
  }

  async function loadAllEvidence() {
    setBusy(true)
    try {
      // Load all experience bullets
      const expFiles = (await listFiles('experience')).filter(p => p.endsWith('.yaml'))
      const bullets: any[] = []
      for (const f of expFiles) {
        const base = `experience/${f.split('/').pop()}`
        const data = await parseYaml(base)
        const org = data?.org; const title = data?.title
        const arr = Array.isArray(data?.bullets) ? data.bullets as any[] : []
        for (const b of arr) { if (b?.id && b?.text) bullets.push({ ...b, org, title, file: base }) }
      }
      // Load all achievements
      const achFiles = (await listFiles('achievements')).filter(p => p.endsWith('.yaml'))
      const achs: any[] = []
      for (const f of achFiles) {
        const data = await parseYaml(`achievements/${f.split('/').pop()}`)
        if (data?.id) achs.push({ id: data.id, title: data?.title, text: [data?.impact, data?.context].filter(Boolean).join(' — ') })
      }
      // Load all projects
      const projFiles = (await listFiles('projects')).filter(p => p.endsWith('.yaml'))
      const projs: any[] = []
      for (const f of projFiles) {
        const data = await parseYaml(`projects/${f.split('/').pop()}`)
        if (data?.id) projs.push({ id: data.id, title: data?.title, text: [data?.description, data?.insight, data?.solution].filter(Boolean).join(' — ') })
      }
      // Load skills (training/familiarity)
      try {
        const sk = await parseYaml('skills/skills.yaml')
        if (Array.isArray(sk?.skills)) {
          const arr = sk.skills.map((s:any)=> ({ id: String(s.id), name: s?.name_en || s?.name || String(s.id) }))
          setAllSkills(arr)
          const sSel: Record<string, boolean> = {}; for (const s of arr) sSel[s.id] = false
          setSelSkills(sSel)
        }
      } catch {}

      const all = { experience_bullets: bullets, achievements: achs, projects: projs }
      setAllEvidence(all)
      const bSel: Record<string, boolean> = {}; for (const b of bullets) bSel[b.id] = false
      const aSel: Record<string, boolean> = {}; for (const a of achs) aSel[a.id] = false
      const pSel: Record<string, boolean> = {}; for (const p of projs) pSel[p.id] = false
      setSelAllBullets(bSel); setSelAllAchs(aSel); setSelAllProjs(pSel)
      setMessages(m => [...m, { role:'assistant', content: 'Loaded all evidence.' }])
    } catch (e:any) {
      setMessages(m => [...m, { role:'assistant', content: `Load all evidence failed: ${e.message || e}` }])
    } finally {
      setBusy(false)
    }
  }

  function quickToggleOnlyAdminNNIT() {
    if (!rawEvidence) return
    const bSel: Record<string, boolean> = {}
    for (const b of (rawEvidence.experience_bullets||[])) {
      const org = (b.org||'').toLowerCase()
      bSel[b.id] = org.includes('novo nordisk it') || org.includes('admire') || (b.file||'').includes('novo-nordisk-it_') || (b.file||'').includes('admire_')
    }
    setSelBullets(bSel)
  }

  function applyFilter() {
    if (!rawEvidence) return
    setFilterActive(true)
    setMessages(m => [...m, { role:'assistant', content: 'Filter applied. Generate when ready.' }])
  }

  function clearFilter() {
    if (!rawEvidence) { setFilterActive(false); return }
    const bSel: Record<string, boolean> = {}; for (const b of (rawEvidence.experience_bullets||[])) bSel[b.id] = true
    const aSel: Record<string, boolean> = {}; for (const a of (rawEvidence.achievements||[])) aSel[a.id] = true
    const pSel: Record<string, boolean> = {}; for (const p of (rawEvidence.projects||[])) pSel[p.id] = true
    setSelBullets(bSel); setSelAchs(aSel); setSelProjs(pSel)
    setIncludeEducation(!!rawEvidence.education_items && rawEvidence.education_items.length > 0)
    setFilterActive(false)
  }

  async function exportAll() {
    if (disabled) return
    const res = await exportSession({ title, company, jd, notes, coverLetterMd: draft, evidenceMap: evidenceMap ?? undefined, retrievalLog: retrievalLog ?? undefined, chatLines: chatLines ?? undefined, claims: claims ?? undefined, debug: debug ?? undefined, model: { claims: claimsModel, compose: composeModel } })
    setMessages(m => [...m, { role:'assistant', content: `Exported to ${res.folder}` }])
  }

  function normalizePortfolioRendering(md: string, site?: string, portfolioRequested?: boolean, evidenceMap?: any): string {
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
          const filtered = lines.filter(l => !/selected work.*portfolio/i.test(l) && !/portfolio available upon request/i.test(l))
          out = filtered.join('\n')
        }
        // Footer variant based on whether projects were used
        const projectsUsed = !!(evidenceMap && Array.isArray(evidenceMap.projects) && evidenceMap.projects.length > 0)
        const footer = projectsUsed ? `Please see more selected work at ${plain}` : plain
        // Remove any existing site/selected-work lines to avoid duplicates
        const footerRe = new RegExp(`^(?:Please see more selected work at\s+)?${hostEsc}$`, 'gim')
        out = out.split(/\r?\n/).filter(line => !footerRe.test(line.trim())).join('\n')
        // Append the chosen footer at the end
        out = out.replace(/\s*$/, `\n\n${footer}`)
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

  async function refineNow() {
    if (!draft) return
    setBusy(true)
    try {
      const settings = JSON.parse(localStorage.getItem('settings') || '{}')
      const rewritten = await refineDraftWithChatGPT({ apiKey: settings.apiKey, model: settings.model || 'gpt-5', draft, claims: claims || [], instruction: refineText || '' })
      setDraft(rewritten)
      setMessages(m => [...m, { role:'assistant', content: 'Refined draft applied.' }])
    } catch (e:any) {
      setMessages(m => [...m, { role:'assistant', content: `Refine failed: ${e.message || e}` }])
    } finally {
      setBusy(false)
    }
  }

  function clearFields() {
    setCompany(''); setTitle(''); setJd(''); setNotes('')
    localStorage.removeItem('composeInputs')
    setMessages(m => [...m, { role:'assistant', content: 'Cleared input fields.' }])
  }

  function resetSession() {
    // Inputs
    setCompany(''); setTitle(''); setJd(''); setNotes('')
    localStorage.removeItem('composeInputs')
    // Chat/messages
    setMessages([{ role:'assistant', content:'Session reset.' }])
    // Evidence and logs
    setHits([]); setEvidenceMap(null); setRetrievalLog(null); setChatLines(null)
    // Claims and memory
    setClaims(null); setMemory(null); setDebug(null)
    setClaimsModel(undefined); setComposeModel(undefined)
    // Draft
    setDraft('')
    // Filter state
    setFilterOpen(false); setFilterActive(false); setRawEvidence(null); setAllEvidence(null)
    setFilterTab('suggested')
    setSelBullets({}); setSelAchs({}); setSelProjs({}); setIncludeEducation(true)
    setSelAllBullets({}); setSelAllAchs({}); setSelAllProjs({}); setEvidenceSearch('')
    setAllSkills(null); setSelSkills({})
    // Refine text
    setRefineText('')
  }

  return (
    <>
      <div className="left">
        <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', gap:12}}>
          <h2 style={{margin:0}}>Compose Cover Letter</h2>
          <button onClick={()=> setConfirmResetOpen(true)} disabled={busy}>Reset Session</button>
        </div>
        {confirmResetOpen && (
          <div style={{marginTop:8, padding:8, border:'1px solid #f33', borderRadius:6, background:'#fff5f5'}}>
            <div style={{marginBottom:6, fontWeight:600}}>Reset session?</div>
            <div style={{fontSize:12, marginBottom:8}}>This clears inputs, memory, draft, logs and evidence filter selections.</div>
            <div style={{display:'flex', gap:8}}>
              <button onClick={()=>{ resetSession(); setConfirmResetOpen(false) }} style={{background:'#f33', color:'#fff', border:'none', padding:'6px 10px', borderRadius:4}}>Reset Now</button>
              <button onClick={()=> setConfirmResetOpen(false)}>Cancel</button>
            </div>
          </div>
        )}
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

        <div className="refine" style={{marginTop:8}}>
          <label style={{display:'block', fontSize:12, opacity:.8}}>Refine request (minimal changes)</label>
          <div style={{display:'flex', gap:8}}>
            <input style={{flex:1}} value={refineText} onChange={e=>setRefineText(e.target.value)} placeholder="e.g., add a light touch of humor in the opening" />
            <button onClick={refineNow} disabled={!draft || busy}>Refine Draft</button>
          </div>
        </div>

      <div className="filter-panel" style={{marginTop:12, padding:12, border:'1px solid #eee', borderRadius:8}}>
        <div style={{display:'flex', justifyContent:'space-between', alignItems:'center'}}>
          <strong>Evidence Filter (optional)</strong>
          <button onClick={()=>setFilterOpen(!filterOpen)}>{filterOpen ? 'Hide' : 'Show'}</button>
        </div>
        {filterOpen && (
          <div style={{marginTop:8}}>
            <div style={{display:'flex', gap:8, alignItems:'center', marginBottom:8}}>
              <button onClick={()=>setFilterTab('suggested')} disabled={filterTab==='suggested'}>Suggested</button>
              <button onClick={()=>setFilterTab('all')} disabled={filterTab==='all'}>All</button>
              <input value={evidenceSearch} onChange={e=>setEvidenceSearch(e.target.value)} placeholder="Search evidence…" style={{flex:1}} />
            </div>
            {filterTab==='suggested' && (
              !rawEvidence ? (
                <button onClick={loadEvidenceForFilter} disabled={disabled || busy}>Load Suggested</button>
              ) : (
                <div>
                  <div style={{margin:'8px 0'}}>
                    <button onClick={quickToggleOnlyAdminNNIT} style={{marginRight:8}}>Only ADmire/NNIT</button>
                    <button onClick={()=>{ const pSel:any = {}; for (const p of (rawEvidence.projects||[])) pSel[p.id]=false; setSelProjs((old)=>({ ...old, ...pSel })) }} style={{marginRight:8}}>Hide Projects</button>
                    <label style={{marginLeft:8}}>
                      <input type="checkbox" checked={includeEducation} onChange={e=>setIncludeEducation(e.target.checked)} /> Include Education
                    </label>
                  </div>
                  <div className="grid" style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:12}}>
                    <div>
                      <div style={{fontWeight:600}}>Experience Bullets</div>
                      {(rawEvidence.experience_bullets||[])
                        .filter((b:any)=> (b.text||'').toLowerCase().includes(evidenceSearch.toLowerCase()) || (b.org||'').toLowerCase().includes(evidenceSearch.toLowerCase()))
                        .map((b:any)=> (
                        <label key={b.id} style={{display:'block'}}>
                          <input type="checkbox" checked={!!selBullets[b.id]} onChange={e=>setSelBullets({...selBullets, [b.id]: e.target.checked})} /> {b.org || ''} — {b.text.slice(0,80)}{b.text.length>80?'…':''}
                        </label>
                      ))}
                    </div>
                    <div>
                      <div style={{fontWeight:600}}>Projects</div>
                      {(rawEvidence.projects||[])
                        .filter((p:any)=> (p.title||'').toLowerCase().includes(evidenceSearch.toLowerCase()) || (p.text||'').toLowerCase().includes(evidenceSearch.toLowerCase()))
                        .map((p:any)=> (
                        <label key={p.id} style={{display:'block'}}>
                          <input type="checkbox" checked={!!selProjs[p.id]} onChange={e=>setSelProjs({...selProjs, [p.id]: e.target.checked})} /> {p.title || p.id} — {p.text.slice(0,80)}{p.text.length>80?'…':''}
                        </label>
                      ))}
                      <div style={{fontWeight:600, marginTop:8}}>Achievements</div>
                      {(rawEvidence.achievements||[])
                        .filter((a:any)=> (a.title||'').toLowerCase().includes(evidenceSearch.toLowerCase()) || (a.text||'').toLowerCase().includes(evidenceSearch.toLowerCase()))
                        .map((a:any)=> (
                        <label key={a.id} style={{display:'block'}}>
                          <input type="checkbox" checked={!!selAchs[a.id]} onChange={e=>setSelAchs({...selAchs, [a.id]: e.target.checked})} /> {a.title || a.id}
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              )
            )}
            {filterTab==='all' && (
              !allEvidence ? (
                <button onClick={loadAllEvidence} disabled={disabled || busy}>Load All</button>
              ) : (
                <div>
                  <div className="grid" style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:12}}>
                    <div>
                      <div style={{fontWeight:600}}>Experience Bullets (All)</div>
                      {(allEvidence.experience_bullets||[])
                        .filter((b:any)=> (b.text||'').toLowerCase().includes(evidenceSearch.toLowerCase()) || (b.org||'').toLowerCase().includes(evidenceSearch.toLowerCase()))
                        .map((b:any)=> (
                        <label key={b.id} style={{display:'block'}}>
                          <input type="checkbox" checked={!!selAllBullets[b.id]} onChange={e=>setSelAllBullets({...selAllBullets, [b.id]: e.target.checked})} /> {b.org || ''} — {b.text.slice(0,80)}{b.text.length>80?'…':''}
                        </label>
                      ))}
                    </div>
                    <div>
                      <div style={{fontWeight:600}}>Projects (All)</div>
                      {(allEvidence.projects||[])
                        .filter((p:any)=> (p.title||'').toLowerCase().includes(evidenceSearch.toLowerCase()) || (p.text||'').toLowerCase().includes(evidenceSearch.toLowerCase()))
                        .map((p:any)=> (
                        <label key={p.id} style={{display:'block'}}>
                          <input type="checkbox" checked={!!selAllProjs[p.id]} onChange={e=>setSelAllProjs({...selAllProjs, [p.id]: e.target.checked})} /> {p.title || p.id} — {p.text.slice(0,80)}{p.text.length>80?'…':''}
                        </label>
                      ))}
                      <div style={{fontWeight:600, marginTop:8}}>Achievements (All)</div>
                      {(allEvidence.achievements||[])
                        .filter((a:any)=> (a.title||'').toLowerCase().includes(evidenceSearch.toLowerCase()) || (a.text||'').toLowerCase().includes(evidenceSearch.toLowerCase()))
                        .map((a:any)=> (
                        <label key={a.id} style={{display:'block'}}>
                          <input type="checkbox" checked={!!selAllAchs[a.id]} onChange={e=>setSelAllAchs({...selAllAchs, [a.id]: e.target.checked})} /> {a.title || a.id}
                        </label>
                      ))}
                      <div style={{fontWeight:600, marginTop:8}}>Skills (training/familiarity)</div>
                      {(allSkills||[])
                        .filter((s:any)=> (s.name||'').toLowerCase().includes(evidenceSearch.toLowerCase()) || (s.id||'').toLowerCase().includes(evidenceSearch.toLowerCase()))
                        .map((s:any)=> (
                        <label key={s.id} style={{display:'block'}}>
                          <input type="checkbox" checked={!!selSkills[s.id]} onChange={e=>setSelSkills({...selSkills, [s.id]: e.target.checked})} /> {s.name || s.id}
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              )
            )}
            <div style={{marginTop:8}}>
              <button onClick={applyFilter} style={{marginRight:8}}>Apply Filter</button>
              <button onClick={clearFilter}>Clear Filter</button>
              {filterActive && <span style={{marginLeft:8, color:'#0a0'}}>Active</span>}
            </div>
          </div>
        )}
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
