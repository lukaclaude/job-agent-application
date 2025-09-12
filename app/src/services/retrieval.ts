import { listFiles, parseYaml } from '@/services/tauri'

export type Evidence = {
  experience_bullets: { id: string; file: string; text: string; org?: string; title?: string; period?: { start_year?: number; end_year?: number } }[]
  achievements: { id: string; title: string; text: string }[]
  projects: { id: string; title: string; text: string; portfolio_link?: string }[]
  education_items?: { institution?: string; degree?: string; text: string }[]
}

const STOPWORDS = new Set<string>([
  'with','into','other','where','make','they','them','your','their','those','these','which','about','would','like','some','most','using','build'
])

function pickKeywords(text: string) {
  return Array.from(new Set((text || '').toLowerCase().match(/[a-zæøå0-9A-ZÆØÅ]{3,}/g) ?? []))
    .filter(w => w.length > 3 && !STOPWORDS.has(w))
}

function score(text: string, kws: string[]) {
  const t = (text || '').toLowerCase()
  let s = 0
  for (const k of kws) {
    if (t.includes(k)) s += 1
  }
  return s
}

function detectCopyIntent(jd: string, notes?: string) {
  const txt = `${jd}\n${notes || ''}`.toLowerCase()
  // Refine to avoid false positives from generic “brands”
  const hints = [
    'copywriter', 'copywriting', 'copy',
    'branding', 'brand voice',
    'story', 'storytelling', 'campaign', 'tagline', 'tone of voice',
    'creative',
  ]
  return hints.some(h => txt.includes(h))
}

function copySignalScore(text: string) {
  const t = (text || '').toLowerCase()
  let s = 0
  if (t.includes('tagline')) s += 2
  if (t.includes('campaign')) s += 1
  if (t.includes('brand')) s += 1
  if (t.includes('story') || t.includes('narrative')) s += 1
  if (t.includes('tone of voice')) s += 1
  return s
}

function detectCategory(jd: string, notes?: string) {
  const txt = `${jd}\n${notes || ''}`.toLowerCase()
  const has = (arr: string[]) => arr.some(k => txt.includes(k))
  const hasWord = (re: RegExp) => re.test(txt)
  const pm = ['project manager','delivery','rollout','stakeholder','change manager','program manager','technical program manager']
  const admincs = ['administrativ','admin','kundeservice','customer service','client success','customer success','support','service']
  const ux = ['ux','content design','ux writer','ui','product','experience']
  const strategy = ['strategy','strategic','analysis','research','insight','commercial']
  const invitesInnovation = (
    has(['innovation','innovative','experimentation','prototype','prototyping','automation']) ||
    hasWord(/\bai\b/i) || hasWord(/\bllm\b/i)
  )
  return { isPM: has(pm), isAdminCS: has(admincs), isUX: has(ux), isStrategy: has(strategy), invitesInnovation }
}

function adminSignalScore(text: string) {
  const t = (text || '').toLowerCase()
  let s = 0
  if (t.includes('customer')) s += 1
  if (t.includes('service')) s += 1
  if (t.includes('stakeholder')) s += 1
  if (t.includes('delivery')) s += 1
  if (t.includes('support')) s += 1
  return s
}

