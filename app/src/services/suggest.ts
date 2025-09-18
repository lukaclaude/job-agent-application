type Claim = { claim_text: string; training?: boolean; tense?: string; refs?: any[] }

function txtContains(txt: string, arr: string[]) { const t = txt.toLowerCase(); return arr.some(k=>t.includes(k.toLowerCase())) }

function detectContext(jd: string, notes?: string) {
  const txt = `${jd}\n${notes||''}`.toLowerCase()
  return {
    isCopy: txtContains(txt, ['copywriter','copywriting','copy','branding','brand voice','story','storytelling','campaign','tagline','tone of voice','creative']),
    isPM: txtContains(txt, ['project manager','delivery','rollout','stakeholder','change manager','program manager']),
    isUX: txtContains(txt, ['ux','content design','ux writer','ui','product','experience']),
    isStrategy: txtContains(txt, ['strategy','strategic','analysis','research','insight','commercial']),
    isOps: txtContains(txt, ['operations','enablement','crm','service','support']),
    isAdminCS: txtContains(txt, ['administrativ','admin','kundeservice','customer service','client success','customer success','support','service']),
  }
}

function invitesInnovation(jd: string, notes?: string) {
  const txt = `${jd}\n${notes||''}`.toLowerCase()
  if (txtContains(txt, ['innovation','innovative','experimentation','prototype','prototyping','automation'])) return true
  if (/\bai\b/i.test(txt)) return true
  if (/\bllm\b/i.test(txt)) return true
  return false
}

function claimsHaveAI(claims: Claim[]) {
  const all = claims.map(c=>c.claim_text?.toLowerCase()||'').join(' ')
  return /(llm|ai|automation|automate|prototyp)/.test(all)
}

function jdMentionsABLike(jd: string) {
  const t = jd.toLowerCase()
  return /(a\/b|ab test|a-b test|multivariate)/.test(t)
}

export type SuggestionIntensity = 'off'|'preview'|'auto'

// Validate a generated suggestion line against JD/claims and language
export function validateSuggestion(line: string, jd: string, claims: Claim[], lang: 'en'|'da'): { ok: boolean; reason?: string } {
  const text = (line || '').trim()
  if (!text) return { ok: false, reason: 'empty' }
  if (/^none$/i.test(text)) return { ok: false, reason: 'none' }
  // Length window
  const len = text.length
  if (len < 70 || len > 220) return { ok: false, reason: 'length' }
  // Language hint
  if (lang === 'da') {
    const hasDa = /[æøåÆØÅ]/.test(text) || /(\bog\b|\btil\b|\bpå\b|\bjeg\b)/i.test(text)
    if (!hasDa) return { ok: false, reason: 'language' }
  }
  // Prohibit known bad patterns
  if (/pressure.?test\s+voice/i.test(text)) return { ok: false, reason: 'pattern' }
  if (/(A\/B|A-B|multivariate)/i.test(text)) return { ok: false, reason: 'pattern' }
  // Overlap with JD or claims
  const tok = (s:string)=> (s||'').toLowerCase().match(/[a-zæøå0-9A-ZÆØÅ]{3,}/g) || []
  const jdT = new Set(tok(jd))
  const claimsBlob = (claims||[]).map(c=> c?.claim_text||'').join(' ')
  const clT = new Set(tok(claimsBlob))
  const sT = tok(text)
  let overlap = 0
  for (const t of sT) { if (jdT.has(t) || clT.has(t)) overlap++ }
  if (overlap < 3) return { ok: false, reason: 'overlap' }
  return { ok: true }
}
