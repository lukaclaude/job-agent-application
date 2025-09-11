import type { Evidence } from '@/services/retrieval'

const TOOL_TERMS = new Set([
  'seo','adwords','google ads','google analytics','analytics','linkbuilding','leadgenerering','facebook','instagram','youtube','tracking','tagging'
])

function tokens(s: string) {
  return new Set((s || '').toLowerCase().match(/[a-zæøå0-9A-ZÆØÅ]+/g) || [])
}

export function validateClaims(rawClaims: any[], evidence: Evidence, hasCurrentRole: boolean) {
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
  for (const c of rawClaims || []) {
    let ok = true
    const claimTokens = tokens(c.claim_text || '')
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
    perClaimDebug.push({ claim: c.claim_text, presentAllowed, refs: c.refs || [] })
  }

  return { validated, violations, perClaimDebug }
}
