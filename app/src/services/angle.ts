type Claim = { claim_text: string; training?: boolean; tense?: string; refs?: any[] }

function hasTerm(claims: Claim[], terms: string[]) {
  const set = new Set<string>()
  for (const c of claims) {
    const t = (c.claim_text || '').toLowerCase()
    for (const w of t.match(/[a-zæøå0-9A-ZÆØÅ]+/g) || []) set.add(w)
  }
  return terms.some(t => set.has(t.toLowerCase()))
}

function detectContext(jd: string, notes?: string) {
  const txt = `${jd}\n${notes || ''}`.toLowerCase()
  const copy = ['copywriter','copywriting','copy','branding','brand voice','story','storytelling','campaign','tagline','tone of voice','creative']
  const pm = ['project manager','delivery','rollout','stakeholder','change manager','program manager']
  const ux = ['ux','content design','ux writer','ui','product','experience']
  const strat = ['strategy','strategic','analysis','research','insight','commercial']
  const ops = ['operations','enablement','crm','service','support']
  const has = (arr:string[]) => arr.some(k => txt.includes(k))
  return { isCopy: has(copy), isPM: has(pm), isUX: has(ux), isStrategy: has(strat), isOps: has(ops) }
}

export function buildAngleBridge(jd: string, notes: string|undefined, claims: Claim[]): string | null {
  // Require an AI/automation/prototyping signal in validated claims
  const aiSig = hasTerm(claims, ['ai','llm','automation','automate','generative'])
  const protoSig = hasTerm(claims, ['prototype','prototyping','prototype','rapid'])
  const ideationSig = hasTerm(claims, ['ideation','idea'])
  const brandSig = hasTerm(claims, ['brand','branding','brandconsistency','consistency','consistent'])
  const workflowSig = hasTerm(claims, ['workflow','streamline','streamlined'])
  if (!aiSig && !protoSig && !workflowSig && !ideationSig) return null

  const ctx = detectContext(jd, notes)
  // Build allowed benefits strictly from signals
  const parts: string[] = []
  if (ideationSig) parts.push('explore more options faster')
  if (brandSig) parts.push('keep variants on‑brand')
  if (workflowSig) parts.push('tighten feedback loops')
  if (protoSig) parts.push('test concepts quickly')
  // Fallback if parts empty but aiSig exists
  if (parts.length === 0 && (aiSig || protoSig)) parts.push('move faster without sacrificing quality')

  const benefit = parts.slice(0,2).join(', ').replace(/, ([^,]*)$/, ' and $1')

  if (ctx.isCopy) {
    return `Alongside craft, I use LLM‑assisted ideation and lightweight prototyping to ${benefit} — useful when shaping tone and copy across channels.`
  }
  if (ctx.isPM) {
    return `I apply LLM/automation in small, practical ways to shorten handoffs, clarify ownership, and make progress visible — without disrupting core delivery.`
  }
  if (ctx.isUX) {
    return `I use lightweight prototyping with LLMs to test concepts quickly and tighten feedback loops, keeping decisions user‑focused and on brief.`
  }
  if (ctx.isStrategy) {
    return `I leverage LLMs to synthesize inputs faster and pressure‑test messaging, so strategy is clearer and execution more focused.`
  }
  if (ctx.isOps) {
    return `I bring small LLM/automation improvements that reduce repetitive work and raise consistency, so teams can stay on quality and outcomes.`
  }
  // Generic
  return `I use LLMs and lightweight prototyping where relevant to ${benefit}, adding momentum and clarity without adding overhead.`
}
