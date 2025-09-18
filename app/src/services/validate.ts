import type { Evidence } from '@/services/retrieval'

const TOOL_TERMS = new Set([
  'seo','adwords','google ads','google analytics','analytics','linkbuilding','leadgenerering','facebook','instagram','youtube','tracking','tagging'
])

function tokens(s: string) {
  return new Set((s || '').toLowerCase().match(/[a-zæøå0-9A-ZÆØÅ]+/g) || [])
}

export function validateClaims(
  rawClaims: any[],
  evidence: Evidence,
  hasCurrentRole: boolean,
  options?: { model?: string; jd?: string }
) {
  const evTextTokens = new Set<string>()
  const workTerms = new Set<string>()
  const eduTerms = new Set<string>()
  const bulletById: Record<string, { period?: any }> = {}

  for (const b of evidence.experience_bullets) {
    for (const t of tokens(b.text)) evTextTokens.add(t)
    if (b.id) bulletById[b.id] = { period: b.period }
  }
  for (const p of evidence.projects) {
    for (const t of tokens(`${p.title} ${p.text}`)) evTextTokens.add(t)
  }
  for (const a of evidence.achievements) {
    for (const t of tokens(`${a.title} ${a.text}`)) evTextTokens.add(t)
  }
  // Education tokens
  for (const e of evidence.education_items || []) {
    for (const t of tokens(e.text)) eduTerms.add(t)
  }

  // Build work terms subset for tool checks
  for (const b of evidence.experience_bullets) {
    for (const t of tokens(b.text)) if (TOOL_TERMS.has(t)) workTerms.add(t)
  }

  const validated: any[] = []
  const violations: any[] = []

  const perClaimDebug: any[] = []

  // Build normalized evidence lexicon for grounding checks
  const stop = new Set<string>([
    'the','a','an','and','or','to','of','for','with','by','from','into','across','in','on','at','as','their','our','my','your','you'
  ])
  function norm(t: string) { return t.toLowerCase().replace(/(ing|ings|ed|es|s)$/i, '') }
  const evLex = new Set<string>()
  for (const t of Array.from(evTextTokens)) evLex.add(norm(t))
  // Also include JD tokens to avoid penalizing language/phrasing differences (e.g., Danish wording)
  if (options?.jd) {
    for (const t of Array.from(tokens(options.jd))) evLex.add(norm(t as any))
  }
  // Resume-neutral safe words that shouldn't trigger OOV penalties
  const safe = new Set<string>([
    'clarity','clear','consistent','consistency','handoff','handoffs','alignment','align','aligned','structure','structured','user','users','focus','focused','delivery','outcome','outcomes','team','teams','system','systems','workflow','workflows','dependency','dependencies','ownership','scale','scaling','operation','operations','channel','channels','market','markets','visibility','progress','integrate','integrated','integration','cohesive','platform','program','programs','across','stakeholder','stakeholders','communication','communicate','communicating','inclusive','diverse'
  ])
  // Prohibited "assertive outcome" terms unless present in evidence
  const prohibited = new Set<string>([
    'validate','validation','validated','roi','conversion','conversions','adoption','retention','engagement','mrr','arr','revenue','profit','profits','throughput'
  ])
  const isG5 = !!(options?.model && options.model.toLowerCase().startsWith('gpt-5'))
  const isDanish = !!(options?.jd && /[æøåÆØÅ]/.test(options.jd))
  const ratioThreshold = isG5 ? (isDanish ? 0.55 : 0.35) : (isDanish ? 0.55 : 0.45)
  for (const c of rawClaims || []) {
    let ok = true
    const claimTokens = tokens(c.claim_text || '')
    const toksArr = Array.from(claimTokens)
    const normToks = toksArr.map(norm)
    const totalTokens = normToks.filter(t => t.length >= 3 && !stop.has(t)).length || 1
    const extra = normToks.filter(t => t.length >= 3 && !stop.has(t) && !evLex.has(t) && !safe.has(t))
    const oovRatio = extra.length / totalTokens
    // Prohibited outcome terms not supported by evidence
    const unsupported = normToks.filter(t => prohibited.has(t) && !evLex.has(t))
    // Determine if present tense is allowed based on referenced roles only
    let presentAllowed = false
    if (Array.isArray(c.refs)) {
      for (const r of c.refs) {
        if (r.type === 'experience_bullet' && r.id && bulletById[r.id]) {
          const per = bulletById[r.id].period
          if (per && (per.end === 'present' || per.end_year === 'present')) presentAllowed = true
        }
      }
    }
    // If not training, block tool terms that are not in work evidence
    if (!c.training) {
      for (const tt of TOOL_TERMS) {
        if (claimTokens.has(tt) && !workTerms.has(tt)) {
          ok = false
          violations.push({ type: 'tool_term_not_in_work_evidence', term: tt, claim: c.claim_text })
        }
      }
      // Grounding: reject if too many out-of-evidence tokens or unsupported outcome terms
      if (oovRatio > ratioThreshold) {
        ok = false
        violations.push({ type: 'oov_ratio_high', ratio: Number(oovRatio.toFixed(3)), claim: c.claim_text, extra: extra.slice(0, 12) })
      }
      if (unsupported.length > 0) {
        ok = false
        violations.push({ type: 'unsupported_outcome_terms', terms: unsupported.slice(0, 8), claim: c.claim_text })
      }
    } else {
      // training claims allowed, ensure they cite education
      const hasEduRef = Array.isArray(c.refs) && c.refs.some((r:any) => r.type === 'education')
      if (!hasEduRef) {
        ok = false
        violations.push({ type: 'training_without_education_ref', claim: c.claim_text })
      }
    }
    // Tense check
    if (c.tense === 'present' && !presentAllowed) {
      // Flip to past to preserve value, record violation
      c.tense = 'past'
      violations.push({ type: 'present_without_referenced_current_role', claim: c.claim_text })
    }
    // Must have at least one ref
    if (!Array.isArray(c.refs) || c.refs.length === 0) {
      ok = false
      violations.push({ type: 'no_refs', claim: c.claim_text })
    }

    if (ok) validated.push(c)
    perClaimDebug.push({
      claim: c.claim_text,
      presentAllowed,
      refs: c.refs || [],
      tokens_total: totalTokens,
      extra_tokens: extra.slice(0, 20),
      oov_ratio: Number(oovRatio.toFixed(3)),
      unsupported_terms: unsupported.slice(0, 8),
      accepted: ok
    })
  }

  return { validated, violations, perClaimDebug }
}