export async function retrieveEvidence(jd: string, notes?: string, limits?: { bullets?: number; achievements?: number; projects?: number }): Promise<{ evidence: Evidence; log: any[]; hasCurrentRole: boolean }> {
  const log: any[] = []
  const kws = Array.from(new Set([ ...pickKeywords(jd), ...pickKeywords(notes || '') ]))
  log.push({ step: 'keywords', count: kws.length, sample: kws.slice(0, 20) })
  const isCopy = detectCopyIntent(jd, notes)
  const cat = detectCategory(jd, notes)
  log.push({ step: 'category', ...cat })

  // Experience bullets
  const expFiles = (await listFiles('experience')).filter(p => p.endsWith('.yaml'))
  const bullets: { id: string; file: string; text: string; org?: string; title?: string; period?: any; _score: number }[] = []
  const creativeFiles = new Set<string>(['nord-ddb_creative.yaml','pong_creative-concept-developer.yaml'])
  let hasCurrentRole = false
  for (const file of expFiles) {
    const base = `experience/${file.split('/').pop()}`
    const data = await parseYaml(base)
    const arr = (data?.bullets ?? []) as any[]
    const org = data?.org as string | undefined
    const title = data?.title as string | undefined
    const period = data?.period as any | undefined
    if (period && (period.end === 'present' || period.end_year === 'present')) {
      hasCurrentRole = true
    }
    if (Array.isArray(arr)) {
      for (const b of arr) {
        if (b && typeof b.text === 'string' && typeof b.id === 'string') {
          let sc = score(b.text, kws)
          const fname = (file.split('/').pop() || '').toLowerCase()
          if (isCopy) {
            const fns = Array.isArray(data?.functions) ? (data.functions as string[]) : []
            const creativeFlag = creativeFiles.has(fname) || fns.includes('creative') || (org||'').toLowerCase().includes('ddb') || (org||'').toLowerCase().includes('pong')
            if (creativeFlag) sc += 3
            sc += copySignalScore(b.text)
          }
          // Admin/CS and PM boosts
          if (cat.isAdminCS) sc += adminSignalScore(b.text)
          if (cat.isPM && (b.text.toLowerCase().includes('stakeholder') || b.text.toLowerCase().includes('delivery'))) sc += 1
          const isNNIT = fname.includes('novo-nordisk-it_change-manager') || (org||'').toLowerCase().includes('novo nordisk it')
          if ((cat.isAdminCS || cat.isPM) && isNNIT) sc += 3
          if (cat.isAdminCS && (org||'').toLowerCase().includes('admire')) sc += 2
          const creativeFlagAny = fname.includes('nord-ddb') || fname.includes('pong_') || (org||'').toLowerCase().includes('ddb') || (org||'').toLowerCase().includes('pong')
          // For Admin/CS without innovation signals, suppress creative agency bullets entirely
          if (cat.isAdminCS && creativeFlagAny && !cat.invitesInnovation) sc = 0
          bullets.push({ id: b.id, file: base, text: b.text, org, title, period, _score: sc })
        }
      }
    }
  }
  bullets.sort((a,b)=> b._score - a._score)
  const maxBullets = limits?.bullets ?? 3
  let selBullets = bullets.slice(0, maxBullets).filter(b => b._score > 0)
  if (isCopy) {
    const hasAgency = selBullets.some(b => (b.org||'').toLowerCase().includes('ddb') || (b.org||'').toLowerCase().includes('pong') || b.file.includes('nord-ddb') || b.file.includes('pong_'))
    if (!hasAgency) {
      const agencyCandidate = bullets.find(b => (b.org||'').toLowerCase().includes('ddb') || (b.org||'').toLowerCase().includes('pong') || b.file.includes('nord-ddb') || b.file.includes('pong_'))
      if (agencyCandidate) {
        if (selBullets.length >= maxBullets) {
          // Replace lowest
          selBullets = [agencyCandidate, ...selBullets.slice(0, maxBullets-1)]
          selBullets.sort((a,b)=> b._score - a._score)
        } else {
          selBullets.push(agencyCandidate)
        }
      }
    }
  }
  // Ensure Admin/CS includes NNIT or ADmire when available
  if (cat.isAdminCS) {
    const hasAdminCore = selBullets.some(b => (b.org||'').toLowerCase().includes('novo nordisk it') || (b.org||'').toLowerCase().includes('admire') || b.file.includes('novo-nordisk-it_change-manager') || b.file.includes('admire_'))
    if (!hasAdminCore) {
      const adminCandidate = bullets.find(b => (b.org||'').toLowerCase().includes('novo nordisk it') || (b.org||'').toLowerCase().includes('admire') || b.file.includes('novo-nordisk-it_change-manager') || b.file.includes('admire_'))
      if (adminCandidate) {
        if (selBullets.length >= maxBullets) {
          selBullets = [adminCandidate, ...selBullets.slice(0, maxBullets-1)]
          selBullets.sort((a,b)=> b._score - a._score)
        } else selBullets.push(adminCandidate)
      }
    }
  }
  // Ensure PM includes NNIT when available
  if (cat.isPM) {
    const hasNNITCore = selBullets.some(b => (b.org||'').toLowerCase().includes('novo nordisk it') || b.file.includes('novo-nordisk-it_change-manager'))
    if (!hasNNITCore) {
      const nnitCandidate = bullets.find(b => (b.org||'').toLowerCase().includes('novo nordisk it') || b.file.includes('novo-nordisk-it_change-manager'))
      if (nnitCandidate) {
        if (selBullets.length >= maxBullets) {
          selBullets = [nnitCandidate, ...selBullets.slice(0, maxBullets-1)]
          selBullets.sort((a,b)=> b._score - a._score)
        } else selBullets.push(nnitCandidate)
      }
    }
  }
  log.push({ step: 'experience_bullets', scanned: expFiles.length, selected: selBullets.map(b=>({id:b.id, file:b.file, org:b.org, score:b._score})) })

  // Achievements
  const achFiles = (await listFiles('achievements')).filter(p => p.endsWith('.yaml'))
  const achs: { id: string; title: string; text: string; _score: number }[] = []
  for (const file of achFiles) {
    const data = await parseYaml(`achievements/${file.split('/').pop()}`)
    const id = data?.id as string
    const title = data?.title as string
    const text = [data?.impact, data?.context].filter(Boolean).join(' — ')
    if (id && (title || text)) {
      achs.push({ id, title, text, _score: score(`${title} ${text}`, kws) })
    }
  }
  achs.sort((a,b)=> b._score - a._score)
  const maxAchs = limits?.achievements ?? 1
  const selAchs = achs.slice(0, maxAchs).filter(a => a._score > 0)
  log.push({ step: 'achievements', scanned: achFiles.length, selected: selAchs.map(a=>({id:a.id, score:a._score})) })

  // Projects
  const projFiles = (await listFiles('projects')).filter(p => p.endsWith('.yaml'))
  const projs: { id: string; title: string; text: string; portfolio_link?: string; _score: number; _matched?: string[] }[] = []
  const copyPrefer = new Set<string>(['chili-med-ild','karen-volf','smag','damn-good-coffee'])
  for (const file of projFiles) {
    const data = await parseYaml(`projects/${file.split('/').pop()}`)
    const id = data?.id as string
    const title = data?.title as string
    const text = [data?.description, data?.insight, data?.solution].filter(Boolean).join(' — ')
    const portfolio_link = data?.portfolio_link as string | undefined
    if (id && (title || text)) {
      const blob = `${title || ''} ${text || ''}`
      let sc = score(blob, kws)
      if (isCopy && copyPrefer.has(id)) sc += 3
      if (isCopy) sc += copySignalScore(text)
      // Admin/CS project gating: deprioritize creative/tech projects unless invited
      const creativeTech = ['aisha','ai-analyst','netflix-pause','trx-motion','chili-med-ild','tuborg-copenhell','karen-volf','smag','damn-good-coffee','pfas']
      if (cat.isAdminCS && !cat.invitesInnovation && creativeTech.includes(id)) sc = 0
      // capture matched keywords (top 10) for diagnostics
      const t = blob.toLowerCase()
      const matched = kws.filter(k => t.includes(k)).slice(0, 10)
      projs.push({ id, title, text, portfolio_link, _score: sc, _matched: matched })
    }
  }
  projs.sort((a,b)=> b._score - a._score)
  const maxProjs = limits?.projects ?? 1
  const selProjs = projs.slice(0, maxProjs).filter(p => p._score > 0)
  log.push({ step: 'projects', scanned: projFiles.length, selected: selProjs.map(p=>({id:p.id, score:p._score})), topCandidates: projs.slice(0,3).map(p=>({id:p.id, score:p._score, matched:p._matched})) })

  const evidence: Evidence = {
    experience_bullets: selBullets.map(({_score, ...rest}) => rest),
    achievements: selAchs,
    projects: selProjs.map(({_score, ...rest}) => rest),
  }

  // Education (training) — treated separately and must be qualified in wording
  try {
    const identity = await parseYaml('identity/identity.yaml')
    const edu = Array.isArray(identity?.education) ? identity.education as any[] : []
    const eduItems: { institution?: string; degree?: string; text: string; _score: number }[] = []
    for (const e of edu) {
      const text = [e?.description_en, e?.description_da].filter(Boolean).join(' ')
      if (text) {
        eduItems.push({ institution: e?.institution, degree: e?.degree, text, _score: score(text, kws) })
      }
    }
    eduItems.sort((a,b)=> b._score - a._score)
    const selEdu = eduItems.slice(0, 2).filter(x => x._score > 0)
    if (selEdu.length) {
      evidence.education_items = selEdu.map(({_score, ...rest}) => rest)
      log.push({ step: 'education', total: eduItems.length, selected: selEdu.map(x=>({institution:x.institution, degree:x.degree, score:x._score})) })
    }
  } catch (e) {
    log.push({ step: 'education', error: String(e) })
  }
  return { evidence, log, hasCurrentRole }
}
