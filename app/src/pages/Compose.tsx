import { useEffect, useMemo, useState } from 'react'
import { listFiles, searchLibrary, readFile, parseYaml, exportSession, revealInFinder, renderPdf } from '@/services/tauri'
import { exportHtmlCoverLetter, exportHtmlResume } from '@/services/exportHtml'
import { generateResumeSummary, generateResumeSkills, generateResumeStrengths, generateLukafyPolish } from '@/services/llm'
import { composeSystemPrompt, buildComposeUserPrompt, claimsSystemPrompt, buildClaimsUserPrompt, planSystemPrompt, buildPlanUserPrompt } from '@/lib/prompts'
import { composeWithChatGPT, buildClaimsWithChatGPT, sanitizeDraftWithChatGPT, suggestPlanWithChatGPT, refineDraftWithChatGPT, generateResumeExperienceLines } from '@/services/llm'
import { retrieveEvidence } from '@/services/retrieval'
import { buildProfileMemory } from '@/services/memory'
import { validateClaims } from '@/services/validate'
import { buildAngleBridge } from '@/services/angle'
import { validateSuggestion } from '@/services/suggest'
import { generateContextualSuggestion } from '@/services/llm'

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
  // Export HTML modal state
  const [htmlOpen, setHtmlOpen] = useState<boolean>(false)
  const [htmlVariant, setHtmlVariant] = useState<'modern'|'traditional'>('modern')
  const [htmlLang, setHtmlLang] = useState<'auto'|'en'|'da'>('auto')
  const [nameInput, setNameInput] = useState<string>('')
  const [taglineInput, setTaglineInput] = useState<string>('')
  const [locationInput, setLocationInput] = useState<string>('')
  const [phoneText, setPhoneText] = useState<string>('')
  const [phoneHref, setPhoneHref] = useState<string>('')
  const [emailText, setEmailText] = useState<string>('')
  const [emailHref, setEmailHref] = useState<string>('')
  const [portfolioText, setPortfolioText] = useState<string>('')
  const [portfolioHref, setPortfolioHref] = useState<string>('')
  const [overwriteHtml, setOverwriteHtml] = useState<boolean>(false)
  const [lastCoverExportFile, setLastCoverExportFile] = useState<string|null>(null)
  const [renderPdfHtml, setRenderPdfHtml] = useState<boolean>(false)
  // Resume export modal state
  const [resumeOpen, setResumeOpen] = useState<boolean>(false)
  const [resumeVariant, setResumeVariant] = useState<'modern'|'traditional'>('traditional')
  const [resumeLang, setResumeLang] = useState<'auto'|'en'|'da'>('auto')
  const [resumeSummary1, setResumeSummary1] = useState<string>('')
  const [resumeSummary2, setResumeSummary2] = useState<string>('')
  const [includeStrengths, setIncludeStrengths] = useState<boolean>(true)
  // Prefill Strengths edits on modal open
  const [strengthsEdits, setStrengthsEdits] = useState<{icon:string; title:string; description:string}[]|null>([
    { icon:'', title:'', description:'' },
    { icon:'', title:'', description:'' },
    { icon:'', title:'', description:'' },
  ])
  const [lastResumeExportFile, setLastResumeExportFile] = useState<string|null>(null)
  const [renderPdfResume, setRenderPdfResume] = useState<boolean>(false)
  const [strengthsHints, setStrengthsHints] = useState<boolean>(false)
  const [busyAction, setBusyAction] = useState<'plan'|'draft'|'sanitize'|'refine'|null>(null)
  // Fine-grained busy flags for resume modal actions
  const [busyResumeSummary, setBusyResumeSummary] = useState<boolean>(false)
  const [busyResumeExport, setBusyResumeExport] = useState<boolean>(false)
  // Resume QA panel toggle (debug-only)
  const [resumeQaOpen, setResumeQaOpen] = useState<boolean>(false)
  // Export digest modal
  const [exportDigestOpen, setExportDigestOpen] = useState<boolean>(false)
  const [exportDigestText, setExportDigestText] = useState<string>('')
  const [exportDigestPath, setExportDigestPath] = useState<string|null>(null)
  const [digestCopied, setDigestCopied] = useState<boolean>(false)
  // Lukafy modal + controls
  const [lukafyOpen, setLukafyOpen] = useState<boolean>(false)
  const [lukafyBusy, setLukafyBusy] = useState<boolean>(false)
  const [lukafyPreview, setLukafyPreview] = useState<string>('')
  const [lukafyGoals, setLukafyGoals] = useState<string>('')
  const [lukafyFlourish, setLukafyFlourish] = useState<boolean>(() => { try { return !!JSON.parse(localStorage.getItem('lukafy.settings')||'{}').flourish } catch { return false } })
  const [lukafyMerge, setLukafyMerge] = useState<boolean>(() => { try { const s=JSON.parse(localStorage.getItem('lukafy.settings')||'{}'); return (s.merge ?? true) } catch { return true } })
  const [lukafyMaxMerges, setLukafyMaxMerges] = useState<number>(() => { try { const s=JSON.parse(localStorage.getItem('lukafy.settings')||'{}'); return Number(s.maxMerges||1) } catch { return 1 } })
  const [lukafyHistory, setLukafyHistory] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem('lukafy.history')||'[]') } catch { return [] } })
  const [lukafyIndex, setLukafyIndex] = useState<number>(() => { try { return Number(localStorage.getItem('lukafy.index')||'-1') } catch { return -1 } })
  // Draft version history (main editor)
  const [draftHistory, setDraftHistory] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem('compose.draftHistory')||'[]') } catch { return [] } })
  const [historyIndex, setHistoryIndex] = useState<number>(() => { try { return Number(localStorage.getItem('compose.historyIndex')||'-1') } catch { return -1 } })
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
  const [showSelectedOnly, setShowSelectedOnly] = useState<boolean>(false)
  const [collapsedGroupsSuggested, setCollapsedGroupsSuggested] = useState<Record<string, boolean>>({})
  const [collapsedGroupsAll, setCollapsedGroupsAll] = useState<Record<string, boolean>>({})
  const [confirmResetOpen, setConfirmResetOpen] = useState<boolean>(false)
  const disabled = useMemo(()=>!(company && title && jd), [company,title,jd])
  // Progress banner (loading bar) for long-running steps
  const [progress, setProgress] = useState<{ visible: boolean; label: string; sub?: string; percent: number }>({ visible: false, label: '', sub: '', percent: 0 })
  function startProgress(label: string, sub?: string) { setProgress({ visible: true, label, sub, percent: 3 }) }
  function updateProgress(percent: number, sub?: string) {
    setProgress(p => ({
      ...p,
      // keep progress monotonic and clamped
      percent: Math.max(p.percent, Math.max(0, Math.min(100, percent))),
      sub: (sub !== undefined ? sub : p.sub)
    }))
  }
  function endProgress() { setProgress({ visible: false, label: '', sub: '', percent: 0 }) }

  // Persist draft and evidence filter selections across tab switches and restarts
  useEffect(() => {
    try {
      const saved = localStorage.getItem('composeDraft')
      if (saved && !draft) setDraft(saved)
    } catch {}
    try {
      const savedMap = localStorage.getItem('composeEvidenceMap')
      if (savedMap && !evidenceMap) setEvidenceMap(JSON.parse(savedMap))
    } catch {}
    try {
      const fs = JSON.parse(localStorage.getItem('composeFilterSelections') || 'null')
      if (fs && typeof fs === 'object') {
        if (fs.selBullets) setSelBullets(fs.selBullets)
        if (fs.selAchs) setSelAchs(fs.selAchs)
        if (fs.selProjs) setSelProjs(fs.selProjs)
        if (fs.selAllBullets) setSelAllBullets(fs.selAllBullets)
        if (fs.selAllAchs) setSelAllAchs(fs.selAllAchs)
        if (fs.selAllProjs) setSelAllProjs(fs.selAllProjs)
        if (typeof fs.includeEducation === 'boolean') setIncludeEducation(fs.includeEducation)
        if (typeof fs.filterActive === 'boolean') setFilterActive(fs.filterActive)
        if (typeof fs.filterTab === 'string') setFilterTab(fs.filterTab)
      }
    } catch {}
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    try { localStorage.setItem('composeDraft', draft || '') } catch {}
  }, [draft])

  useEffect(() => {
    try {
      if (evidenceMap) localStorage.setItem('composeEvidenceMap', JSON.stringify(evidenceMap))
    } catch {}
  }, [evidenceMap])

  useEffect(() => {
    try {
      const fs = {
        selBullets, selAchs, selProjs,
        selAllBullets, selAllAchs, selAllProjs,
        includeEducation, filterActive, filterTab,
      }
      localStorage.setItem('composeFilterSelections', JSON.stringify(fs))
    } catch {}
  }, [selBullets, selAchs, selProjs, selAllBullets, selAllAchs, selAllProjs, includeEducation, filterActive, filterTab])

  // Selection sync helpers (keep selections consistent across tabs)
  function setBulletSelected(id: string, checked: boolean, source: 'suggested'|'all') {
    setSelBullets(prev => ({ ...prev, [id]: checked }))
    setSelAllBullets(prev => ({ ...prev, [id]: source==='suggested' ? (checked || prev[id]) : checked }))
  }
  function setProjectSelected(id: string, checked: boolean, source: 'suggested'|'all') {
    setSelProjs(prev => ({ ...prev, [id]: checked }))
    setSelAllProjs(prev => ({ ...prev, [id]: source==='suggested' ? (checked || prev[id]) : checked }))
  }
  function setAchievementSelected(id: string, checked: boolean, source: 'suggested'|'all') {
    setSelAchs(prev => ({ ...prev, [id]: checked }))
    setSelAllAchs(prev => ({ ...prev, [id]: source==='suggested' ? (checked || prev[id]) : checked }))
  }

  async function suggestPlan() {
    if (disabled) return
    setBusy(true)
    setBusyAction('plan')
    startProgress('Suggesting plan…', 'Browsing your library')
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
      const langPlan = detectLangFromJd(jd)
      const user = buildPlanUserPrompt({ jd, notes, memory: memory || undefined, tone: (settings.planTone || 'guided'), strictBrowse: !!settings.planStrictFirst, lang: langPlan as any })
      const humanizePlanTool = (entry: { name: string; args: any }) => {
        try {
          const nm = String(entry.name||'').toLowerCase()
          const a = entry.args || {}
          if (nm==='list_files') return a.dir ? `Listing ${a.dir}/` : 'Listing library'
          if (nm==='search_library') return a.query ? `Searching "${String(a.query).slice(0,50)}"` : 'Searching library'
          if (nm==='read_file') {
            const p = String(a.path||'')
            const short = p.replace(/^library\//,'')
            const span = (a.start&&a.end) ? ` (lines ${a.start}-${a.end})` : ''
            return `Reading ${short}${span}`
          }
          if (nm==='parse_yaml') return a.path ? `Parsing ${String(a.path).replace(/^library\//,'')}` : 'Parsing YAML'
        } catch {}
        return 'Browsing…'
      }
      let out = await suggestPlanWithChatGPT({
        apiKey: settings.apiKey,
        systemPrompt: planSystemPrompt,
        userPrompt: user,
        model: settings.model || 'gpt-5',
        reasoningEffort: (settings.reasoningPlan || 'medium'),
        onToolCall: (entry)=>{ try { updateProgress(25, humanizePlanTool(entry)) } catch {} }
      })
      // Enforce browse: if no tool calls were used, re-run once with strictBrowse=true
      const usedTools = (out.retrievalLog || []).some(x => x.tool)
      if (!usedTools) {
        const langPlan2 = detectLangFromJd(jd)
        const user2 = buildPlanUserPrompt({ jd, notes, memory: memory || undefined, tone: (settings.planTone || 'guided'), strictBrowse: true, lang: langPlan2 as any })
        out = await suggestPlanWithChatGPT({
          apiKey: settings.apiKey,
          systemPrompt: planSystemPrompt,
          userPrompt: user2,
          model: settings.model || 'gpt-5',
          reasoningEffort: (settings.reasoningPlan || 'medium'),
          onToolCall: (entry)=>{ try { updateProgress(30, humanizePlanTool(entry)) } catch {} }
        })
      }
      const planText = (out.text || '').trim()
      updateProgress(80, 'Synthesizing outline…')
      if (planText) {
        setNotes(planText)
        setMessages(m => [...m, { role:'assistant', content: 'Inserted a suggested plan into Notes.' }])
        // Append plan retrieval log into existing log for transparency
        setRetrievalLog(prev => ([...(prev||[]), { step:'plan', model: out.modelUsed }, ...(out.retrievalLog||[])]))
        // Add to debug
        setDebug(prev => ({ ...(prev||{}), plan: { text: planText, model: out.modelUsed } }))
        // Auto-load Suggested evidence and open the filter for immediate review
        try {
          await loadEvidenceForFilter()
          setFilterOpen(true)
          setFilterTab('suggested')
          preselectFromPlanText(planText)
          setMessages(m => [...m, { role:'assistant', content: 'Loaded Suggested evidence based on the plan.' }])
        } catch {}
      } else {
        setMessages(m => [...m, { role:'assistant', content: 'No plan content returned.' }])
      }
    } catch (e:any) {
      setMessages(m => [...m, { role:'assistant', content: `Plan error: ${e.message || e}` }])
    } finally {
      setBusy(false)
      setBusyAction(null)
      endProgress()
    }
  }

  useEffect(() => {
    // Preload identity name and portfolio for HTML export
    (async () => {
      try {
        const idy = await parseYaml('identity/identity.yaml')
        if (idy?.name && !nameInput) setNameInput(idy.name)
      } catch {}
      // Load persisted contact defaults
      try {
        const saved = JSON.parse(localStorage.getItem('exportContact') || '{}')
        if (saved) {
          setTaglineInput(saved.tagline || '')
          setLocationInput(saved.location || '')
          setPhoneText(saved.phone_text || '')
          setPhoneHref(saved.phone_href || '')
          setEmailText(saved.email_text || '')
          setEmailHref(saved.email_href || '')
          setPortfolioText(saved.portfolio_text || '')
          setPortfolioHref(saved.portfolio_href || '')
        }
      } catch {}
      // Try memory for portfolio site
      if (memory?.portfolio_site && !portfolioHref) {
        setPortfolioHref(memory.portfolio_site)
        const url = String(memory.portfolio_site)
        const host = url.replace(/^https?:\/\//,'').replace(/\/$/,'')
        setPortfolioText(host)
      }
      // Fallback defaults (owner's standard details)
      if (!nameInput) setNameInput('Luka Claudewitz')
      if (!taglineInput) setTaglineInput('BRIDGING TECH, CREATIVITY & EXECUTION')
      if (!locationInput) setLocationInput('2100 København Ø')
      if (!phoneText) setPhoneText('+45 28688343')
      if (!phoneHref) setPhoneHref('tel:+4528688343')
      if (!emailText) setEmailText('luka@claudewitz.dk')
      if (!emailHref) setEmailHref('mailto:luka@claudewitz.dk')
      if (!portfolioHref) setPortfolioHref('https://lukalike.com')
      if (!portfolioText) setPortfolioText('lukalike.com')
    })()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function detectLangFromJd(text: string): 'en'|'da' {
    const t = (text||'').toLowerCase()
    const daHints = [' og ', ' ikke ', ' jeg ', ' til ', ' på ', 'ansøgning', 'københavn', 'erfaring']
    const hasDa = daHints.some(h => t.includes(h)) || /[æøå]/.test(t)
    return hasDa ? 'da' : 'en'
  }

  function openResumeModal() {
    // Prefill resume summary from template-like defaults (editable)
    const lang = resumeLang === 'auto' ? detectLangFromJd(jd) : resumeLang
    if (!resumeSummary1 || !resumeSummary2) {
      if (lang === 'da') {
        setResumeSummary1('Med en baggrund i IT, serviceledelse og kreativ kommunikation arbejder jeg i krydsfeltet mellem teknologi, proces og menneskelig forståelse. Jeg omsætter komplekse idéer til konkrete løsninger, der skaber værdi for både brugere og organisationer.')
        setResumeSummary2('Jeg arbejder praktisk med generativ AI og automatisering til at effektivisere processer og forbedre indholdskvalitet. Samtidig har jeg erfaring med koordinering, brobygning og implementering på tværs af teams og discipliner.')
      } else {
        setResumeSummary1('With a background spanning IT coordination, creative strategy, and content development, I work at the intersection of structure and human relevance—aligning stakeholders, simplifying complexity, and supporting reliable delivery.')
        setResumeSummary2('I apply LLMs and automation to streamline workflows and enhance content quality, paired with training in digital marketing and a creative communication degree. I’m detail‑oriented and outcomes‑focused.')
      }
    }
    // Do not auto-call LLM; let user pick language and click Generate Summary
    setResumeOpen(true)
  }

  function Spinner({ size = 12, color = '#e6edf3' }: { size?: number; color?: string }) {
    return (
      <svg width={size} height={size} viewBox="0 0 50 50" style={{ marginLeft: 6, verticalAlign: '-2px' }}>
        <circle cx="25" cy="25" r="20" stroke={color} strokeWidth="5" fill="none" strokeDasharray="31.4 31.4">
          <animateTransform attributeName="transform" type="rotate" from="0 25 25" to="360 25 25" dur="0.8s" repeatCount="indefinite" />
        </circle>
      </svg>
    )
  }

  async function generateResumeSummaryNow() {
    try {
      const settings = JSON.parse(localStorage.getItem('settings') || '{}')
      if (!settings.apiKey) { return }
      setBusyResumeSummary(true)
      startProgress('Generating resume summary…', 'Preparing inputs…')
      setMessages(m => [...m, { role:'assistant', content:'Generating resume summary…' }])
      const lang = resumeLang === 'auto' ? detectLangFromJd(jd) : resumeLang
      // Gather roles timeline (org/title/current)
      const expFiles = (await listFiles('experience')).filter(p => p.endsWith('.yaml'))
      const roles: { org?: string; title?: string; is_current?: boolean }[] = []
      for (const f of expFiles) {
        const data = await parseYaml(f)
        roles.push({ org: data?.org, title: data?.title, is_current: (data?.period?.end === 'present' || data?.period?.end_year === 'present') })
      }
      updateProgress(20, 'Scanning experience…')
      // Skills snapshot (names only)
      let topSkills: string[] = []
      try {
        const s = await parseYaml('skills/skills.yaml')
        if (Array.isArray(s?.skills)) topSkills = (s.skills as any[]).map(x => x?.name_en || x?.name_da).filter(Boolean).slice(0, 12)
      } catch {}
      updateProgress(35, 'Collecting skills…')
      // Exemplars from template JSON
      const exemplars = (lang === 'da')
        ? [
            'Med en baggrund i IT, serviceledelse og kreativ kommunikation arbejder jeg i krydsfeltet mellem teknologi, proces og menneskelig forståelse. Jeg har erfaring med at omsætte komplekse idéer til konkrete løsninger, der skaber værdi – både for brugere og organisation.',
            'Gennem arbejde med generativ AI og sprogmodeller har jeg oparbejdet praktisk forståelse for automatisering, integration og optimering, og jeg holder mig naturligt opdateret på teknologiske trends. Min erfaring som Service Manager og afdelingsansvarlig har givet mig stærke kompetencer i koordinering, brobygning og implementering.'
          ]
        : [
            'With a background in IT coordination, creative strategy, and content development, I work at the intersection of digital structure and human relevance. My experience managing change projects for large clients like Arla and DSB has honed my ability to align stakeholders, simplify complexity, and drive reliable outcomes across teams and systems.',
            'Holding a bachelor’s in Creative Communication and trained in SEO and digital marketing, I bring a strong foundation in crafting engaging, high‑quality content that performs. I combine this with practical experience using LLMs, automation tools, and light coding (Python, SQL) to streamline workflows and enhance content value. I’m curious, detail‑oriented, and driven by the belief that great content isn’t just compliant — it connects.'
          ]
      const angleText = (debug?.angleBridge || '').toString()
      const jdText = jd
      updateProgress(50, 'Composing summary…')
      const out = await generateResumeSummary({ apiKey: settings.apiKey, model: settings.model || 'gpt-5', lang: (lang as any), angleText, jdText, roles, topSkills, exemplars, targetPerPara: 300, maxPerPara: 360, targetCompany: company, targetRole: title, reasoningEffort: (settings.reasoningResume || 'medium') })
      if (out?.paragraphs?.[0]) setResumeSummary1(out.paragraphs[0])
      if (out?.paragraphs?.[1]) setResumeSummary2(out.paragraphs[1])
      if (out?.paragraphs?.[0]) {
        const snip = '“' + out.paragraphs[0].slice(0, 60) + (out.paragraphs[0].length>60?'…':'') + '”'
        updateProgress(100, `First sentence: ${snip}`)
        setMessages(m => [...m, { role:'assistant', content: 'Summary: ' + out.paragraphs[0].slice(0, 60) + (out.paragraphs[0].length>60?'…':'') }])
      }
    } catch (e) {
      console.warn('LLM summary generation failed; keeping current entries', e)
    } finally {
      setBusyResumeSummary(false)
      endProgress()
    }
  }

  async function doExportHtml() {
    try {
      setBusy(true)
      const lang = htmlLang === 'auto' ? detectLangFromJd(jd) : htmlLang
      // Persist contact defaults
      localStorage.setItem('exportContact', JSON.stringify({
        tagline: taglineInput, location: locationInput,
        phone_text: phoneText, phone_href: phoneHref,
        email_text: emailText, email_href: emailHref,
        portfolio_text: portfolioText, portfolio_href: portfolioHref,
      }))
      const usedProject = !!(evidenceMap && Array.isArray((evidenceMap as any).projects) && (evidenceMap as any).projects.length > 0)
      const res = await exportHtmlCoverLetter({
        title, company, role: title, variant: htmlVariant, lang: lang as any,
        identity: {
          name: nameInput,
          tagline: taglineInput,
          location: locationInput,
          phone_text: phoneText,
          phone_href: phoneHref,
          email_text: emailText,
          email_href: emailHref,
          portfolio_text: portfolioText,
          portfolio_href: portfolioHref,
        },
        letterMd: draft,
        usedProject,
        overwrite: overwriteHtml,
      })
      setMessages(m => [...m, { role:'assistant', content: `Exported HTML to ${res.file}` }])
      setLastCoverExportFile(res.file)
      setHtmlOpen(false)
      if (renderPdfHtml) {
        try { await renderPdf(res.file); setMessages(m => [...m, { role:'assistant', content: `Also saved PDF next to HTML.` }]) } catch (e:any) { setMessages(m => [...m, { role:'assistant', content: `PDF render failed: ${e?.message||e}` }]) }
      }
      if (window.confirm('Open in Finder?')) { try { await revealInFinder(res.file) } catch {} }
    } catch (e: any) {
      alert(e?.toString?.() || 'Export failed')
    } finally {
      setBusy(false)
    }
  }

  function pickKeywords(text: string) {
    return Array.from(new Set(text.toLowerCase().match(/[a-zæøåA-ZÆØÅ]{3,}/g) ?? []))
      .filter(w => w.length > 3)
      .slice(0, 8)
  }

  function detectCategoryLite(text: string) {
    const t = (text||'').toLowerCase()
    const has = (arr: string[]) => arr.some(k => t.includes(k))
    const hasWord = (re: RegExp) => re.test(t)
    const pm = ['project manager','delivery','rollout','stakeholder','change manager','program manager','technical program manager']
    const admincs = ['administrativ','admin','kundeservice','customer service','client success','customer success','support','service']
    const ux = ['ux','content design','ux writer','ui','product','experience']
    const strategy = ['strategy','strategic','analysis','research','insight','commercial']
    const copyHints = ['copywriter','copywriting','branding','brand voice','story','storytelling','campaign','tagline','tone of voice','creative']
    return {
      isCopy: has(copyHints),
      isPM: has(pm),
      isAdminCS: has(admincs),
      isUX: has(ux),
      isStrategy: has(strategy),
      invitesInnovation: has(['innovation','innovative','experimentation','prototype','prototyping','automation']) || hasWord(/\bai\b/i) || hasWord(/\bllm\b/i)
    }
  }

  function tokenize(text: string): string[] {
    return (text || '').toLowerCase().match(/[a-z0-9æøå]+/gi)?.filter(t => t.length >= 3) || []
  }

  // Build a dynamic lexicon from role facts, skills candidates, and strengths exemplars to avoid hardcoded lists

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
    setBusyAction('draft')
    startProgress('Generating draft…', 'Retrieving evidence…')
    setMessages(m => [...m, { role:'user', content: `Generate draft for ${title} at ${company}.` }])
    try {
      const settings = JSON.parse(localStorage.getItem('settings') || '{}')
      if (!settings.apiKey) {
        setMessages(m => [...m, { role:'assistant', content: 'Please add your OpenAI API key in Settings.' }])
        setBusy(false)
        return
      }
      // Retrieve evidence first to enforce grounding (always gather a fresh log)
      const cat0 = detectCategoryLite(jd + ' ' + notes)
      const limits = cat0.invitesInnovation ? { projects: 2 } : undefined
      const { evidence, log, hasCurrentRole } = await retrieveEvidence(jd, notes, limits as any)
      updateProgress(20, 'Retrieving evidence…')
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
      const claimsOut = await buildClaimsWithChatGPT({ apiKey: settings.apiKey, systemPrompt: claimsSystemPrompt, userPrompt: claimsUser, model: settings.model || 'gpt-5', reasoningEffort: (settings.reasoningClaims || 'medium') })
      updateProgress(55, 'Extracting claims…')
      const { validated, violations, perClaimDebug } = validateClaims(claimsOut.claims, allowedEvidence as any, hasCurrentRole, { model: claimsOut.modelUsed, jd })
      setClaims(validated)
      setClaimsModel(claimsOut.modelUsed)
      if (validated && validated[0]?.claim_text) {
        setMessages(m => [...m, { role:'assistant', content: 'Claims: ' + validated[0].claim_text.slice(0, 80) + (validated[0].claim_text.length>80?'…':'') }])
        const snip = '“' + validated[0].claim_text.slice(0, 60) + (validated[0].claim_text.length>60?'…':'') + '”'
        updateProgress(65, `First claim: ${snip}`)
      }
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
      // Contextual suggestion (optional): generate and validate; insert only if strong
      let suggestionLine: string | null = null
      try {
        const mode = (settings.suggestionIntensity || 'preview') as 'off'|'preview'|'auto'
        if (mode !== 'off') {
          const lang = detectLangFromJd(jd)
          const sug = await generateContextualSuggestion({ apiKey: settings.apiKey, model: settings.model || 'gpt-5', lang, jdText: jd, claims: validated, persona: memory || undefined, reasoningEffort: 'low' })
          if (sug) {
            const v = validateSuggestion(sug, jd, validated, lang)
            if (v.ok) {
              suggestionLine = sug
            } else {
              console.warn('Suggestion rejected by validator', v)
            }
          }
        }
      } catch (e) { console.warn('Suggestion generation failed', e) }
      // Stage 2: Compose strictly from validated claims
      const composeUser = buildComposeUserPrompt({ company, title, jd, notes, evidence: allowedEvidence, hasCurrentRole, claims: validated, memory: memory || undefined, angleBridge, suggestionLine, portfolioRequested: jdRequestsPortfolio(jd) })
      const out = await composeWithChatGPT({
        apiKey: settings.apiKey,
        systemPrompt: composeSystemPrompt,
        userPrompt: composeUser,
        strictMode: !!settings.strictMode,
        model: settings.model || 'gpt-5',
        reasoningEffort: (settings.reasoningCompose || 'high'),
        onToolCall: (entry) => {
          try {
            const nm = String(entry.name||'').toLowerCase()
            const a = entry.args || {}
            let sub = ''
            if (nm==='parse_yaml' && /writing\/style\.yaml/i.test(String(a.path||''))) sub = 'Reading style guidelines…'
            else if (nm==='read_file') sub = `Reading ${(String(a.path||'').replace(/^library\//,''))}`
            else if (nm==='search_library') sub = a.query ? `Searching "${String(a.query).slice(0,50)}"` : 'Searching library'
            else if (nm==='list_files') sub = a.dir ? `Listing ${a.dir}/` : 'Listing library'
            if (sub) updateProgress(70, sub)
          } catch {}
        }
      })
      updateProgress(90, 'Composing cover letter…')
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
      if (normalized) setMessages(m => [...m, { role:'assistant', content: 'Compose: ' + normalized.split(/\n/)[0].slice(0, 80) + (normalized.length>80?'…':'') }])
      if (normalized) {
        const firstLine = normalized.split(/\n/)[0]
        const snip = '“' + firstLine.slice(0, 60) + (firstLine.length>60?'…':'') + '”'
        updateProgress(100, `Opening line: ${snip}`)
      }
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
      setBusyAction(null)
      endProgress()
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

  function toggleGroupCollapse(mapSetter: (v: Record<string, boolean>)=>void, current: Record<string, boolean>, key: string) {
    mapSetter({ ...current, [key]: !current[key] })
  }

  function groupBulletsByOrg(list: any[]): Record<string, any[]> {
    const groups: Record<string, any[]> = {}
    for (const b of list || []) {
      const org = String(b.org || 'Other')
      if (!groups[org]) groups[org] = []
      groups[org].push(b)
    }
    return groups
  }

  function selectionSummary() {
    const sb = Object.values(selBullets).filter(Boolean).length + Object.values(selAllBullets).filter(Boolean).length
    const sp = Object.values(selProjs).filter(Boolean).length + Object.values(selAllProjs).filter(Boolean).length
    const sa = Object.values(selAchs).filter(Boolean).length + Object.values(selAllAchs).filter(Boolean).length
    const sk = Object.values(selSkills).filter(Boolean).length
    return `Selected — Bullets: ${sb} • Projects: ${sp} • Achievements: ${sa} • Skills: ${sk}`
  }

  async function applyFilter() {
    try {
      if (!rawEvidence) {
        await loadEvidenceForFilter()
      }
      setFilterActive(true)
      setMessages(m => [...m, { role:'assistant', content: `Filter applied. ${selectionSummary()}` }])
    } catch {
      // no-op
    }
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

  // Preselect items referenced in a plan text (ids or file paths)
  function preselectFromPlanText(plan: string) {
    try {
      if (!plan || !rawEvidence) return
      const text = plan.toLowerCase()
      // Experience files referenced: select all bullets under that file if present in Suggested
      const expFileMatches = Array.from(text.matchAll(/experience\/[a-z0-9_\-]+\.yaml/g))
      const expFiles = new Set(expFileMatches.map(m => m[0]))
      if (expFiles.size > 0) {
        setSelBullets(prev => {
          const next = { ...prev }
          for (const b of (rawEvidence.experience_bullets||[])) {
            if (b.file && expFiles.has(String(b.file).toLowerCase())) next[b.id] = true
          }
          return next
        })
      }
      // Project ids referenced
      if (Array.isArray(rawEvidence.projects)) {
        const ids = new Set(rawEvidence.projects.map((p:any)=> String(p.id).toLowerCase()))
        const found: string[] = []
        ids.forEach(id => { if (text.includes(id)) found.push(id) })
        if (found.length) {
          setSelProjs(prev => {
            const next = { ...prev }
            for (const p of (rawEvidence.projects||[])) if (found.includes(String(p.id).toLowerCase())) next[p.id] = true
            return next
          })
        }
      }
      // Achievement ids referenced
      if (Array.isArray(rawEvidence.achievements)) {
        const ids = new Set(rawEvidence.achievements.map((a:any)=> String(a.id).toLowerCase()))
        const found: string[] = []
        ids.forEach(id => { if (text.includes(id)) found.push(id) })
        if (found.length) {
          setSelAchs(prev => {
            const next = { ...prev }
            for (const a of (rawEvidence.achievements||[])) if (found.includes(String(a.id).toLowerCase())) next[a.id] = true
            return next
          })
        }
      }
    } catch {}
  }

  async function exportAll() {
    if (disabled) return
    const res = await exportSession({ title, company, jd, notes, coverLetterMd: draft, evidenceMap: evidenceMap ?? undefined, retrievalLog: retrievalLog ?? undefined, chatLines: chatLines ?? undefined, claims: claims ?? undefined, debug: debug ?? undefined, model: { claims: claimsModel, compose: composeModel } })
    setMessages(m => [...m, { role:'assistant', content: `Exported to ${res.folder}` }])
  }

  function buildPeriod(start?: number, end?: number | 'present') {
    const s = start ? String(start) : ''
    const e = end === 'present' ? 'present' : (end ? String(end) : '')
    if (s && e) return `${s} – ${e}`
    if (s && !e) return `${s} – present`
    return ''
  }

  function trimOneLine(s: string, maxChars = 220) {
    const line = (s || '').replace(/\s+/g, ' ').trim()
    if (line.length <= maxChars) return line
    const cut = line.slice(0, maxChars)
    // Prefer boundary punctuation first (treat clause ends as acceptable): . ? ! ; : — – or spaced dash " - "
    const boundaries: number[] = []
    const pushIdx = (idx: number) => { if (idx >= 0) boundaries.push(idx) }
    pushIdx(cut.lastIndexOf('.'))
    pushIdx(cut.lastIndexOf('?'))
    pushIdx(cut.lastIndexOf('!'))
    pushIdx(cut.lastIndexOf(';'))
    pushIdx(cut.lastIndexOf(':'))
    pushIdx(cut.lastIndexOf('—'))
    pushIdx(cut.lastIndexOf('–'))
    // spaced dash boundary
    pushIdx(cut.lastIndexOf(' - '))
    const lastBoundary = boundaries.length ? Math.max(...boundaries) : -1
    if (lastBoundary >= Math.floor(maxChars * 0.6)) {
      let out = cut.slice(0, lastBoundary + 1).trim()
      // Normalize clause enders ; : — – to a period for consistency
      if (/[;:—–]$/.test(out)) out = out.replace(/[;:—–]+$/,'').trim() + '.'
      // If it ends with spaced dash marker
      if (/ - $/.test(out)) out = out.replace(/ - $/,'').trim() + '.'
      return out
    }
    // Fallback: trim to last space, avoid dangling stopwords, then add period
    let end = cut.lastIndexOf(' ')
    if (end < 0) return cut // hard cut fallback
    let out = cut.slice(0, end).trim()
    const stop = new Set(['the','a','an','and','or','to','of','for','with','by','from','into','across','in','on','at','as','new','their','our','my'])
    const tokens = out.split(' ')
    while (tokens.length > 0 && stop.has(tokens[tokens.length - 1].toLowerCase())) tokens.pop()
    out = tokens.join(' ').trim()
    if (!/[.!?]$/.test(out)) out = out + '.'
    return out
  }

  function pickDisplayTitle(data: any, lang: 'en'|'da'): string {
    const aliases: string[] = Array.isArray(data?.role_aliases) ? data.role_aliases : []
    if (aliases.length > 0) {
      // Prefer localized alias, then the shortest alias to keep layout tight
      if (lang === 'da') {
        const daPref = aliases.find(a => /[æøåÆØÅ]|kreativ|koordinator|teknisk/i.test(a))
        if (daPref) return daPref
      } else {
        const enPref = aliases.find(a => /^[ -~]+$/.test(a)) // ASCII-ish heuristic
        if (enPref) return enPref
      }
      return aliases.slice().sort((a,b)=> a.length - b.length)[0]
    }
    return String(data?.title || '')
  }

  async function doExportResume() {
    try {
      setBusy(true)
      setBusyResumeExport(true)
      startProgress('Exporting resume…', 'Gathering profile and experience…')
      const lang = resumeLang === 'auto' ? detectLangFromJd(jd) : resumeLang
      const cvLabel = 'CURRICULUM VITAE'
      // Capture raw generations explicitly for debug (avoid relying on async state)
      let skillsRawGenerated: string[] | null = null
      let strengthsRawGenerated: { icon: string; title: string; description: string }[] | null = null
      let strengthsValidator: any[] | null = null

      // Contact + identity
      const identity = {
        name: nameInput || 'Luka Claudewitz',
        tagline: taglineInput || 'BRIDGING TECH, CREATIVITY & EXECUTION',
        location: locationInput || undefined,
        phone_text: phoneText || undefined,
        phone_href: phoneHref || undefined,
        email_text: emailText || undefined,
        email_href: emailHref || undefined,
        website_text: portfolioText || undefined,
        website_href: portfolioHref || undefined,
        headshot: 'assets/CV files/Images/Luka headshot.png',
      }

      // Experience: ONLY adapt descriptions via LLM; keep employer, title, and years as curated
      const expFiles = (await listFiles('experience')).filter(p => p.endsWith('.yaml'))
      const factsByOrg: Record<string,string> = {}
      for (const f of expFiles) {
        const data = await parseYaml(f)
        const employer = data?.org || ''
        if (!employer) continue
        const parts: string[] = []
        if (data?.summary) parts.push(String(data.summary))
        if (Array.isArray(data?.bullets)) {
          for (const b of data.bullets) if (b?.text) parts.push(String(b.text))
        }
        // Keep facts compact
        const facts = parts.join(' ').replace(/\s+/g, ' ').slice(0, 1200)
        factsByOrg[employer] = facts
      }
      const curatedEn = [
        { employer: 'Nord DDB Copenhagen', title: 'Junior creative', period: '2024 – 2024' },
        { employer: 'PONG', title: 'Junior creative', period: '2023 – 2024' },
        { employer: 'Freelance', title: 'Photographer', period: '2020 – 2021' },
        { employer: 'Novo Nordisk IT', title: 'Change Manager', period: '2013 – 2019' },
        { employer: 'ADmire ApS', title: 'Quality and Support Coordinator', period: '2009 – 2013' },
        { employer: 'IBM Dublin', title: 'Technical representative', period: '2008 – 2009' },
      ]
      const curatedDa = [
        { employer: 'Nord DDB Copenhagen', title: 'Junior creative', period: '2024 – 2024' },
        { employer: 'PONG', title: 'Junior creative', period: '2023 – 2024' },
        { employer: 'Freelance', title: 'Fotograf', period: '2020 – 2021' },
        { employer: 'Novo Nordisk IT', title: 'Change Manager', period: '2013 – 2019' },
        { employer: 'ADmire ApS', title: 'Quality & Support Coordinator', period: '2009 – 2013' },
        { employer: 'IBM Dublin', title: 'Technical representative', period: '2008 – 2009' },
      ]
      const defaultDescEn: Record<string,string> = {
        'Nord DDB Copenhagen': 'Developed concepts and campaigns for both existing and new clients. Collaborated closely with creative teams to prepare presentations, focusing on cross-media campaigns, visual identity, and concept development.',
        'PONG': 'Created campaign concepts rooted in data and audience insight. Collaborated with internal teams and clients to ensure brand-aligned messaging and creative strategy.',
        'Freelance': 'Portrait, fashion, and street photography with emphasis on lighting, composition, and post-production in Lightroom and Photoshop.',
        'Novo Nordisk IT': 'Planned and executed complex infrastructure changes for enterprise clients, aligning stakeholders and communicating scope, expectations, and risks.',
        'ADmire ApS': 'Led service operations with focus on structure, consistency, and user satisfaction. Drove process improvements and documentation quality.',
        'IBM Dublin': 'Supported operational tech infrastructure across internal and external systems with troubleshooting and technical assistance.',
      }
      const defaultDescDa: Record<string,string> = {
        'Nord DDB Copenhagen': 'Udviklede koncepter og kampagner for eksisterende og nye kunder i tæt samarbejde med kreative teams.',
        'PONG': 'Koncepter baseret på data og målgruppeindsigt. Understøttede brand-alignment og kreativ strategi.',
        'Freelance': 'Portræt-, mode- og gadefotografi med fokus på lys, komposition og efterbehandling.',
        'Novo Nordisk IT': 'Planlagde og eksekverede komplekse infrastrukturændringer og sikrede alignment på tværs af interessenter.',
        'ADmire ApS': 'Drev serviceprocesser, dokumentation og forbedringer med fokus på struktur og brugertilfredshed.',
        'IBM Dublin': 'Supporterede interne og eksterne systemer med fejlsøgning og teknisk assistance.',
      }

      const curated = (lang === 'da') ? curatedDa : curatedEn
      // Default descriptions (fallbacks)
      const defaultDesc: Record<string,string> = (lang === 'da') ? defaultDescDa : defaultDescEn

      // Try LLM generation of short lines (facts-only, angle-aware, exemplar-guided)
      let llmLines: { employer: string; line: string }[] = []
      try {
        const settings = JSON.parse(localStorage.getItem('settings') || '{}')
        if (settings.apiKey) {
          const angleText = (()=>{
            const ang = (debug?.angleBridge || '').toString()
            const cat = detectCategoryLite(jd + ' ' + notes)
            const kws = Array.from(new Set((jd || '').toLowerCase().match(/[a-zæøå0-9A-ZÆØÅ]{4,}/g) ?? [])).slice(0,12).join(', ')
            const flags = [cat.isCopy?'copy':null, cat.isPM?'pm':null, cat.isAdminCS?'admin/cs':null, cat.isUX?'ux':null, cat.isStrategy?'strategy':null].filter(Boolean).join(', ')
            return `Angle: ${ang}\nJD focus: categories [${flags}] invitesInnovation=${cat.invitesInnovation}. Keywords: ${kws}`
          })()
          const roles = curated.map(c => ({ employer: c.employer, facts: factsByOrg[c.employer] || '' }))
          const exemplars = curated.map(c => ({ employer: c.employer, example: defaultDesc[c.employer] || '' }))
          const isG5 = String(settings.model || 'gpt-5').toLowerCase().startsWith('gpt-5')
          // Bias GPT‑5 to 225 to leave room for boundary trimming; keep 235 for 4o
          llmLines = await generateResumeExperienceLines({ apiKey: settings.apiKey, model: settings.model || 'gpt-5', lang: (lang as any), angleText, roles, exemplars, maxChars: isG5 ? 225 : 235, reasoningEffort: (settings.reasoningResume || 'medium') })
          if (llmLines && llmLines[0]?.line) setMessages(m => [...m, { role:'assistant', content: 'Experience: ' + llmLines[0].line.slice(0, 80) + (llmLines[0].line.length>80?'…':'') }])
        }
      } catch (e) {
        console.warn('Resume LLM lines failed, using defaults', e)
      }
      const llmByOrg: Record<string,string> = {}
      for (const x of llmLines) if (x?.employer && x?.line) llmByOrg[x.employer] = trimOneLine(x.line, 235)

      // Build lexicons for leak detection
      const jdTokens = new Set<string>(tokenize(jd))
      const factsLexicon = new Set<string>()
      Object.values(factsByOrg).forEach(txt => tokenize(txt).forEach(t => factsLexicon.add(t)))
      const stop = new Set<string>(['and','the','with','from','for','that','this','into','across','over','under','also','plus','using','while','among','amongst','their','there','these','those','within','without','about','above','below'])
      const expItems = curated.map(item => {
        const employer = item.employer
        let desc = llmByOrg[employer] || defaultDesc[employer] || ''
        // Lexical validator: reject only if too many tokens are out-of-facts AND present in JD (reduce false fallbacks)
        if (desc && factsByOrg[employer]) {
          const factsTokens = new Set<string>(tokenize(factsByOrg[employer]))
          const genTokens = tokenize(desc)
          const oov = genTokens.filter(t => !factsTokens.has(t))
          const overlap = oov.filter(t => jdTokens.has(t) && t.length > 3 && !stop.has(t))
          const tooMuchLeak = overlap.length > (lang === 'da' ? 5 : 3)
          if (tooMuchLeak) desc = defaultDesc[employer] || desc
          // Additional guard: require minimal overlap with facts and forbid refusal/generic placeholders
          const contentOverlap = genTokens.filter(t => factsTokens.has(t) && t.length > 3).length
          const forbidden = /\b(no\s+(available\s+)?facts|no\s+facts|not\s+available|cannot\s+summariz|n\/?a|no\s+data)\b/i
          if (contentOverlap < 2 || forbidden.test(desc)) {
            desc = defaultDesc[employer] || (contentOverlap < 2 ? (factsByOrg[employer] || '') : desc)
          }
        }
        return { employer, title: item.title, period: item.period, description: desc }
      })
      try {
        const expFirst = expItems[0]?.description || ''
        if (expFirst) {
          const snip = '“' + expFirst.slice(0, 60) + (expFirst.length>60?'…':'') + '”'
          updateProgress(40, `First one‑liner: ${snip}`)
        } else {
          updateProgress(35, 'Experience ready')
        }
      } catch {}

      // Education: keep as curated (do not adapt)
      const education = (lang === 'da')
        ? [
            { institution: 'Bachelor i Visuel Kommunikation, DMJX', period: '2021 – 2024', description: 'Struktureret tilgang til konceptudvikling, der bygger bro mellem teknologi og kommunikation.' },
            { institution: 'AP Degree i Sales & Marketing, Bigum&Co', period: '2019 – 2019', description: 'Salg- og markedsføringsprincipper samt digitale kommunikationsteknikker til at fremme forretningsvækst og styrke brandbevidsthed.' },
            { institution: 'Data- og kommunikation, TEC', period: '2009 – 2011', description: 'Viden og anvendelse af data og software inden for kommunikationssystemer og netværksteknologier.' },
          ]
        : [
            { institution: 'Bachelor in Visual Communication, DMJX', period: '2021 – 2024', description: 'Structured approach to concept development bridging technology and communication.' },
            { institution: 'AP Degree in Sales and Marketing, Bigum&Co', period: '2019 – 2019', description: 'Sales strategies, marketing principles, and digital communication techniques to drive business growth and brand awareness.' },
            { institution: 'Data and communication, TEC', period: '2009 – 2011', description: 'Knowledge and application within data and software in communication systems, and network technologies.' },
          ]

      // Skills (Traditional): adapt/reorder from curated candidates via LLM
      const skillsCandidates = (lang === 'da')
        ? [
            'Tværfaglig koordinering og samarbejde',
            'Anvendt brug af AI/LLMs og automationsværktøjer',
            'SEO‑principper og digital content‑strategi',
            'Projektplanlægning og leverancesporing',
            'Struktureret dokumentation og alignment',
            'Prompt engineering og generative workflows',
            'Brugercentreret tænkning på tværs af platforme',
          ]
        : [
            'Cross-functional coordination and collaboration',
            'Applied use of AI, LLMs, and automation tools',
            'SEO principles and digital content strategy',
            'Project planning and delivery tracking',
            'Structured documentation and alignment',
            'Prompt engineering and generative workflows',
            'User-centered thinking across platforms',
          ]
      let skills = skillsCandidates
      try {
        const settings = JSON.parse(localStorage.getItem('settings') || '{}')
        if (settings.apiKey) {
          const sk = await generateResumeSkills({ apiKey: settings.apiKey, model: settings.model || 'gpt-5', lang: (lang as any), jdText: jd, angleText: (debug?.angleBridge||'').toString(), candidates: skillsCandidates, count: 7, maxCharsPerBullet: 75, reasoningEffort: (settings.reasoningResume || 'medium') })
          if (Array.isArray(sk) && sk.length === 7) {
            if (sk[0]) setMessages(m => [...m, { role:'assistant', content: 'Skills: ' + String(sk[0]).slice(0, 60) + (String(sk[0]).length>60?'…':'') }])
            // Lexical check: ensure generated bullets don't introduce JD-only qualifiers outside candidates
            const candLex = new Set<string>()
            skillsCandidates.forEach(s => tokenize(s).forEach(t => candLex.add(t)))
            const stop = new Set<string>(['and','the','with','from','for','that','this','into','across','over','under','also','plus','using','while','among','their','there','these','those','within','without','about','above','below'])
            const safe = new Set<string>(['improve','improves','improving','raise','raising','clarity','consistent','consistency','handoffs','handoff','outcomes','quality','delivery','alignment','aligned','structure','structured','focus','focused'])
            // Expand safe lexicon for GPT‑5 paraphrases (JD‑aware, resume‑neutral)
            const isG5 = String(settings.model || 'gpt-5').toLowerCase().startsWith('gpt-5')
            if (isG5) ['systems','workflows','dependencies','ownership','scaling','operations','teams','channels','markets','visibility','progress','integrated','integration','cohesive','cross','cross-organization','cross‑organization','across'].forEach(t => safe.add(t))
            const leakThreshold = (lang === 'da') ? (isG5 ? 12 : 8) : (isG5 ? 9 : 5)
            const filtered = sk.map((b, idx) => {
              const toks = tokenize(b)
              const extra = toks.filter(t => !candLex.has(t))
              const overlap = extra.filter(t => jdTokens.has(t) && !factsLexicon.has(t) && t.length > 3 && !stop.has(t) && !safe.has(t))
              const tooMuchLeak = overlap.length > leakThreshold
              return tooMuchLeak ? skillsCandidates[idx] : b
            })
            skills = filtered
            // Save raw vs final for debug
            setDebug(prev => ({ ...(prev||{}), skills_raw_generated: sk }))
            skillsRawGenerated = sk
          }
        }
      } catch (e) { console.warn('Skills generation failed; using defaults', e) }
      try {
        const sk0 = skills?.[0] || ''
        if (sk0) {
          const snip = '“' + String(sk0).slice(0, 60) + (String(sk0).length>60?'…':'') + '”'
          updateProgress(60, `First skill: ${snip}`)
        } else {
          updateProgress(55, 'Skills ready')
        }
      } catch {}

      // Strengths (Traditional): fixed icons; adapt microcopy via LLM (fallback to localized defaults)
      const strengthsDefault = (lang === 'da')
        ? [
            { icon:'i-puzzle', title:'Datadrevet problemløsning', description:'Oversætter brugerbehov til effektive, dataunderstøttede løsninger og sikrer fælles retning.' },
            { icon:'i-ai', title:'Anvendt AI‑kompetence', description:'Praktisk erfaring med LLMs og automatisering til at accelerere research, levering og eksperimenter.' },
            { icon:'i-heart', title:'Menneskecentreret teknologi', description:'Fokus på klarhed og tilgængelighed, så teknologi gavner både brugeroplevelse og forretning.' },
          ]
        : [
            { icon:'i-puzzle', title:'Technology-driven problem-solving', description:'Adept at translating user needs into effective, data-informed solutions and aligning cross-functional stakeholders.' },
            { icon:'i-ai', title:'Applied AI literacy', description:'Hands-on experience applying LLMs and automation to accelerate research, delivery, and experimentation.' },
            { icon:'i-heart', title:'Humanizing technology', description:'A focus on clarity and accessibility so systems and content serve both user experience and business outcomes.' },
          ]
      let strengths = strengthsDefault
      let usedGeneratedStrengths = false
      try {
        const settings = JSON.parse(localStorage.getItem('settings') || '{}')
        if (settings.apiKey && includeStrengths) {
          const themes = [
            { icon:'i-puzzle' as const, theme: (lang==='da') ? 'Struktur, leverance, problemløsning' : 'Structure, delivery, problem-solving' },
            { icon:'i-ai' as const, theme: (lang==='da') ? 'Anvendt AI/LLMs, automation' : 'Applied AI/LLMs, automation' },
            { icon:'i-heart' as const, theme: (lang==='da') ? 'Klar, menneskecentreret kommunikation' : 'Clear, human-centered communication' },
          ]
          const exBase = strengthsDefault
          const exUsed = (strengthsHints && strengthsEdits && strengthsEdits.length===3)
            ? exBase.map((e, i) => ({
                icon: e.icon,
                title: (strengthsEdits?.[i]?.title || e.title),
                description: (strengthsEdits?.[i]?.description || e.description)
              }))
            : exBase
          const gen = await generateResumeStrengths({ apiKey: settings.apiKey, model: settings.model || 'gpt-5', lang: (lang as any), jdText: jd, angleText: (debug?.angleBridge||'').toString(), themes, exemplars: exUsed, maxDescChars: 140, reasoningEffort: (settings.reasoningResume || 'medium') })
          // Always record raw generation for debug regardless of acceptance outcome
          try { strengthsRawGenerated = Array.isArray(gen) ? gen : null } catch {}
          if (Array.isArray(gen) && gen.length === 3) {
            if (gen[0]?.title) setMessages(m => [...m, { role:'assistant', content: 'Strengths: ' + gen[0].title + ' — ' + String(gen[0].description||'').slice(0, 40) + (String(gen[0].description||'').length>40?'…':'') }])
            // Tolerant lexical check: allow JD-aware but resume-neutral microcopy
            const exLex = exUsed.map(e => new Set<string>(tokenize(`${e.title} ${e.description}`)))
            const stop = new Set<string>(['and','the','with','from','for','that','this','into','across','over','under','also','plus','using','while','among','their','there','these','those','within','without','about','above','below'])
            const baseSafe = ['clarity','consistent','consistency','handoffs','handoff','outcomes','quality','delivery','alignment','aligned','structure','structured','user','users','focus','focused']
            const isG5 = String(settings.model || 'gpt-5').toLowerCase().startsWith('gpt-5')
            const safe = new Set<string>(baseSafe)
            if (isG5) ['systems','system','workflows','workflow','dependencies','dependency','ownership','own','owning','scaling','scale','operations','operation','teams','team','channels','channel','markets','market','visibility','visible','progress','integrated','integration','integrate','cohesive','cohere','cross','cross-organization','cross‑organization','across','modernize','modernization','platform','program','programs','inclusive','diverse','audiences','audience','communication','communicate','communicating'].forEach(t => safe.add(t))
            const jdNorm = new Set<string>(normalizeTokens(Array.from(jdTokens)))
            const leakRatioThreshold = (lang === 'da') ? (isG5 ? 0.45 : 0.28) : (isG5 ? 0.38 : 0.20)
            const leakCountThreshold = (lang === 'da') ? (isG5 ? 13 : 6) : (isG5 ? 10 : 3)
            const strengthsDecisions: { index:number; title:string; description:string; tokens_total:number; extra_tokens:string[]; jd_overlap:string[]; ratio:number; accepted:boolean; reason:string }[] = []
            strengths = gen.map((g, i) => {
              const lex = new Set<string>()
              tokenize(themes[i].theme).forEach(t => lex.add(normalizeToken(t)))
              exLex[i].forEach(t => lex.add(normalizeToken(t)))
              factsLexicon.forEach(t => lex.add(normalizeToken(t)))
              const toks = normalizeTokens([...tokenize(g.title), ...tokenize(g.description)])
              const extra = toks.filter(t => !lex.has(t))
              const overlap = extra.filter(t => jdNorm.has(t) && t.length > 2 && !stop.has(t) && !safe.has(t))
              const hasDigits = /\d/.test(g.title + ' ' + g.description)
              const ratio = overlap.length / Math.max(1, toks.length)
              const tooMuchLeak = hasDigits || overlap.length > leakCountThreshold || ratio > leakRatioThreshold
              strengthsDecisions.push({ index: i, title: g.title, description: g.description, tokens_total: toks.length, extra_tokens: extra.slice(0,20), jd_overlap: overlap.slice(0,20), ratio: Number(ratio.toFixed(3)), accepted: !tooMuchLeak, reason: tooMuchLeak ? (hasDigits ? 'digits' : (overlap.length > leakCountThreshold ? 'count' : 'ratio')) : 'ok' })
              return tooMuchLeak ? strengthsDefault[i] : g
            })
            setDebug(prev => ({ ...(prev||{}), strengths_raw_generated: gen, strengths_validator: strengthsDecisions }))
            strengthsValidator = strengthsDecisions
            usedGeneratedStrengths = true
          }
        }
      } catch (e) { console.warn('Strengths generation failed; using defaults', e) }
      // If generation succeeded but validator path failed (no decisions), prefer generated strengths over defaults
      if (!usedGeneratedStrengths && Array.isArray(strengthsRawGenerated) && strengthsRawGenerated.length === 3) {
        strengths = strengthsRawGenerated
      }
      try {
        const st0 = strengths?.[0]
        if (st0 && (st0.title || st0.description)) {
          const snip = '“' + (st0.title || '').toString() + (st0.description ? (' — ' + String(st0.description).slice(0, 40) + (String(st0.description).length>40?'…':'')) : '') + '”'
          updateProgress(80, `First strength: ${snip}`)
        } else {
          updateProgress(75, 'Strengths ready')
        }
      } catch {}

      const summary = [resumeSummary1, resumeSummary2].map(s=> s.trim()).filter(Boolean)

      // Apply Strengths edits if provided
      if (!strengthsHints && includeStrengths && strengthsEdits && strengthsEdits.length === 3) {
        const hasEdits = strengthsEdits.some(e => (e.title||'').trim() || (e.description||'').trim())
        if (hasEdits) {
          strengths = strengthsEdits.map((e, i) => ({
            icon: e.icon || strengths[i]?.icon || 'i-puzzle',
            title: (e.title || strengths[i]?.title || '').trim(),
            description: (e.description || strengths[i]?.description || '').trim(),
          }))
        }
      }

      // Build resume debug log
      const cat = detectCategoryLite(jd + ' ' + notes)
      const debugLog: any = {
        jd_keywords: Array.from(new Set(tokenize(jd))).slice(0, 20),
        category_flags: Object.entries(cat).filter(([,v])=>!!v).map(([k])=>k),
        angle_hint: (debug?.angleBridge || ''),
        experience: curated.map(item => {
          const employer = item.employer
          const generated = llmByOrg[employer] || ''
          const factsText = factsByOrg[employer] || ''
          const factsTokens = new Set<string>(tokenize(factsText))
          const genTokens = tokenize(generated)
          const oov = genTokens.filter(t => !factsTokens.has(t))
          return { employer, facts_used: factsText.slice(0, 480), exemplar: defaultDesc[employer] || '', generated, oov_terms: oov.slice(0, 10) }
        }),
        skills: {
          candidates: skillsCandidates,
          generated_raw: skillsRawGenerated || (debug as any)?.skills_raw_generated || null,
          final_used: skills,
          oov_terms: skills.map(b=> tokenize(b).filter(t=> !new Set<string>(skillsCandidates.flatMap(s=> tokenize(s))).has(t) && jdTokens.has(t)).slice(0,10))
        },
        strengths: {
          generated_raw: strengthsRawGenerated || (debug as any)?.strengths_raw_generated || null,
          validator: strengthsValidator || (debug as any)?.strengths_validator || null,
          final_used: strengths
        }
      }

      updateProgress(90, 'Writing HTML…')
      const res = await exportHtmlResume({
        title, company, role: title, variant: resumeVariant, lang: lang as any, cvLabel: 'CURRICULUM VITAE',
        identity,
        summary,
        experience: expItems.map(({employer,title,period,description})=>({ employer, title, period, description })),
        education,
        skills,
        strengths: includeStrengths ? strengths : [],
        debug: debugLog,
        overwrite: true,
      })
      updateProgress(98, 'Export complete')
      setMessages(m => [...m, { role:'assistant', content: `Exported Resume HTML to ${res.file}` }])
      setLastResumeExportFile(res.file)
      setResumeOpen(false)
      if (renderPdfResume) {
        try {
          updateProgress(99, 'Rendering PDF…')
          await renderPdf(res.file)
          setMessages(m => [...m, { role:'assistant', content: `Also saved PDF next to HTML.` }])
        } catch (e:any) {
          setMessages(m => [...m, { role:'assistant', content: `PDF render failed: ${e?.message||e}` }])
        }
      }
      // Post-export digest of adapted sections
      try {
        const expSummary = expItems.map((it, i) => {
          const gen = llmByOrg[it.employer]
          const usedGen = !!gen && (trimOneLine(gen, 235) === it.description)
          return `${it.employer}: ${usedGen ? 'adapted' : 'template'}`
        }).join('\n  - ')
        const skillsSummary = skills.map((s, i) => {
          const base = skillsCandidates[i] || ''
          return `${i+1}. ${s}${s !== base ? ' (adapted)' : ' (template)'}`
        }).slice(0, 7).join('\n  - ')
        const strengthsSummary = (includeStrengths ? strengths : []).map((st, i) => `${i+1}. ${st.title || ''}${st.description ? ' — ' + st.description : ''}`).join('\n  - ')
        const digest = `Resume export completed.\n\nSections adapted:\n- Experience:\n  - ${expSummary || 'n/a'}\n- Skills:\n  - ${skillsSummary || 'n/a'}\n- Strengths:\n  - ${strengthsSummary || (includeStrengths ? 'n/a' : 'skipped')}`
        setExportDigestText(digest)
        setExportDigestPath(res.file)
        setExportDigestOpen(true)
      } catch {}
      // Finder prompt moved into the digest modal
    } catch (e:any) {
      alert(e?.message || String(e))
    } finally {
      setBusy(false)
      setBusyResumeExport(false)
      endProgress()
    }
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
    setBusyAction('sanitize')
    try {
      const settings = JSON.parse(localStorage.getItem('settings') || '{}')
      let rewritten = await sanitizeDraftWithChatGPT({ apiKey: settings.apiKey, model: settings.model || 'gpt-5', draft, claims, reasoningEffort: (settings.reasoningSanitize || 'minimal') })
      // Local light sanitizer: avoid disallowed word "honed"
      rewritten = rewritten.replace(/\bhoned\b/gi, 'developed')
      setDraft(rewritten)
      setMessages(m => [...m, { role:'assistant', content: 'Sanitized draft applied.' }])
    } catch (e:any) {
      setMessages(m => [...m, { role:'assistant', content: `Sanitize failed: ${e.message || e}` }])
    } finally {
      setBusy(false)
      setBusyAction(null)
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
    setBusyAction('refine')
    try {
      const settings = JSON.parse(localStorage.getItem('settings') || '{}')
      const rewritten = await refineDraftWithChatGPT({ apiKey: settings.apiKey, model: settings.model || 'gpt-5', draft, claims: [], jd, instruction: refineText || '', reasoningEffort: (settings.reasoningSanitize || 'medium') })
      const before = (draft || '').trim()
      const after = (rewritten || '').trim()
      applyNewDraft(rewritten, 'refine')
      if (after === before) {
        setMessages(m => [...m, { role:'assistant', content: 'No visible changes from Refine. Try a more specific instruction.' }])
      } else {
        setMessages(m => [...m, { role:'assistant', content: 'Refined draft applied.' }])
      }
    } catch (e:any) {
      setMessages(m => [...m, { role:'assistant', content: `Refine failed: ${e.message || e}` }])
    } finally {
      setBusy(false)
      setBusyAction(null)
    }
  }

  async function lukafyNow() {
    try {
      setLukafyBusy(true)
      const settings = JSON.parse(localStorage.getItem('settings') || '{}')
      if (!settings.apiKey) { alert('Please add your OpenAI API key in Settings.'); return }
      // Persist current controls
      try { localStorage.setItem('lukafy.settings', JSON.stringify({ flourish: lukafyFlourish, merge: lukafyMerge, maxMerges: lukafyMaxMerges })) } catch {}
      // Load lukafy.yaml config
      const cfg = await parseYaml('writing/lukafy.yaml')
      const lang = (resumeLang === 'auto' ? detectLangFromJd(jd) : resumeLang) as 'en'|'da'
      const out = await generateLukafyPolish({
        apiKey: settings.apiKey,
        model: settings.model || 'gpt-5',
        jd,
        draft,
        lukafyConfig: cfg,
        controls: { micro_flourish: lukafyFlourish, merge_similar_paragraphs: lukafyMerge, max_merges: lukafyMaxMerges, style_goals: lukafyGoals },
        lang,
        reasoningEffort: 'low',
      })
      setLukafyPreview(out)
      // push into Lukafy history for cycling
      const newHist = [...lukafyHistory, out].slice(-10)
      setLukafyHistory(newHist)
      setLukafyIndex(newHist.length - 1)
    } catch (e:any) {
      alert('Lukafy failed: ' + (e?.message || e))
    } finally {
      setLukafyBusy(false)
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
    try { localStorage.removeItem('composeDraft') } catch {}
    // Filter state
    setFilterOpen(false); setFilterActive(false); setRawEvidence(null); setAllEvidence(null)
    setFilterTab('suggested')
    setSelBullets({}); setSelAchs({}); setSelProjs({}); setIncludeEducation(true)
    setSelAllBullets({}); setSelAllAchs({}); setSelAllProjs({}); setEvidenceSearch('')
    try { localStorage.removeItem('composeFilterSelections') } catch {}
    try { localStorage.removeItem('composeEvidenceMap') } catch {}
    setAllSkills(null); setSelSkills({})
    // Refine text
    setRefineText('')
    // Clear Lukafy + history
    setLukafyOpen(false); setLukafyPreview(''); setLukafyHistory([]); setLukafyIndex(-1)
    try { localStorage.removeItem('lukafy.history'); localStorage.removeItem('lukafy.index') } catch {}
    setDraftHistory([]); setHistoryIndex(-1)
    try { localStorage.removeItem('compose.draftHistory'); localStorage.removeItem('compose.historyIndex') } catch {}
  }

  // Lukafy Modal UI
  const showLukafy = lukafyOpen

  // Persist version histories
  useEffect(() => { try { localStorage.setItem('lukafy.history', JSON.stringify(lukafyHistory)) } catch {} }, [lukafyHistory])
  useEffect(() => { try { localStorage.setItem('lukafy.index', String(lukafyIndex)) } catch {} }, [lukafyIndex])
  useEffect(() => { try { localStorage.setItem('compose.draftHistory', JSON.stringify(draftHistory)) } catch {} }, [draftHistory])
  useEffect(() => { try { localStorage.setItem('compose.historyIndex', String(historyIndex)) } catch {} }, [historyIndex])

  function sanitizeComponent(s: string): string {
    const lower = (s||'').toLowerCase()
    let out = ''
    for (const ch of lower) {
      if ((ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9')) out += ch
      else if (ch === ' ' || ch === '_' || ch === '-') out += '-'
    }
    out = out.replace(/-+/g, '-').replace(/^-|-$/g, '')
    return out || 'untitled'
  }
  function todayDate(): string {
    const d = new Date(); const y=d.getFullYear(); const m=String(d.getMonth()+1).padStart(2,'0'); const dd=String(d.getDate()).padStart(2,'0'); return `${y}-${m}-${dd}`
  }
  function nowStampCompact(): string {
    const d = new Date(); const y=d.getFullYear(); const m=String(d.getMonth()+1).padStart(2,'0'); const dd=String(d.getDate()).padStart(2,'0'); const h=String(d.getHours()).padStart(2,'0'); const mi=String(d.getMinutes()).padStart(2,'0'); const s=String(d.getSeconds()).padStart(2,'0'); return `${y}${m}${dd}-${h}${mi}${s}`
  }
  async function archiveDraft(kind: 'lukafy'|'refine'|'manual', text: string) {
    try {
      const titleS = sanitizeComponent(title)
      const companyS = sanitizeComponent(company)
      const folder = `applications/${titleS}-${companyS}-${todayDate()}/output-archive`
      const fname = `${nowStampCompact()}-${kind}.md`
      await writeRepoFile(`${folder}/${fname}`, text)
    } catch {}
  }
  function applyNewDraft(newText: string, source: 'lukafy'|'refine'|'manual') {
    // Push current draft into history stack (cap to 20)
    const cap = 20
    const hist = draftHistory.slice(0, historyIndex + 1)
    if (draft) hist.push(draft)
    while (hist.length > cap) hist.shift()
    setDraftHistory(hist)
    setHistoryIndex(hist.length - 1)
    setDraft(newText)
    archiveDraft(source, newText)
  }
  function undoDraft() {
    if (historyIndex >= 0) {
      const prev = draftHistory[historyIndex]
      setHistoryIndex(historyIndex - 1)
      if (typeof prev === 'string') setDraft(prev)
    }
  }
  function redoDraft() {
    if (historyIndex + 1 < draftHistory.length) {
      const next = draftHistory[historyIndex + 1]
      setHistoryIndex(historyIndex + 1)
      if (typeof next === 'string') setDraft(next)
    }
  }

  return (
    <>
      <div className="left">
        {progress.visible && (
          <div style={{marginBottom:8, padding:'6px 8px', border:'1px solid #2a2f35', background:'#0f1214', borderRadius:6, color:'#e6edf3'}}>
            <div style={{fontWeight:600}}>{progress.label}</div>
            {progress.sub && <div style={{opacity:.85, fontSize:12}}>{progress.sub}</div>}
            <div style={{height:6, background:'#2a2f35', borderRadius:4, marginTop:6}}>
              <div style={{height:6, width:`${progress.percent}%`, background:'#238636', borderRadius:4, transition:'width .2s ease'}} />
            </div>
          </div>
        )}
        <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', gap:12}}>
          <h2 style={{margin:0}}>Compose Cover Letter</h2>
          <div style={{display:'flex', gap:8}}>
            <button onClick={undoDraft} disabled={busy || historyIndex < 0} title="Undo">⟲ Undo</button>
            <button onClick={redoDraft} disabled={busy || historyIndex + 1 >= draftHistory.length} title="Redo">⟳ Redo</button>
            <button onClick={()=> setConfirmResetOpen(true)} disabled={busy}>Reset Session</button>
          </div>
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
        <div className="toolbar-row" style={{display:'flex', gap:16, margin:'10px 0 6px', overflowX:'auto', paddingBottom:6, alignItems:'flex-start'}}>
          {/* Stage 1 */}
          <div style={{minWidth:260, paddingLeft:6}}>
            <div style={{display:'flex', alignItems:'center', gap:6, marginBottom:6}}>
              <span aria-hidden style={{fontSize:14}}>🧭</span>
              <div style={{fontWeight:700, fontSize:12.5, letterSpacing:.2, opacity:.85}}>Stage 1 — Develop</div>
            </div>
            <div style={{display:'flex', flexDirection:'column', gap:6}}>
              <button onClick={initialize} disabled={busy} style={{width:'100%'}}>Initialize</button>
              <button onClick={suggestPlan} disabled={disabled || busy} style={{width:'100%'}}>
                {busyAction==='plan' ? (<span>Generating… <Spinner /></span>) : 'Suggest Plan'}
              </button>
              <button onClick={draftNow} disabled={disabled || busy} style={{width:'100%'}}>
                {busyAction==='draft' ? (<span>Generating… <Spinner /></span>) : 'Generate Draft'}
              </button>
            </div>
          </div>
          {/* Divider */}
          <div aria-hidden style={{alignSelf:'stretch', width:1, background:'#2a2f35'}}/>
          {/* Stage 2 */}
          <div style={{minWidth:220, paddingLeft:6}}>
            <div style={{display:'flex', alignItems:'center', gap:6, marginBottom:6}}>
              <span aria-hidden style={{fontSize:14}}>💾</span>
              <div style={{fontWeight:700, fontSize:12.5, letterSpacing:.2, opacity:.85}}>Stage 2 — Save</div>
            </div>
            <div style={{display:'flex', flexDirection:'column', gap:6}}>
              <button onClick={exportInputs} disabled={disabled || busy} style={{width:'100%'}}>Export Inputs</button>
              <button onClick={exportAll} disabled={disabled || !draft || busy} style={{width:'100%'}}>Export Draft</button>
            </div>
          </div>
          <div aria-hidden style={{alignSelf:'stretch', width:1, background:'#2a2f35'}}/>
          {/* Stage 3 */}
          <div style={{minWidth:220, paddingLeft:6}}>
            <div style={{display:'flex', alignItems:'center', gap:6, marginBottom:6}}>
              <span aria-hidden style={{fontSize:14}}>✨</span>
              <div style={{fontWeight:700, fontSize:12.5, letterSpacing:.2, opacity:.85}}>Stage 3 — Polish</div>
            </div>
            <div style={{display:'flex', flexDirection:'column', gap:6}}>
              <button onClick={sanitizeNow} disabled={!draft || !claims || busy} style={{width:'100%'}}>
                {busyAction==='sanitize' ? (<span>Generating… <Spinner /></span>) : 'Sanitize Draft'}
              </button>
              <button onClick={()=> setLukafyOpen(true)} disabled={!draft || busy} style={{width:'100%'}}>Lukafy</button>
            </div>
          </div>
          <div aria-hidden style={{alignSelf:'stretch', width:1, background:'#2a2f35'}}/>
          {/* Stage 4 */}
          <div style={{minWidth:260, paddingLeft:6}}>
            <div style={{display:'flex', alignItems:'center', gap:6, marginBottom:6}}>
              <span aria-hidden style={{fontSize:14}}>📤</span>
              <div style={{fontWeight:700, fontSize:12.5, letterSpacing:.2, opacity:.85}}>Stage 4 — Export</div>
            </div>
            <div style={{display:'flex', flexDirection:'column', gap:6}}>
              <button onClick={()=> setHtmlOpen(true)} disabled={!draft || busy} style={{width:'100%'}}>Export Cover Letter</button>
              <button onClick={()=> openResumeModal()} disabled={!draft || busy} style={{width:'100%'}}>Export Resume</button>
            </div>
          </div>
        </div>

        <div className="refine" style={{marginTop:8}}>
          <label style={{display:'block', fontSize:12, opacity:.8}}>Refine request (minimal changes)</label>
          <div style={{display:'flex', gap:8}}>
            <input style={{flex:1}} value={refineText} onChange={e=>setRefineText(e.target.value)} placeholder="e.g., add a light touch of humor in the opening" />
            <button onClick={refineNow} disabled={!draft || busy || !refineText.trim()}>
              {busyAction==='refine' ? (<span>Generating… <Spinner /></span>) : 'Refine Draft'}
            </button>
          </div>
        </div>

      <div className="filter-panel" style={{marginTop:12, padding:12, border:'1px solid #2a2f35', borderRadius:8, background:'#141517', color:'#e6edf3'}}>
        <div style={{display:'flex', justifyContent:'space-between', alignItems:'center'}}>
          <strong>Evidence Filter (optional)</strong>
          <button onClick={()=>setFilterOpen(!filterOpen)}>{filterOpen ? 'Hide' : 'Show'}</button>
        </div>
        {filterOpen && (
          <div style={{marginTop:8}}>
            <div style={{display:'flex', gap:8, alignItems:'center', marginBottom:8}}>
              <button onClick={()=>setFilterTab('suggested')} disabled={filterTab==='suggested'}
                style={{
                  border:'1px solid #3a3f45',
                  background: filterTab==='suggested' ? '#2d333b' : '#22272e',
                  color:'#e6edf3', borderRadius:6, padding:'6px 10px'
                }}>Suggested</button>
              <button onClick={()=>setFilterTab('all')} disabled={filterTab==='all'}
                style={{
                  border:'1px solid #3a3f45',
                  background: filterTab==='all' ? '#2d333b' : '#22272e',
                  color:'#e6edf3', borderRadius:6, padding:'6px 10px'
                }}>All</button>
              <input value={evidenceSearch} onChange={e=>setEvidenceSearch(e.target.value)} placeholder="Search evidence…"
                style={{flex:1, background:'#0f1214', color:'#e6edf3', border:'1px solid #2a2f35', borderRadius:6, padding:'6px 8px'}} />
              <label style={{whiteSpace:'nowrap'}}>
                <input type="checkbox" checked={showSelectedOnly} onChange={e=>setShowSelectedOnly(e.target.checked)} /> Show selected only
              </label>
            </div>
            <div style={{fontSize:12, opacity:.8, marginBottom:6}}>{selectionSummary()}</div>
            {filterTab==='suggested' && (
              !rawEvidence ? (
                <button onClick={loadEvidenceForFilter} disabled={disabled || busy}>Load Suggested</button>
              ) : (
                <div>
                  <div style={{margin:'8px 0'}}>
                    <button onClick={quickToggleOnlyAdminNNIT} style={{marginRight:8, border:'1px solid #3a3f45', background:'#22272e', color:'#e6edf3', borderRadius:6, padding:'4px 8px'}}>Only ADmire/NNIT</button>
                    <button onClick={()=>{ const pSel:any = {}; for (const p of (rawEvidence.projects||[])) pSel[p.id]=false; setSelProjs((old)=>({ ...old, ...pSel })) }} style={{marginRight:8, border:'1px solid #3a3f45', background:'#22272e', color:'#e6edf3', borderRadius:6, padding:'4px 8px'}}>Hide Projects</button>
                    <label style={{marginLeft:8}}>
                      <input type="checkbox" checked={includeEducation} onChange={e=>setIncludeEducation(e.target.checked)} /> Include Education
                    </label>
                  </div>
                  <div className="grid" style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:12}}>
                    <div>
                      <div style={{fontWeight:600}}>Experience Bullets</div>
                      {Object.entries(groupBulletsByOrg((rawEvidence.experience_bullets||[])
                        .filter((b:any)=> {
                          const textMatch = (b.text||'').toLowerCase().includes(evidenceSearch.toLowerCase()) || (b.org||'').toLowerCase().includes(evidenceSearch.toLowerCase())
                          const sel = !!selBullets[b.id] || !!selAllBullets[b.id]
                          return textMatch && (!showSelectedOnly || sel)
                        })
                      )).map(([org, items]: any) => (
                        <div key={org} style={{margin:'6px 0 10px 0', border:'1px solid #2a2f35', borderRadius:6, background:'#0f1214'}}>
                          <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', padding:'6px 8px', background:'#1a1f24', color:'#e6edf3', borderBottom:'1px solid #2a2f35'}}>
                            <span style={{fontWeight:600, color:'#e6edf3'}}>{org} <span style={{fontWeight:400, opacity:.7}}>({items.filter((b:any)=> (!!selBullets[b.id] || !!selAllBullets[b.id])).length}/{items.length})</span></span>
                            <div>
                              <button onClick={()=>{ const m={...selBullets}; for (const b of items) m[b.id]=true; setSelBullets(m) }} style={{marginRight:6, border:'1px solid #3a3f45', background:'#22272e', color:'#e6edf3', borderRadius:4}}>All</button>
                              <button onClick={()=>{ const m={...selBullets}; for (const b of items) m[b.id]=false; setSelBullets(m) }} style={{border:'1px solid #3a3f45', background:'#22272e', color:'#e6edf3', borderRadius:4}}>None</button>
                              <button onClick={()=> toggleGroupCollapse(setCollapsedGroupsSuggested, collapsedGroupsSuggested, org)} style={{marginLeft:6, border:'1px solid #3a3f45', background:'#22272e', color:'#e6edf3', borderRadius:4}}>{collapsedGroupsSuggested[org]?'Expand':'Collapse'}</button>
                            </div>
                          </div>
                          {!collapsedGroupsSuggested[org] && (
                            <div style={{padding:'6px 8px', color:'#e6edf3'}}>
                              {items.map((b:any)=> {
                                const sel = !!selBullets[b.id] || !!selAllBullets[b.id]
                                return (
                                  <label key={b.id} style={{display:'block'}}>
                                    <input type="checkbox" checked={sel} onChange={e=>setBulletSelected(b.id, e.target.checked, 'suggested')} /> {b.text.slice(0,100)}{b.text.length>100?'…':''}
                                  </label>
                                )
                              })}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                    <div>
                      <div style={{fontWeight:600}}>Projects</div>
                      {(rawEvidence.projects||[])
                        .filter((p:any)=> {
                          const textMatch = (p.title||'').toLowerCase().includes(evidenceSearch.toLowerCase()) || (p.text||'').toLowerCase().includes(evidenceSearch.toLowerCase())
                          const sel = !!selProjs[p.id] || !!selAllProjs[p.id]
                          return textMatch && (!showSelectedOnly || sel)
                        })
                        .map((p:any)=> {
                          const sel = !!selProjs[p.id] || !!selAllProjs[p.id]
                          return (
                            <label key={p.id} style={{display:'block'}}>
                              <input type="checkbox" checked={sel} onChange={e=>setProjectSelected(p.id, e.target.checked, 'suggested')} /> {p.title || p.id} — {p.text.slice(0,100)}{p.text.length>100?'…':''}
                            </label>
                          )
                        })}
                      <div style={{fontWeight:600, marginTop:8}}>Achievements</div>
                      {(rawEvidence.achievements||[])
                        .filter((a:any)=> {
                          const textMatch = (a.title||'').toLowerCase().includes(evidenceSearch.toLowerCase()) || (a.text||'').toLowerCase().includes(evidenceSearch.toLowerCase())
                          const sel = !!selAchs[a.id] || !!selAllAchs[a.id]
                          return textMatch && (!showSelectedOnly || sel)
                        })
                        .map((a:any)=> {
                          const sel = !!selAchs[a.id] || !!selAllAchs[a.id]
                          return (
                            <label key={a.id} style={{display:'block'}}>
                              <input type="checkbox" checked={sel} onChange={e=>setAchievementSelected(a.id, e.target.checked, 'suggested')} /> {a.title || a.id}
                            </label>
                          )
                        })}
                    </div>
                  </div>
                </div>
              )
            )}
            {filterTab==='all' && (
              !allEvidence ? (
                <button onClick={loadAllEvidence} disabled={disabled || busy} style={{border:'1px solid #3a3f45', background:'#22272e', color:'#e6edf3', borderRadius:6, padding:'6px 10px'}}>Load All</button>
              ) : (
                <div>
                  <div className="grid" style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:12}}>
                    <div>
                      <div style={{fontWeight:600}}>Experience Bullets (All)</div>
                      {Object.entries(groupBulletsByOrg((allEvidence.experience_bullets||[])
                        .filter((b:any)=> {
                          const textMatch = (b.text||'').toLowerCase().includes(evidenceSearch.toLowerCase()) || (b.org||'').toLowerCase().includes(evidenceSearch.toLowerCase())
                          const sel = !!selAllBullets[b.id] || !!selBullets[b.id]
                          return textMatch && (!showSelectedOnly || sel)
                        })
                      )).map(([org, items]: any) => (
                        <div key={org} style={{margin:'6px 0 10px 0', border:'1px solid #2a2f35', borderRadius:6, background:'#0f1214'}}>
                          <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', padding:'6px 8px', background:'#1a1f24', color:'#e6edf3', borderBottom:'1px solid #2a2f35'}}>
                            <span style={{fontWeight:600, color:'#e6edf3'}}>{org} <span style={{fontWeight:400, opacity:.7}}>({items.filter((b:any)=> (!!selAllBullets[b.id] || !!selBullets[b.id])).length}/{items.length})</span></span>
                            <div>
                              <button onClick={()=>{ const m={...selAllBullets}; for (const b of items) m[b.id]=true; setSelAllBullets(m) }} style={{marginRight:6, border:'1px solid #3a3f45', background:'#22272e', color:'#e6edf3', borderRadius:4}}>All</button>
                              <button onClick={()=>{ const m={...selAllBullets}; for (const b of items) m[b.id]=false; setSelAllBullets(m) }} style={{border:'1px solid #3a3f45', background:'#22272e', color:'#e6edf3', borderRadius:4}}>None</button>
                              <button onClick={()=> toggleGroupCollapse(setCollapsedGroupsAll, collapsedGroupsAll, org)} style={{marginLeft:6, border:'1px solid #3a3f45', background:'#22272e', color:'#e6edf3', borderRadius:4}}>{collapsedGroupsAll[org]?'Expand':'Collapse'}</button>
                            </div>
                          </div>
                          {!collapsedGroupsAll[org] && (
                            <div style={{padding:'6px 8px', color:'#e6edf3'}}>
                              {items.map((b:any)=> {
                                const sel = !!selAllBullets[b.id] || !!selBullets[b.id]
                                return (
                                  <label key={b.id} style={{display:'block'}}>
                                    <input type="checkbox" checked={sel} onChange={e=>setBulletSelected(b.id, e.target.checked, 'all')} /> {b.text.slice(0,100)}{b.text.length>100?'…':''}
                                  </label>
                                )
                              })}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                    <div>
                      <div style={{fontWeight:600}}>Projects (All)</div>
                      {(allEvidence.projects||[])
                        .filter((p:any)=> {
                          const textMatch = (p.title||'').toLowerCase().includes(evidenceSearch.toLowerCase()) || (p.text||'').toLowerCase().includes(evidenceSearch.toLowerCase())
                          const sel = !!selAllProjs[p.id] || !!selProjs[p.id]
                          return textMatch && (!showSelectedOnly || sel)
                        })
                        .map((p:any)=> {
                          const sel = !!selAllProjs[p.id] || !!selProjs[p.id]
                          return (
                            <label key={p.id} style={{display:'block'}}>
                              <input type="checkbox" checked={sel} onChange={e=>setProjectSelected(p.id, e.target.checked, 'all')} /> {p.title || p.id} — {p.text.slice(0,100)}{p.text.length>100?'…':''}
                            </label>
                          )
                        })}
                      <div style={{fontWeight:600, marginTop:8}}>Achievements (All)</div>
                      {(allEvidence.achievements||[])
                        .filter((a:any)=> {
                          const textMatch = (a.title||'').toLowerCase().includes(evidenceSearch.toLowerCase()) || (a.text||'').toLowerCase().includes(evidenceSearch.toLowerCase())
                          const sel = !!selAllAchs[a.id] || !!selAchs[a.id]
                          return textMatch && (!showSelectedOnly || sel)
                        })
                        .map((a:any)=> {
                          const sel = !!selAllAchs[a.id] || !!selAchs[a.id]
                          return (
                            <label key={a.id} style={{display:'block'}}>
                              <input type="checkbox" checked={sel} onChange={e=>setAchievementSelected(a.id, e.target.checked, 'all')} /> {a.title || a.id}
                            </label>
                          )
                        })}
                      <div style={{fontWeight:600, marginTop:8}}>Skills (training/familiarity)</div>
                      {(allSkills||[])
                        .filter((s:any)=> {
                          const textMatch = (s.name||'').toLowerCase().includes(evidenceSearch.toLowerCase()) || (s.id||'').toLowerCase().includes(evidenceSearch.toLowerCase())
                          const sel = !!selSkills[s.id]
                          return textMatch && (!showSelectedOnly || sel)
                        })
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
              <button onClick={applyFilter} style={{marginRight:8, border:'1px solid #3a3f45', background:'#2d333b', color:'#e6edf3', borderRadius:6, padding:'6px 10px'}}>Apply Filter</button>
              <button onClick={clearFilter} style={{border:'1px solid #3a3f45', background:'#22272e', color:'#e6edf3', borderRadius:6, padding:'6px 10px'}}>Clear Filter</button>
              {filterActive && <span style={{marginLeft:8, color:'#4ade80'}}>Active</span>}
            </div>
          </div>
        )}
      </div>

        <div className="chat">
          {messages.map((m, i) => {
            const isUser = m.role === 'user'
            // User = blue; Bot = green
            const style: any = isUser
              ? { alignSelf:'flex-end', background:'#1f6feb', color:'#ffffff', padding:'8px 10px', borderRadius:8, margin:'4px 0', maxWidth:'95%' }
              : { alignSelf:'flex-start', background:'#238636', color:'#ffffff', padding:'8px 10px', borderRadius:8, margin:'4px 0', maxWidth:'95%' }
            return (
              <div key={i} style={style}>{m.content}</div>
            )
          })}
        </div>
      </div>
      <div className="right">
        <h3>Draft</h3>
        {!draft && <div>No draft yet. Click Generate Draft.</div>}
        {draft && (
          <>
            <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:6}}>
              <div style={{fontWeight:600}}>Draft text</div>
              <div style={{fontSize:12, opacity:.8}}>You can edit this text before exporting.</div>
            </div>
            <textarea value={draft} onChange={e=>setDraft(e.target.value)} style={{width:'100%', minHeight:220, background:'#0f1214', color:'#e6edf3', border:'1px solid #2a2f35', borderRadius:6, padding:8}} />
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
      {htmlOpen && (
        <div style={{position:'fixed', inset:0, background:'rgba(0,0,0,0.5)', display:'flex', alignItems:'center', justifyContent:'center', zIndex:1000}}>
          <div style={{background:'#141517', color:'#e6edf3', border:'1px solid #2a2f35', borderRadius:8, padding:16, width:620, maxWidth:'95%'}}>
            <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:8}}>
              <strong>Export HTML (Cover Letter)</strong>
              <button onClick={()=> setHtmlOpen(false)} style={{background:'#22272e', color:'#e6edf3', border:'1px solid #3a3f45', borderRadius:6, padding:'6px 10px'}}>Close</button>
            </div>
            <div className="row" style={{display:'flex', gap:8}}>
              <div className="field" style={{flex:1}}>
                <label>Template</label>
                <select value={htmlVariant} onChange={e=> setHtmlVariant(e.target.value as any)}
                  style={{background:'#0f1214', color:'#e6edf3', border:'1px solid #2a2f35', borderRadius:6, padding:'6px 8px', width:'100%'}}>
                  <option value="modern">Modern</option>
                  <option value="traditional">Traditional</option>
                </select>
              </div>
              <div className="field" style={{flex:1}}>
                <label>Language</label>
                <select value={htmlLang} onChange={e=> setHtmlLang(e.target.value as any)}
                  style={{background:'#0f1214', color:'#e6edf3', border:'1px solid #2a2f35', borderRadius:6, padding:'6px 8px', width:'100%'}}>
                  <option value="auto">Auto ({detectLangFromJd(jd).toUpperCase()})</option>
                  <option value="en">EN</option>
                  <option value="da">DA</option>
                </select>
              </div>
            </div>
            <div className="row" style={{display:'flex', gap:8}}>
              <div className="field" style={{flex:1}}>
                <label>Name</label>
                <input value={nameInput} onChange={e=> setNameInput(e.target.value)} placeholder="Your name"
                  style={{background:'#0f1214', color:'#e6edf3', border:'1px solid #2a2f35', borderRadius:6, padding:'6px 8px', width:'100%'}} />
              </div>
              <div className="field" style={{flex:1}}>
                <label>Tagline (optional)</label>
                <input value={taglineInput} onChange={e=> setTaglineInput(e.target.value)} placeholder="e.g., Bridging Tech, Creativity & Execution"
                  style={{background:'#0f1214', color:'#e6edf3', border:'1px solid #2a2f35', borderRadius:6, padding:'6px 8px', width:'100%'}} />
              </div>
            </div>
            <div className="row" style={{display:'flex', gap:8}}>
              <div className="field" style={{flex:1}}>
                <label>Location</label>
                <input value={locationInput} onChange={e=> setLocationInput(e.target.value)} placeholder="e.g., 2100 København Ø"
                  style={{background:'#0f1214', color:'#e6edf3', border:'1px solid #2a2f35', borderRadius:6, padding:'6px 8px', width:'100%'}} />
              </div>
            </div>
            <div className="row" style={{display:'flex', gap:8}}>
              <div className="field" style={{flex:1}}>
                <label>Phone (text)</label>
                <input value={phoneText} onChange={e=> setPhoneText(e.target.value)} placeholder="+45 28688343"
                  style={{background:'#0f1214', color:'#e6edf3', border:'1px solid #2a2f35', borderRadius:6, padding:'6px 8px', width:'100%'}} />
              </div>
              <div className="field" style={{flex:1}}>
                <label>Phone (href)</label>
                <input value={phoneHref} onChange={e=> setPhoneHref(e.target.value)} placeholder="tel:+4528688343"
                  style={{background:'#0f1214', color:'#e6edf3', border:'1px solid #2a2f35', borderRadius:6, padding:'6px 8px', width:'100%'}} />
              </div>
            </div>
            <div className="row" style={{display:'flex', gap:8}}>
              <div className="field" style={{flex:1}}>
                <label>Email (text)</label>
                <input value={emailText} onChange={e=> setEmailText(e.target.value)} placeholder="luka@claudewitz.dk"
                  style={{background:'#0f1214', color:'#e6edf3', border:'1px solid #2a2f35', borderRadius:6, padding:'6px 8px', width:'100%'}} />
              </div>
              <div className="field" style={{flex:1}}>
                <label>Email (href)</label>
                <input value={emailHref} onChange={e=> setEmailHref(e.target.value)} placeholder="mailto:luka@claudewitz.dk"
                  style={{background:'#0f1214', color:'#e6edf3', border:'1px solid #2a2f35', borderRadius:6, padding:'6px 8px', width:'100%'}} />
              </div>
            </div>
            <div className="row" style={{display:'flex', gap:8}}>
              <div className="field" style={{flex:1}}>
                <label>Portfolio (text)</label>
                <input value={portfolioText} onChange={e=> setPortfolioText(e.target.value)} placeholder="lukalike.com"
                  style={{background:'#0f1214', color:'#e6edf3', border:'1px solid #2a2f35', borderRadius:6, padding:'6px 8px', width:'100%'}} />
              </div>
              <div className="field" style={{flex:1}}>
                <label>Portfolio (href)</label>
                <input value={portfolioHref} onChange={e=> setPortfolioHref(e.target.value)} placeholder="https://lukalike.com"
                  style={{background:'#0f1214', color:'#e6edf3', border:'1px solid #2a2f35', borderRadius:6, padding:'6px 8px', width:'100%'}} />
              </div>
            </div>
            <div className="row" style={{display:'flex', alignItems:'center', gap:8}}>
              <label><input type="checkbox" checked={overwriteHtml} onChange={e=> setOverwriteHtml(e.target.checked)} /> Overwrite if file exists</label>
            </div>
            <div className="row" style={{display:'flex', alignItems:'center', gap:12, marginTop:8}}>
              <label><input type="checkbox" checked={renderPdfHtml} onChange={e=> setRenderPdfHtml(e.target.checked)} /> Render as PDF (also save HTML)</label>
            </div>
            <div style={{display:'flex', justifyContent:'flex-end', gap:8, marginTop:8}}>
              <button onClick={doExportHtml} disabled={!nameInput || busy} style={{background: busy ? '#2a2f35' : '#238636', color:'#fff', border:'none', borderRadius:6, padding:'6px 12px'}}>Export</button>
            </div>
          </div>
        </div>
      )}
      {resumeOpen && (
        <div style={{position:'fixed', inset:0, background:'rgba(0,0,0,0.5)', display:'flex', alignItems:'center', justifyContent:'center', zIndex:1000}}>
          <div style={{background:'#141517', color:'#e6edf3', border:'1px solid #2a2f35', borderRadius:8, padding:16, width:720, maxWidth:'95%'}}>
            <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:8}}>
              <strong>Export Resume (HTML)</strong>
              <button onClick={()=> setResumeOpen(false)} style={{background:'#22272e', color:'#e6edf3', border:'1px solid #3a3f45', borderRadius:6, padding:'6px 10px'}}>Close</button>
            </div>
            <div className="row" style={{display:'flex', gap:8}}>
              <div className="field" style={{flex:1}}>
                <label>Template</label>
                <select value={resumeVariant} onChange={e=> setResumeVariant(e.target.value as any)} style={{background:'#0f1214', color:'#e6edf3', border:'1px solid #2a2f35', borderRadius:6, padding:'6px 8px', width:'100%'}}>
                  <option value="traditional">Traditional</option>
                  <option value="modern">Modern</option>
                </select>
              </div>
              <div className="field" style={{flex:1}}>
                <label>Language</label>
                <select value={resumeLang} onChange={e=> setResumeLang(e.target.value as any)} style={{background:'#0f1214', color:'#e6edf3', border:'1px solid #2a2f35', borderRadius:6, padding:'6px 8px', width:'100%'}}>
                  <option value="auto">Auto ({detectLangFromJd(jd).toUpperCase()})</option>
                  <option value="en">EN</option>
                  <option value="da">DA</option>
                </select>
              </div>
            </div>
            <div className="field">
              <label>Summary paragraph 1 (keep concise)</label>
              <textarea value={resumeSummary1} onChange={e=> setResumeSummary1(e.target.value)} style={{width:'100%', minHeight:80, background:'#0f1214', color:'#e6edf3', border:'1px solid #2a2f35', borderRadius:6, padding:8}} />
            </div>
            <div className="field">
              <label>Summary paragraph 2 (keep concise)</label>
              <textarea value={resumeSummary2} onChange={e=> setResumeSummary2(e.target.value)} style={{width:'100%', minHeight:80, background:'#0f1214', color:'#e6edf3', border:'1px solid #2a2f35', borderRadius:6, padding:8}} />
            </div>
            <div className="row" style={{display:'flex', alignItems:'center', gap:12}}>
              <label><input type="checkbox" checked={includeStrengths} onChange={e=> setIncludeStrengths(e.target.checked)} /> Include strengths</label>
            </div>
            {includeStrengths && (
              <div style={{border:'1px solid #2a2f35', borderRadius:6, padding:8, marginTop:8}}>
                <div style={{fontWeight:600, marginBottom:6}}>Strengths (optional edits)</div>
                <div className="row" style={{display:'flex', alignItems:'center', gap:12, marginBottom:8}}>
                  <label><input type="checkbox" checked={strengthsHints} onChange={e=> setStrengthsHints(e.target.checked)} /> Interpret edits as hints (regenerate around edits)</label>
                </div>
                {(strengthsEdits||[]).map((s, i)=> (
                  <div key={i} style={{display:'grid', gridTemplateColumns:'140px 1fr', gap:8, alignItems:'center', marginBottom:8}}>
                    <div>
                      <label style={{display:'block', fontSize:12, opacity:.8}}>Icon</label>
                      <select value={s.icon} onChange={e=>{
                        const v = e.target.value; const arr = [...(strengthsEdits||[])]; arr[i] = { ...arr[i], icon:v }; setStrengthsEdits(arr)
                      }} style={{background:'#0f1214', color:'#e6edf3', border:'1px solid #2a2f35', borderRadius:6, padding:'6px 8px', width:'100%'}}>
                        <option value="">auto (from LLM)</option>
                        <option value="i-puzzle">i-puzzle</option>
                        <option value="i-ai">i-ai</option>
                        <option value="i-heart">i-heart</option>
                      </select>
                    </div>
                    <div>
                      <label style={{display:'block', fontSize:12, opacity:.8}}>Title</label>
                      <input value={s.title} placeholder={resumeLang==='da'?
                        (i===0?'Datadrevet problemløsning': i===1?'Anvendt AI‑kompetence':'Menneskecentreret teknologi') :
                        (i===0?'Technology-driven problem-solving': i===1?'Applied AI literacy':'Humanizing technology')
                      } onChange={e=>{ const arr=[...(strengthsEdits||[])]; arr[i] = { ...arr[i], title: e.target.value }; setStrengthsEdits(arr) }} style={{width:'100%', background:'#0f1214', color:'#e6edf3', border:'1px solid #2a2f35', borderRadius:6, padding:'6px 8px'}} />
                    </div>
                    <div style={{gridColumn:'1 / span 2'}}>
                      <label style={{display:'block', fontSize:12, opacity:.8}}>Description</label>
                      <input value={s.description} placeholder={resumeLang==='da'?
                        (i===0?'Oversætter brugerbehov til effektive, dataunderstøttede løsninger og sikrer fælles retning.' : i===1?'Praktisk erfaring med LLMs og automatisering til at accelerere research, levering og eksperimenter.' : 'Fokus på klarhed og tilgængelighed, så teknologi gavner både brugeroplevelse og forretning.') :
                        (i===0?'Adept at translating user needs into effective, data‑informed solutions and aligning cross‑functional stakeholders.' : i===1?'Hands‑on experience applying LLMs and automation to accelerate research, delivery, and experimentation.' : 'A focus on clarity and accessibility so systems and content serve both user experience and business outcomes.')
                      } onChange={e=>{ const arr=[...(strengthsEdits||[])]; arr[i] = { ...arr[i], description: e.target.value }; setStrengthsEdits(arr) }} style={{width:'100%', background:'#0f1214', color:'#e6edf3', border:'1px solid #2a2f35', borderRadius:6, padding:'6px 8px'}} />
                    </div>
                  </div>
                ))}
                <div style={{fontSize:12, opacity:.75}}>Leave fields empty to use the LLM‑generated strengths. Any field you fill will override that part for the corresponding entry.</div>
              </div>
            )}
            <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', gap:8, marginTop:8}}>
              <div>
                <button onClick={generateResumeSummaryNow} disabled={busyResumeSummary || busyResumeExport} style={{background: (busyResumeSummary||busyResumeExport) ? '#2a2f35' : '#30363d', color:'#e6edf3', border:'1px solid #3a3f45', borderRadius:6, padding:'6px 12px'}}>
                  {busyResumeSummary ? (<span>Generating… <Spinner /></span>) : 'Generate Summary'}
                </button>
              </div>
              <div>
                <button onClick={doExportResume} disabled={!nameInput || busyResumeSummary || busyResumeExport} style={{background: (busyResumeSummary||busyResumeExport) ? '#2a2f35' : '#238636', color:'#fff', border:'none', borderRadius:6, padding:'6px 12px'}}>
                  {busyResumeExport ? (<span>Exporting… <Spinner /></span>) : 'Export Resume'}
                </button>
              </div>
            </div>
            <div className="row" style={{display:'flex', alignItems:'center', gap:12, marginTop:8}}>
              <label><input type="checkbox" checked={renderPdfResume} onChange={e=> setRenderPdfResume(e.target.checked)} /> Render as PDF (also save HTML)</label>
            </div>
            <div style={{marginTop:8}}>
              <button onClick={()=> setResumeQaOpen(!resumeQaOpen)} style={{background:'#22272e', color:'#e6edf3', border:'1px solid #3a3f45', borderRadius:6, padding:'4px 8px'}}>
                {resumeQaOpen ? 'Hide Resume QA' : 'Show Resume QA'}
              </button>
            </div>
            {resumeQaOpen && (
              <div style={{marginTop:8, border:'1px solid #2a2f35', borderRadius:6, padding:8, background:'#0f1214'}}>
                <div style={{fontWeight:600}}>SKILLS (generated)</div>
                <pre style={{whiteSpace:'pre-wrap'}}>{JSON.stringify((debug as any)?.skills_raw_generated || [], null, 2)}</pre>
                <div style={{fontWeight:600}}>STRENGTHS (generated)</div>
                <pre style={{whiteSpace:'pre-wrap'}}>{JSON.stringify((debug as any)?.strengths_raw_generated || [], null, 2)}</pre>
                <div style={{fontWeight:600}}>STRENGTHS (validator)</div>
                <pre style={{whiteSpace:'pre-wrap'}}>{JSON.stringify((debug as any)?.strengths_validator || [], null, 2)}</pre>
              </div>
            )}
          </div>
        </div>
      )}
      {lukafyOpen && (
        <div style={{position:'fixed', inset:0, background:'rgba(0,0,0,0.5)', display:'flex', alignItems:'center', justifyContent:'center', zIndex:1000}}>
          <div style={{background:'#141517', color:'#e6edf3', border:'1px solid #2a2f35', borderRadius:8, padding:16, width:900, maxWidth:'95%', maxHeight:'85vh', overflow:'auto'}}>
            <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:8}}>
              <strong>Lukafy — Style Polish</strong>
              <button onClick={()=> setLukafyOpen(false)} style={{background:'#22272e', color:'#e6edf3', border:'1px solid #3a3f45', borderRadius:6, padding:'6px 10px'}}>Close</button>
            </div>
            <div style={{display:'grid', gridTemplateColumns:'1fr 320px', gap:12}}>
              <div>
                <div style={{fontWeight:600, marginBottom:6}}>Preview</div>
                <div style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:8}}>
                  <div style={{border:'1px solid #2a2f35', borderRadius:6, padding:8}}>
                    <div style={{fontSize:12, opacity:.8, marginBottom:6}}>Original</div>
                    <pre style={{whiteSpace:'pre-wrap', margin:0}}>{draft}</pre>
                  </div>
                  <div style={{border:'1px solid #2a2f35', borderRadius:6, padding:8}}>
                    <div style={{fontSize:12, opacity:.8, marginBottom:6}}>Polished</div>
                    <pre style={{whiteSpace:'pre-wrap', margin:0}}>{lukafyPreview || '(Run Lukafy to preview...)'}</pre>
                  </div>
                </div>
              </div>
              <div>
                <div className="field">
                  <label>Style goals (optional)</label>
                  <input value={lukafyGoals} onChange={e=> setLukafyGoals(e.target.value)} placeholder="e.g., slightly more personal tone; keep cadence varied" style={{background:'#0f1214', color:'#e6edf3', border:'1px solid #2a2f35', borderRadius:6, padding:'6px 8px', width:'100%'}} />
                </div>
                <div className="field" style={{marginTop:6}}>
                  <label><input type="checkbox" checked={lukafyFlourish} onChange={e=> setLukafyFlourish(e.target.checked)} /> Allow one micro‑flourish</label>
                </div>
                <div className="field" style={{marginTop:6}}>
                  <label><input type="checkbox" checked={lukafyMerge} onChange={e=> setLukafyMerge(e.target.checked)} /> Merge similar paragraphs</label>
                  {lukafyMerge && (
                    <div style={{display:'flex', alignItems:'center', gap:8, marginTop:6}}>
                      <span style={{fontSize:12, opacity:.8}}>Max merges</span>
                      <select value={lukafyMaxMerges} onChange={e=> setLukafyMaxMerges(Number(e.target.value))} style={{background:'#0f1214', color:'#e6edf3', border:'1px solid #2a2f35', borderRadius:6, padding:'4px 6px'}}>
                        <option value={1}>1</option>
                        <option value={2}>2</option>
                      </select>
                    </div>
                  )}
                </div>
                <div className="actions" style={{display:'flex', gap:8, marginTop:10}}>
                  <button onClick={lukafyNow} disabled={lukafyBusy || !draft}>{lukafyBusy ? (<span>Polishing… <Spinner /></span>) : 'Polish'}</button>
                  <button onClick={()=> { if (lukafyPreview) { applyNewDraft(lukafyPreview, 'lukafy'); setMessages(m => [...m, { role:'assistant', content:'Lukafy applied.' }]); setLukafyOpen(false); } }} disabled={!lukafyPreview}>Accept</button>
                  <button onClick={()=> setLukafyPreview('')} disabled={lukafyBusy || !lukafyPreview}>Revert preview</button>
                  <div style={{marginLeft:'auto', display:'flex', gap:6}}>
                    <button onClick={()=> { if (lukafyIndex > 0) { const i = lukafyIndex - 1; setLukafyIndex(i); setLukafyPreview(lukafyHistory[i] || '') } }} disabled={lukafyBusy || lukafyIndex <= 0}>Prev</button>
                    <button onClick={()=> { if (lukafyIndex + 1 < lukafyHistory.length) { const i = lukafyIndex + 1; setLukafyIndex(i); setLukafyPreview(lukafyHistory[i] || '') } }} disabled={lukafyBusy || lukafyIndex + 1 >= lukafyHistory.length}>Next</button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {exportDigestOpen && (
        <div style={{position:'fixed', inset:0, background:'rgba(0,0,0,0.5)', display:'flex', alignItems:'center', justifyContent:'center', zIndex:1000}}>
          <div style={{background:'#141517', color:'#e6edf3', border:'1px solid #2a2f35', borderRadius:8, padding:16, width:640, maxWidth:'95%'}}>
            <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:8}}>
              <strong>Resume Export Summary</strong>
              <button onClick={()=> setExportDigestOpen(false)} style={{background:'#22272e', color:'#e6edf3', border:'1px solid #3a3f45', borderRadius:6, padding:'6px 10px'}}>Close</button>
            </div>
            <div style={{whiteSpace:'pre-wrap', fontFamily:'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize:13, lineHeight:1.5, border:'1px solid #2a2f35', borderRadius:6, padding:8, background:'#0f1214'}}>
              {exportDigestText}
            </div>
            <div style={{display:'flex', gap:8, justifyContent:'flex-end', marginTop:10}}>
              <button onClick={async()=>{ try { await navigator.clipboard.writeText(exportDigestText); setDigestCopied(true); setTimeout(()=> setDigestCopied(false), 1200) } catch {} }} style={{background:'#22272e', color:'#e6edf3', border:'1px solid #3a3f45', borderRadius:6, padding:'6px 10px'}}>
                {digestCopied ? 'Copied!' : 'Copy' }
              </button>
              {exportDigestPath && (
                <button onClick={()=> { if (exportDigestPath) revealInFinder(exportDigestPath) }} style={{background:'#30363d', color:'#e6edf3', border:'1px solid #3a3f45', borderRadius:6, padding:'6px 10px'}}>
                  Open in Finder
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )

}
  function jdRequestsPortfolio(text: string) {
    const t = (text || '').toLowerCase()
    return t.includes('portfolio') || t.includes('work samples') || t.includes('showreel') || t.includes('writing samples') || t.includes('links to work')
  }
