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

export type SuggestionIntensity = 'off'|'subtle'|'bold'|'auto'

export function buildSuggestion(jd: string, notes: string|undefined, claims: Claim[], intensity: SuggestionIntensity): string | null {
  if (intensity === 'off') return null
  if (!claimsHaveAI(claims)) return null
  const ctx = detectContext(jd, notes)
  const allowInnovation = invitesInnovation(jd, notes)

  // Admin/CS: only suggest when JD invites innovation explicitly
  if (ctx.isAdminCS && !allowInnovation) return null

  // Tactics library (one-liners; keep outcome-focused; no tool names)
  const copyTactics = [
    'I would pressure‑test voice by simulating specialist versus executive readers — to catch blind spots before creative review.',
    'I would use a “critique mode” pass on draft headlines to surface missing proof or weak claims before stakeholder rounds.',
    'I would restructure long technical drafts into tiered narratives (1‑pager, 3‑pager, and web copy) for faster approval.',
    'I would run a consistency scan across product lines to reduce terminology drift while keeping tone on brand.',
  ]
  const pmTactics = [
    'I would generate clarity maps from meeting notes — owners, next steps, and deadlines — to shorten handoffs without changing process.',
    'I would tailor risk narratives by stakeholder group so change impacts land clearly and decisions stay on track.',
  ]
  const uxTactics = [
    'I would simulate key personas for quick comprehension checks and turn findings into micro‑variants for testing.',
    'I would turn raw feature notes into narrative prototypes so feedback arrives earlier and is easier to act on.',
  ]
  const strategyTactics = [
    'I would draft one‑page argument maps from scattered inputs to pressure‑test positioning before we scale execution.',
    'I would use narrative scenarios to explore alternate framings and de‑risk message pivots up front.',
  ]
  const opsTactics = [
    'I would convert SOPs into micro‑training snippets and add simple tone gates to raise quality at the source.',
    'I would surface recurring content patterns and add light checks so teams spend more time on outcomes, less on rework.',
  ]

  const pool: string[] = []
  if (ctx.isCopy) pool.push(...copyTactics)
  if (ctx.isPM) pool.push(...pmTactics)
  if (ctx.isUX) pool.push(...uxTactics)
  if (ctx.isStrategy) pool.push(...strategyTactics)
  if (ctx.isOps || ctx.isAdminCS) pool.push(...opsTactics)
  if (pool.length === 0) return null

  // Avoid suggesting A/B testing if JD already mentions it
  let candidates = pool
  if (jdMentionsABLike(jd)) {
    candidates = pool.filter(s => !/A\/B|A-B|multivariate/i.test(s))
    if (candidates.length === 0) candidates = pool
  }

  // Intensity: subtle picks first option; bold picks second if available; auto chooses first
  if (intensity === 'bold' && candidates.length > 1) return candidates[1]
  return candidates[0]
}
