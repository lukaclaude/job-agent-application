import { listFiles, parseYaml } from '@/services/tauri'

export type Evidence = {
  experience_bullets: { id: string; file: string; text: string; org?: string; title?: string; period?: { start_year?: number; end_year?: number } }[]
  achievements: { id: string; title: string; text: string }[]
  projects: { id: string; title: string; text: string; portfolio_link?: string }[]
  education_items?: { institution?: string; degree?: string; text: string }[]
}

function pickKeywords(text: string) {
  return Array.from(new Set((text || '').toLowerCase().match(/[a-zæøå0-9A-ZÆØÅ]{3,}/g) ?? []))
    .filter(w => w.length > 3)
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
  const hints = ['copywriter','copywriting','copy','brand','story','storytelling','campaign','tone of voice','creative']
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

export async function retrieveEvidence(jd: string, notes?: string, limits?: { bullets?: number; achievements?: number; projects?: number }): Promise<{ evidence: Evidence; log: any[]; hasCurrentRole: boolean }> {
  const log: any[] = []
  const kws = Array.from(new Set([ ...pickKeywords(jd), ...pickKeywords(notes || '') ]))
  log.push({ step: 'keywords', count: kws.length, sample: kws.slice(0, 20) })
  const isCopy = detectCopyIntent(jd, notes)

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
          if (isCopy) {
            const fname = (file.split('/').pop() || '').toLowerCase()
            const fns = Array.isArray(data?.functions) ? (data.functions as string[]) : []
            const creativeFlag = creativeFiles.has(fname) || fns.includes('creative') || (org||'').toLowerCase().includes('ddb') || (org||'').toLowerCase().includes('pong')
            if (creativeFlag) sc += 3
            sc += copySignalScore(b.text)
          }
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
  const projs: { id: string; title: string; text: string; portfolio_link?: string; _score: number }[] = []
  const copyPrefer = new Set<string>(['chili-med-ild','karen-volf','smag','damn-good-coffee'])
  for (const file of projFiles) {
    const data = await parseYaml(`projects/${file.split('/').pop()}`)
    const id = data?.id as string
    const title = data?.title as string
    const text = [data?.description, data?.insight, data?.solution].filter(Boolean).join(' — ')
    const portfolio_link = data?.portfolio_link as string | undefined
    if (id && (title || text)) {
      let sc = score(`${title} ${text}`, kws)
      if (isCopy && copyPrefer.has(id)) sc += 3
      if (isCopy) sc += copySignalScore(text)
      projs.push({ id, title, text, portfolio_link, _score: sc })
    }
  }
  projs.sort((a,b)=> b._score - a._score)
  const maxProjs = limits?.projects ?? 1
  const selProjs = projs.slice(0, maxProjs).filter(p => p._score > 0)
  log.push({ step: 'projects', scanned: projFiles.length, selected: selProjs.map(p=>({id:p.id, score:p._score})) })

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
