type ToolCall = {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}

type ChatMessage = { role: 'system' | 'user' | 'assistant' | 'tool'; content?: string; tool_call_id?: string; tool_calls?: ToolCall[] }

type ToolDef = {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: any
  }
}

import { listFiles, searchLibrary, readFile, parseYaml, writeRepoFile, openaiResponses, openaiChat } from './tauri'

export type ComposeResult = {
  cover_letter_md: string
  evidence_map: {
    experience_bullets: { id: string; file: string }[]
    achievements: string[]
    projects: string[]
    phrasing_refs: string[]
  }
  warnings: string[]
}

// -------------------- GPT-5 (Responses API) helpers --------------------
function isGpt5(model?: string): boolean {
  return !!model && model.toLowerCase().startsWith('gpt-5')
}

// Flatten Chat Completions style tools to Responses API tools
function toResponsesTools(tools: ToolDef[]): any[] {
  return (tools || []).map(t => {
    if (t.type === 'function' && (t as any).function) {
      const fn = (t as any).function
      return { type: 'function', name: fn.name, description: fn.description, parameters: fn.parameters }
    }
    return t as any
  })
}

// Build Responses API input from simple role/content strings and appended tool results
function toResponsesInput(systemText: string, userText: string, appendedToolResults: { call_id: string; output: string }[]): any[] {
  const input: any[] = [
    { role: 'system', content: [{ type: 'input_text', text: systemText }] },
    { role: 'user', content: [{ type: 'input_text', text: userText }] },
  ]
  for (const tr of appendedToolResults) {
    input.push({ type: 'function_call_output', call_id: tr.call_id, output: tr.output })
  }
  return input
}

// Extract plain text from Responses API response
function extractOutputText(resp: any): string {
  if (!resp) return ''
  if (typeof resp.output_text === 'string' && resp.output_text.trim()) return resp.output_text
  const parts: string[] = []
  const out = Array.isArray(resp.output) ? resp.output : []
  for (const item of out) {
    if (item && Array.isArray(item.content)) {
      for (const c of item.content) {
        if (c && typeof c.text === 'string') parts.push(c.text)
      }
    }
  }
  return parts.join('')
}

// Find function tool calls in a Responses API response
function findResponsesToolCalls(resp: any): { name: string; call_id: string; arguments: string }[] {
  const calls: { name: string; call_id: string; arguments: string }[] = []
  const out = Array.isArray(resp?.output) ? resp.output : []
  for (const item of out) {
    if (!item || typeof item !== 'object') continue
    const t = String(item.type || '')
    const looksLikeTool = t.includes('tool_call') || t === 'function_call'
    const name = item.name
    const call_id = item.call_id
    const args = typeof item.arguments === 'string' ? item.arguments : (typeof item.input === 'string' ? item.input : null)
    if (looksLikeTool && name && call_id && typeof args === 'string') {
      calls.push({ name, call_id, arguments: args })
    }
  }
  return calls
}

async function responsesCreate(apiKey: string, payload: any, opts?: { retries?: number; retryDelayMs?: number; tag?: string }): Promise<any> {
  // Delegate transport to Tauri backend for stability
  const tag = opts?.tag
  try {
    const text = await openaiResponses({ apiKey, payload, tag })
    try { return JSON.parse(text) } catch { return JSON.parse(text || 'null') }
  } catch (e: any) {
    try { await writeDebugCapture('responses.http_error', { exception: String(e?.message || e), tag: opts?.tag || null, payload }) } catch {}
    // Optional small retry loop at caller level
    if (opts?.retries && opts.retries > 0) {
      await new Promise(r => setTimeout(r, Math.max(0, opts.retryDelayMs ?? 400)))
      const text = await openaiResponses({ apiKey, payload, tag })
      try { return JSON.parse(text) } catch { return JSON.parse(text || 'null') }
    }
    throw e
  }
}

function nowStamp() {
  const d = new Date()
  const pad = (n:number)=> String(n).padStart(2,'0')
  const yyyy = d.getFullYear()
  const mm = pad(d.getMonth()+1)
  const dd = pad(d.getDate())
  const hh = pad(d.getHours())
  const mi = pad(d.getMinutes())
  const ss = pad(d.getSeconds())
  return `${yyyy}${mm}${dd}-${hh}${mi}${ss}`
}

async function writeDebugCapture(kind: string, data: any) {
  try {
    const stamp = nowStamp()
    const path = `applications/_debug/${kind}-${stamp}.json`
    const text = typeof data === 'string' ? data : JSON.stringify(data, null, 2)
    await writeRepoFile(path, text)
  } catch (e) { /* swallow */ }
}

export async function generateLukafyPolish(params: {
  apiKey: string
  model?: string
  jd: string
  draft: string
  lukafyConfig: any
  controls?: { micro_flourish?: boolean; merge_similar_paragraphs?: boolean; max_merges?: number; style_goals?: string }
  lang: 'en'|'da'
  reasoningEffort?: 'minimal'|'low'|'medium'
}): Promise<string> {
  const { apiKey, jd, draft, lukafyConfig, lang } = params
  let model = params.model || 'gpt-5'
  const sys = `You are a style‑polish assistant.
Maintain content and citations; do not introduce new facts, employers, tools, or metrics beyond the existing draft.
Match the JD language strictly (${lang === 'da' ? 'Danish' : 'English'}). Keep portfolio/signature/citation policy intact.
Use the persona style cues and controls below to adjust voice, cadence, connectors, and rhythm.
Never mention persona or configuration; interpret style cues implicitly. Return only the rewritten draft.`
  const config = JSON.stringify(lukafyConfig || {}, null, 2)
  const goals = (params.controls?.style_goals || '').trim()
  const controls = {
    micro_flourish: !!params.controls?.micro_flourish,
    merge_similar_paragraphs: !!params.controls?.merge_similar_paragraphs,
    max_merges: Math.max(0, Math.min(5, params.controls?.max_merges ?? 1)),
    intensity: String((lukafyConfig?.controls?.intensity || 'balanced')).toLowerCase()
  }
  // clarity‑aware persona rewrite request
  const user = `JD (for language/terminology alignment only; do not add JD‑only facts):\n"""\n${jd}\n"""\n\nPersona style config (lukafy.yaml — do not quote; interpret as style):\n${config}\n\nControls:\n${JSON.stringify(controls)}\n${goals ? `\nStyle goals (optional):\n${goals}\n` : ''}\n\nDraft:\n"""\n${draft}\n"""\n\nTasks:\n- Preserve all meaningful content; no new facts/orgs/tools/metrics.\n- Rewrite to reflect persona style (cadence, connectors, verb themes, imagery tolerance).\n- Improve clarity and naturalness: prefer active voice; break up multi‑clause sentences; limit nested clauses; avoid unnecessary nominalizations; do not oversimplify. Keep domain terms from the JD where relevant.\n- Language: ${lang === 'da' ? 'Danish' : 'English'} only; no mixing.\n- If merge_similar_paragraphs is true, merge up to max_merges adjacent paragraphs with strong topical overlap to improve cohesion; keep all details; do not fabricate bridges.\n- If micro_flourish is true, you may add at most one short human touch line where it naturally improves flow.\n- Keep opener → proofs → close shape and footer policy.\n- Return ONLY the rewritten draft.`
  if (isGpt5(model)) {
    const input = [ { role:'system', content:[{type:'input_text', text: sys}] }, { role:'user', content:[{type:'input_text', text: user}] } ]
    const payload = { model, input, max_output_tokens: 2400, text: { format: { type:'text' }, verbosity: 'low' as const }, reasoning: { effort: (params.reasoningEffort || 'low') as any }, tool_choice: 'none' as const, parallel_tool_calls: false as const }
    await writeDebugCapture('lukafy.request', { lang, controls, cfg_keys: Object.keys(lukafyConfig||{}), jd_chars: jd.length })
    const json = await responsesCreate(apiKey, payload, { tag: 'lukafy.generate' })
    const out = extractOutputText(json)
    await writeDebugCapture('lukafy.response', { preview: (out||'').slice(0, 800) })
    if (!out) throw new Error('No content returned from Lukafy polish')
    return out
  }
  // Chat fallback
  const payload = { model, messages: [ { role:'system', content: sys }, { role:'user', content: user } ], temperature: 0.3 }
  let text = await openaiChat({ apiKey, payload, tag: 'lukafy.chat' })
  let json = JSON.parse(text)
  if (!json?.choices && (String(text).toLowerCase().includes('model') || /invalid|unknown/i.test(text))) {
    model = 'gpt-4o'
    const payload2 = { model, messages: [ { role:'system', content: sys }, { role:'user', content: user } ], temperature: 0.3 }
    text = await openaiChat({ apiKey, payload: payload2, tag: 'lukafy.chat.fallback4o' })
    json = JSON.parse(text)
  }
  const content = json.choices?.[0]?.message?.content
  if (!content) throw new Error('No content returned from Lukafy polish')
  return content
}

export async function suggestPlanWithChatGPT(params: {
  apiKey: string
  systemPrompt: string
  userPrompt: string
  model?: string
  reasoningEffort?: 'minimal'|'low'|'medium'|'high'
  onToolCall?: (entry: { name: string; args: any }) => void
}): Promise<{ text: string; chat: ChatMessage[]; retrievalLog: any[]; modelUsed: string }> {
  const { apiKey, systemPrompt, userPrompt, onToolCall } = params
  let model = params.model || 'gpt-5'
  const useResponses = isGpt5(model)
  const tools: ToolDef[] = [
    {
      type: 'function',
      function: {
        name: 'list_files',
        description: 'List files under the library folder, optionally within a subdirectory',
        parameters: { type: 'object', properties: { dir: { type: 'string', nullable: true } }, required: [] },
      },
    },
    {
      type: 'function',
      function: {
        name: 'search_library',
        description: 'Search for a plain-text query across the library files (basic grep-like)',
        parameters: { type: 'object', properties: { query: { type: 'string' }, globs: { type: 'array', items: { type: 'string' }, nullable: true } }, required: ['query'] },
      },
    },
    {
      type: 'function',
      function: {
        name: 'read_file',
        description: 'Read a file by relative path under library, with optional line range',
        parameters: { type: 'object', properties: { path: { type: 'string' }, start: { type: 'number', nullable: true }, end: { type: 'number', nullable: true } }, required: ['path'] },
      },
    },
    {
      type: 'function',
      function: {
        name: 'parse_yaml',
        description: 'Parse a YAML file and optionally select top-level keys',
        parameters: { type: 'object', properties: { path: { type: 'string' }, keys: { type: 'array', items: { type: 'string' }, nullable: true } }, required: ['path'] },
      },
    },
  ]

  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` }
  const msgs: ChatMessage[] = [ { role:'system', content: systemPrompt }, { role:'user', content: userPrompt } ]
  const retrievalLog: any[] = []

  async function dispatchTool(call: ToolCall) {
    const name = call.function.name
    const args = JSON.parse(call.function.arguments || '{}')
    onToolCall?.({ name, args })
    switch (name) {
      case 'list_files': {
        const out = await listFiles(args.dir)
        return JSON.stringify(out)
      }
      case 'search_library': {
        const out = await searchLibrary(args.query, args.globs)
        retrievalLog.push({ tool: name, args, n: out.length })
        return JSON.stringify(out)
      }
      case 'read_file': {
        const out = await readFile(args.path, args.start, args.end)
        retrievalLog.push({ tool: name, args, bytes: out.length })
        return out
      }
      case 'parse_yaml': {
        const out = await parseYaml(args.path, args.keys)
        retrievalLog.push({ tool: name, args })
        return JSON.stringify(out)
      }
      default:
        return JSON.stringify({ error:'unknown_tool' })
    }
  }
  if (useResponses) {
    const respTools = toResponsesTools(tools)
    let previousId: string | undefined
    let pendingOutputs: { call_id: string; output: string }[] = []
    let turn = 0
    function normalizeBullets(text: string): { clean: string; bullets: string[] } {
      const lines = (text || '').split(/\r?\n/)
      const items: string[] = []
      for (let raw of lines) {
        let s = String(raw || '').trim()
        if (!s) continue
        // Normalize leading markers
        s = s.replace(/^[-*•]\s*/, '').replace(/^\d+\.?\s+/, '')
        // Drop extremely short/generic lines
        if (s.length < 12) continue
        items.push('- ' + s)
      }
      // De-dup near-identical lines
      const seen = new Set<string>()
      const uniq: string[] = []
      for (const b of items) {
        const sig = b.toLowerCase().replace(/[^a-z0-9æøå ]/gi,'').replace(/\s+/g,' ').slice(0,90)
        if (seen.has(sig)) continue
        seen.add(sig)
        uniq.push(b)
      }
      return { clean: uniq.join('\n'), bullets: uniq }
    }

    function buildFinalNudge(previousId: string|undefined, langHint: string) {
      const input2: any[] = [ { role: 'user', content: [{ type: 'input_text', text: `Write ${langHint} plan bullets now. Aim for 6–10 concise bullets; NEVER fabricate. If fewer are supported, return fewer.\n- Bullet 1: Motivation/angle distilled from the Notes (first-person, one line).\n- Keep lines short and concrete.\n- Plain text bullets only; no JSON; no meta commentary; no tool mentions.` }] } ]
      const payload2: any = { model, input: input2, max_output_tokens: 2000, text: { format: { type: 'text' }, verbosity: 'low' as const }, reasoning: { effort: 'low' as const }, tool_choice: 'none' as const, parallel_tool_calls: false as const }
      if (previousId) payload2.previous_response_id = previousId
      return { input2, payload2 }
    }

    function buildRetryNudge(previousId: string|undefined, langHint: string) {
      const input3: any[] = [ { role: 'user', content: [{ type: 'input_text', text: `Return ${langHint} plan bullets. You may return fewer than 6 if only fewer are well supported. Keep bullets concrete and non-generic. Plain text bullets only.` }] } ]
      const payload3: any = { model, input: input3, max_output_tokens: 2000, text: { format: { type: 'text' }, verbosity: 'low' as const }, reasoning: { effort: 'minimal' as const }, tool_choice: 'none' as const, parallel_tool_calls: false as const }
      if (previousId) payload3.previous_response_id = previousId
      return { input3, payload3 }
    }

    const langHint = (params.reasoningEffort ? '' : '') // placeholder
    while (true) {
      const input: any[] = []
      if (!previousId) {
        input.push({ role: 'system', content: [{ type: 'input_text', text: systemPrompt }] })
        input.push({ role: 'user', content: [{ type: 'input_text', text: userPrompt }] })
      }
      for (const tr of pendingOutputs) input.push({ type: 'function_call_output', call_id: tr.call_id, output: tr.output })
      const payload: any = { model, input, tools: respTools, max_output_tokens: 1200, text: { format: { type: 'text' }, verbosity: 'medium' as const }, reasoning: { effort: (params.reasoningEffort || 'medium') as any }, parallel_tool_calls: false as const, tool_choice: 'auto' as const }
      if (previousId) payload.previous_response_id = previousId
      const json = await responsesCreate(apiKey, payload)
      await writeDebugCapture(`plan.turn${turn}.response`, { payload, response: json })
      turn++
      previousId = json?.id
      const calls = findResponsesToolCalls(json)
      if (calls.length > 0) {
        // Simulate assistant tool_calls message for UI/debug
        msgs.push({ role: 'assistant', content: '', tool_calls: calls.map(c => ({ id: c.call_id, type: 'function', function: { name: c.name, arguments: c.arguments } })) as any })
        const newOutputs: { call_id: string; output: string }[] = []
        for (const c of calls) {
          let args: any
          try { args = JSON.parse(c.arguments || '{}') } catch { args = {} }
          onToolCall?.({ name: c.name, args })
          let toolResult = ''
          switch (c.name) {
            case 'list_files': {
              const out = await listFiles(args.dir)
              toolResult = JSON.stringify(out)
              break
            }
            case 'search_library': {
              const out = await searchLibrary(args.query, args.globs)
              retrievalLog.push({ tool: c.name, args, n: out.length })
              toolResult = JSON.stringify(out)
              break
            }
            case 'read_file': {
              const out = await readFile(args.path, args.start, args.end)
              retrievalLog.push({ tool: c.name, args, bytes: out.length })
              toolResult = out
              break
            }
            case 'parse_yaml': {
              const out = await parseYaml(args.path, args.keys)
              retrievalLog.push({ tool: c.name, args })
              toolResult = JSON.stringify(out)
              break
            }
            default: {
              toolResult = JSON.stringify({ error: 'unknown_tool' })
            }
          }
          newOutputs.push({ call_id: c.call_id, output: toolResult })
          msgs.push({ role: 'tool', tool_call_id: c.call_id, content: toolResult })
        }
        pendingOutputs = newOutputs
        continue
      }
      let text = extractOutputText(json)
      if (!text) {
        // Nudge: request final plan explicitly (aim 6–10, no fabrication)
        const { input2, payload2 } = buildFinalNudge(previousId, 'in the same language as earlier (Danish or English)')
        const json2 = await responsesCreate(apiKey, payload2)
        await writeDebugCapture('plan.final.nudge', { payload: payload2, response: json2 })
        text = extractOutputText(json2)
        // Retry once if still empty
        if (!text) {
          const { input3, payload3 } = buildRetryNudge(previousId, 'in the same language')
          const json3 = await responsesCreate(apiKey, payload3)
          await writeDebugCapture('plan.final.fallback_low', { payload: payload3, response: json3 })
          text = extractOutputText(json3)
        }
      }
      // Post-process: de-dup + sanity on bullet count
      const norm = normalizeBullets(text || '')
      let outText = norm.clean
      // If severely underfilled (<3 bullets), try one minimal-effort retry nudge
      if ((norm.bullets || []).length < 3) {
        const { input3, payload3 } = buildRetryNudge(previousId, 'in the same language')
        const json3 = await responsesCreate(apiKey, payload3)
        await writeDebugCapture('plan.final.retry_underfilled', { payload: payload3, response: json3 })
        const t3 = extractOutputText(json3)
        const n3 = normalizeBullets(t3 || '')
        // Use whichever has more usable bullets
        outText = (n3.bullets.length > norm.bullets.length) ? n3.clean : norm.clean
      }
      await writeDebugCapture('plan.final', { text: outText })
      msgs.push({ role: 'assistant', content: outText })
      return { text: outText, chat: msgs, retrievalLog, modelUsed: model }
    }
  }

  // Chat Completions fallback (gpt-4o and others)
  async function openaiRoundtrip(messages: ChatMessage[]) {
    const payload = { model, messages, tools, tool_choice: 'auto', temperature: 0.8 }
    let text = await openaiChat({ apiKey, payload, tag: 'plan.chat' })
    let json = JSON.parse(text)
    if (!json?.choices && (String(text).toLowerCase().includes('model') || /invalid|unknown/i.test(text))) {
      model = 'gpt-4o'
      const payload2 = { model, messages, tools, tool_choice: 'auto', temperature: 0.8 }
      text = await openaiChat({ apiKey, payload: payload2, tag: 'plan.chat.fallback4o' })
      json = JSON.parse(text)
    }
    const choice = json.choices?.[0]
    const out: ChatMessage = { role: choice.message.role, content: choice.message.content, tool_calls: choice.message.tool_calls }
    return out
  }

  while (true) {
    const out = await openaiRoundtrip(msgs)
    if (out.tool_calls && out.tool_calls.length > 0) {
      msgs.push(out)
      for (const call of out.tool_calls) {
        const toolResult = await dispatchTool(call)
        msgs.push({ role:'tool', tool_call_id: call.id, content: toolResult })
      }
      continue
    }
    if (out.content) {
      msgs.push(out)
      return { text: out.content, chat: msgs, retrievalLog, modelUsed: model }
    }
    msgs.push(out)
  }
}

export async function sanitizeDraftWithChatGPT(params: {
  apiKey: string
  model?: string
  draft: string
  claims: any[]
  reasoningEffort?: 'minimal'|'low'|'medium'|'high'
}): Promise<string> {
  const { apiKey } = params
  let model = params.model || 'gpt-5'
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` }
  const sys = `You are a precise editor. You must only rewrite text to comply with the constraints without adding new facts.`
  const user = `Rewrite the draft to comply with:
- Preserve only these claims (no new facts):
${JSON.stringify(params.claims, null, 2)}
- Enforce claim.tense exactly.
- Do not use the JD title as identity (phrase as "this role").
- If no claim has tense "present", remove or rewrite any "current role" phrasing to past tense.
- If a claim is marked training=true, ensure phrasing is "trained in"/"familiar with" (not "worked with").

Draft:
"""
${params.draft}
"""
Return only the rewritten draft.`
  if (isGpt5(model)) {
    const input = [
      { role: 'system', content: [{ type: 'input_text', text: sys }] },
      { role: 'user', content: [{ type: 'input_text', text: user }] },
    ]
    const payload = { model, input, max_output_tokens: 1200, text: { format: { type: 'text' }, verbosity: 'low' as const }, reasoning: { effort: (params.reasoningEffort || 'minimal') as any } }
    const json = await responsesCreate(apiKey, payload, { retries: 2, retryDelayMs: 500, tag: 'claims.response.typed' })
    const content = extractOutputText(json)
    if (!content) throw new Error('No content returned when sanitizing draft')
    return content
  }
  const body = JSON.stringify({ model, messages: [ { role:'system', content: sys }, { role:'user', content: user } ], temperature: 0.2 })
  let resp = await fetch('https://api.openai.com/v1/chat/completions', { method:'POST', headers, body })
  if (!resp.ok) {
    const text = await resp.text()
    if (String(text).toLowerCase().includes('model') || resp.status === 404 || resp.status === 400) {
      model = 'gpt-4o'
      const body2 = JSON.stringify({ model, messages: [ { role:'system', content: sys }, { role:'user', content: user } ], temperature: 0.2 })
      resp = await fetch('https://api.openai.com/v1/chat/completions', { method:'POST', headers, body: body2 })
    }
    if (!resp.ok) {
      const text2 = await resp.text()
      throw new Error(`OpenAI error ${resp.status}: ${text2}`)
    }
  }
  const json = await resp.json()
  const content = json.choices?.[0]?.message?.content
  if (!content) throw new Error('No content returned when sanitizing draft')
  return content
}

export async function refineDraftWithChatGPT(params: {
  apiKey: string
  model?: string
  draft: string
  claims: any[]
  instruction: string
  jd?: string
  reasoningEffort?: 'minimal'|'low'|'medium'|'high'
}): Promise<string> {
  const { apiKey, instruction } = params
  let model = params.model || 'gpt-5'
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` }
  const sys = `You are an expert rewrite assistant.
Apply the user's instruction fully while safeguarding content integrity.
Defaults (unless the user explicitly instructs otherwise):
- Retain all important narrative details and factual claims present in the draft.
- Do not introduce new facts, employers, tool claims, or metrics beyond the existing draft.
- Align language and terminology to the JD for consistency (tone and phrasing), but do not add JD-only facts unless asked.
- You may restructure paragraphs and rephrase for clarity and flow.
- Preserve portfolio/signature and citation policy.
Return only the rewritten draft (no commentary).`

  const jdBlock = params.jd ? `Reference JD (for language/terminology only; do not add JD-only facts unless requested):\n"""\n${params.jd}\n"""\n` : ''
  const user = `Instruction:\n"""\n${instruction}\n"""\n\n${jdBlock}Draft:\n"""\n${params.draft}\n"""\nReturn ONLY the rewritten draft.`
  if (isGpt5(model)) {
    const input = [
      { role: 'system', content: [{ type: 'input_text', text: sys }] },
      { role: 'user', content: [{ type: 'input_text', text: user }] },
    ]
    const payload = { model, input, max_output_tokens: 2000, text: { format: { type: 'text' }, verbosity: 'low' as const }, reasoning: { effort: (params.reasoningEffort || 'medium') as any } }
    const json = await responsesCreate(apiKey, payload)
    const content = extractOutputText(json)
    if (!content) throw new Error('No content returned when refining draft')
    return content
  }
  const payload = { model, messages: [ { role:'system', content: sys }, { role:'user', content: user } ], temperature: 0.3 }
  let text = await openaiChat({ apiKey, payload, tag: 'refine.chat' })
  let json = JSON.parse(text)
  if (!json?.choices && (String(text).toLowerCase().includes('model') || /invalid|unknown/i.test(text))) {
    model = 'gpt-4o'
    const payload2 = { model, messages: [ { role:'system', content: sys }, { role:'user', content: user } ], temperature: 0.3 }
    text = await openaiChat({ apiKey, payload: payload2, tag: 'refine.chat.fallback4o' })
    json = JSON.parse(text)
  }
  const content = json.choices?.[0]?.message?.content
  if (!content) throw new Error('No content returned when refining draft')
  return content
}

export async function buildClaimsWithChatGPT(params: {
  apiKey: string
  systemPrompt: string
  userPrompt: string
  model?: string
  reasoningEffort?: 'minimal'|'low'|'medium'|'high'
}): Promise<{ claims: any[]; chat: ChatMessage[]; modelUsed: string }> {
  const { apiKey, systemPrompt, userPrompt } = params
  let model = params.model || 'gpt-5'
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  }
  const messages: ChatMessage[] = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt },
  ]
  if (isGpt5(model)) {
    // First attempt: typed content blocks
    let input: any[] = [
      { role: 'system', content: [{ type: 'input_text', text: systemPrompt }] },
      { role: 'user', content: [{ type: 'input_text', text: userPrompt }] },
    ]
    let payload: any = { model, input, max_output_tokens: 1200, text: { format: { type: 'text' }, verbosity: 'medium' as const }, reasoning: { effort: (params.reasoningEffort || 'medium') as any } }
    let json = await responsesCreate(apiKey, payload, { retries: 2, retryDelayMs: 500, tag: 'claims.response.typed' })
    await writeDebugCapture('claims.response.typed', { input, payload, response: json })
    let content = extractOutputText(json)
    if (!content) {
      const raw = JSON.stringify(json)
      const m = raw.match(/[\[{][\s\S]*[\]}]/)
      if (m) content = m[0]
      // Guard: ensure this looks like claims JSON, otherwise treat as empty
      if (content && !/\"claim_text\"\s*:/.test(content)) content = ''
    }
    // Prefer immediate finalization nudge to force visible JSON (Claims needs no tools)
    if (!content) {
      try {
        const nudgeInput: any[] = [
          { role: 'system', content: [{ type: 'input_text', text: systemPrompt }] },
          { role: 'user', content: [{ type: 'input_text', text: userPrompt + '\n\nReturn ONLY the JSON array of claims now. No prose, no code fences.' }] },
        ]
        const tryNudge = async (effort: 'low'|'minimal') => {
          const nudgePayload: any = { model, input: nudgeInput, max_output_tokens: 2400, text: { format: { type: 'text' }, verbosity: 'low' as const }, reasoning: { effort: effort as any }, tool_choice: 'none' as const, parallel_tool_calls: false as const }
          const nudgeJson = await responsesCreate(apiKey, nudgePayload, { retries: 2, retryDelayMs: 600, tag: effort === 'low' ? 'claims.response.nudge' : 'claims.response.nudge.low' })
          await writeDebugCapture(effort === 'low' ? 'claims.response.nudge' : 'claims.response.nudge.low', { input: nudgeInput, payload: nudgePayload, response: nudgeJson })
          return extractOutputText(nudgeJson) || ''
        }
        let nudgeText = await tryNudge('low')
        if (!nudgeText) nudgeText = await tryNudge('minimal')
        if (nudgeText) content = nudgeText
      } catch {}
    }
    // Fallback 1: plain string message content (only if nudges failed)
    if (!content) {
      input = [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ]
      payload = { model, input, max_output_tokens: 1200, text: { format: { type: 'text' }, verbosity: 'medium' as const }, reasoning: { effort: (params.reasoningEffort || 'medium') as any } }
      json = await responsesCreate(apiKey, payload, { retries: 0, tag: 'claims.response.plain' })
      await writeDebugCapture('claims.response.plain', { input, payload, response: json })
      content = extractOutputText(json)
      if (!content) {
        const raw2 = JSON.stringify(json)
        const m2 = raw2.match(/[\[{][\s\S]*[\]}]/)
        if (m2) content = m2[0]
        if (content && !/\"claim_text\"\s*:/.test(content)) content = ''
      }
    }
    // Fallback 2: use instructions + user input string
    if (!content) {
      const simplePayload: any = { model, instructions: systemPrompt, input: userPrompt, max_output_tokens: 1200, text: { format: { type: 'text' }, verbosity: 'medium' as const }, reasoning: { effort: (params.reasoningEffort || 'medium') as any } }
      json = await responsesCreate(apiKey, simplePayload, { retries: 0, tag: 'claims.response.simple' })
      await writeDebugCapture('claims.response.simple', { payload: simplePayload, response: json })
      content = extractOutputText(json)
      if (!content) {
        const raw3 = JSON.stringify(json)
        const m3 = raw3.match(/[\[{][\s\S]*[\]}]/)
        if (m3) content = m3[0]
        if (content && !/\"claim_text\"\s*:/.test(content)) content = ''
      }
    }
    if (!content) {
      // Final fallback: reissue typed payload with lower reasoning effort
      try {
        const inputLow: any[] = [
          { role: 'system', content: [{ type: 'input_text', text: systemPrompt }] },
          { role: 'user', content: [{ type: 'input_text', text: userPrompt }] },
        ]
        const payloadLow: any = { model, input: inputLow, max_output_tokens: 1200, text: { format: { type: 'text' }, verbosity: 'medium' as const }, reasoning: { effort: 'low' as const } }
        const jsonLow = await responsesCreate(apiKey, payloadLow, { retries: 1, retryDelayMs: 400, tag: 'claims.response.typed.low' })
        await writeDebugCapture('claims.response.typed.low', { input: inputLow, payload: payloadLow, response: jsonLow })
        content = extractOutputText(jsonLow) || ''
      } catch {}
    }
    if (!content) {
      // As a last resort, ask the model to return ONLY the JSON array of claims with no prose.
      try {
        const nudgeInput: any[] = [
          { role: 'system', content: [{ type: 'input_text', text: systemPrompt }] },
          { role: 'user', content: [{ type: 'input_text', text: userPrompt + '\n\nReturn ONLY the JSON array of claims now. No prose, no code fences.' }] },
        ]
        const tryNudge = async (effort: 'low'|'minimal') => {
          const nudgePayload: any = {
            model,
            input: nudgeInput,
            max_output_tokens: 2400,
            text: { format: { type: 'text' }, verbosity: 'low' as const },
            reasoning: { effort: effort as any },
            tool_choice: 'none' as const,
            parallel_tool_calls: false as const,
          }
          const nudgeJson = await responsesCreate(apiKey, nudgePayload, { retries: 2, retryDelayMs: 600, tag: effort === 'low' ? 'claims.response.nudge' : 'claims.response.nudge.low' })
          await writeDebugCapture(effort === 'low' ? 'claims.response.nudge' : 'claims.response.nudge.low', { input: nudgeInput, payload: nudgePayload, response: nudgeJson })
          return extractOutputText(nudgeJson) || ''
        }
        let nudgeText = await tryNudge('low')
        if (!nudgeText) nudgeText = await tryNudge('minimal')
        content = nudgeText
      } catch (e) {
        // fall through to empty capture
      }
      if (!content) {
        await writeDebugCapture('claims.response.empty', { note: 'No text extracted', last_response: json })
        throw new Error('No content returned when building claims')
      }
    }
    function extractJsonText(s: string): string | null {
      const trimmed = s.trim()
      const fenceJson = trimmed.match(/```json\s*([\s\S]*?)```/i)
      if (fenceJson) return fenceJson[1].trim()
      const fenceAny = trimmed.match(/```\s*([\s\S]*?)```/)
      if (fenceAny) return fenceAny[1].trim()
      const startIdx = Math.min(...[trimmed.indexOf('['), trimmed.indexOf('{')].filter(x => x >= 0))
      const endIdxArr = trimmed.lastIndexOf(']')
      const endIdxObj = trimmed.lastIndexOf('}')
      const endIdx = Math.max(endIdxArr, endIdxObj)
      if (startIdx >= 0 && endIdx > startIdx) return trimmed.slice(startIdx, endIdx + 1)
      return null
    }
    let parsed: any
    try {
      parsed = JSON.parse(content)
    } catch (e) {
      const extracted = extractJsonText(content)
      const runNudge = async (): Promise<any> => {
        const nudgeInput: any[] = [
          { role: 'system', content: [{ type: 'input_text', text: systemPrompt }] },
          { role: 'user', content: [{ type: 'input_text', text: userPrompt + '\n\nReturn ONLY the JSON array of claims now. No prose, no code fences.' }] },
        ]
        const tryNudge = async (effort: 'low'|'minimal') => {
          const nudgePayload: any = {
            model,
            input: nudgeInput,
            max_output_tokens: 2400,
            text: { format: { type: 'text' }, verbosity: 'low' as const },
            reasoning: { effort: effort as any },
            tool_choice: 'none' as const,
            parallel_tool_calls: false as const,
          }
          const nudgeJson = await responsesCreate(apiKey, nudgePayload)
          await writeDebugCapture(effort === 'low' ? 'claims.response.nudge' : 'claims.response.nudge.low', { input: nudgeInput, payload: nudgePayload, response: nudgeJson })
          const nudgeText = extractOutputText(nudgeJson) || ''
          const nudgeExtracted = ((): string | null => {
            const t = (nudgeText || '').trim()
            const fenceJson = t.match(/```json\s*([\s\S]*?)```/i)
            if (fenceJson) return fenceJson[1].trim()
            const fenceAny = t.match(/```\s*([\s\S]*?)```/)
            if (fenceAny) return fenceAny[1].trim()
            const startIdx = Math.min(...[t.indexOf('['), t.indexOf('{')].filter(x => x >= 0))
            const endIdx = Math.max(t.lastIndexOf(']'), t.lastIndexOf('}'))
            if (startIdx >= 0 && endIdx > startIdx) return t.slice(startIdx, endIdx + 1)
            return null
          })()
          if (!nudgeExtracted) throw new Error('nudge-empty')
          return JSON.parse(nudgeExtracted)
        }
        try { return await tryNudge('low') } catch { return await tryNudge('minimal') }
      }
      if (!extracted) {
        // No extractable JSON block — likely truncated. Run the nudge path.
        parsed = await runNudge()
      } else {
        try { parsed = JSON.parse(extracted) } catch (e2) {
          // Extracted JSON still unparseable — run the nudge path.
          parsed = await runNudge()
        }
      }
    }
    if (!Array.isArray(parsed)) {
      if (parsed && Array.isArray(parsed.claims)) parsed = parsed.claims
      else throw new Error('Claims JSON invalid: expected array of claims')
    }
    return { claims: parsed, chat: messages.concat([{ role: 'assistant', content }]), modelUsed: model }
  }
  const payloadChat = { model, messages, temperature: 0.4 }
  let text = await openaiChat({ apiKey, payload: payloadChat, tag: 'claims.chat' })
  let json = JSON.parse(text)
  if (!json?.choices && /model|invalid|unknown/i.test(text)) {
    model = 'gpt-4o'
    const payload2 = { model, messages, temperature: 0.4 }
    text = await openaiChat({ apiKey, payload: payload2, tag: 'claims.chat.fallback4o' })
    json = JSON.parse(text)
  }
  const choice = json.choices?.[0]
  const content = choice?.message?.content
  if (!content) throw new Error('No content returned when building claims')
  // Robust JSON extraction (handles code fences or extra text)
  function extractJsonText(s: string): string | null {
    const trimmed = s.trim()
    // Code fence ```json ... ``` or ``` ... ```
    const fenceJson = trimmed.match(/```json\s*([\s\S]*?)```/i)
    if (fenceJson) return fenceJson[1].trim()
    const fenceAny = trimmed.match(/```\s*([\s\S]*?)```/)
    if (fenceAny) return fenceAny[1].trim()
    // Fallback: capture the first JSON array or object block
    const startIdx = Math.min(...[trimmed.indexOf('['), trimmed.indexOf('{')].filter(x => x >= 0))
    const endIdxArr = trimmed.lastIndexOf(']')
    const endIdxObj = trimmed.lastIndexOf('}')
    const endIdx = Math.max(endIdxArr, endIdxObj)
    if (startIdx >= 0 && endIdx > startIdx) return trimmed.slice(startIdx, endIdx + 1)
    return null
  }
  let parsed: any
  try {
    parsed = JSON.parse(content)
  } catch (e) {
    const extracted = extractJsonText(content)
    if (!extracted) {
      throw new Error('Claims JSON invalid: could not parse model output')
    }
    try {
      parsed = JSON.parse(extracted)
    } catch (e2) {
      throw new Error('Claims JSON invalid: failed to parse extracted JSON')
    }
  }
  return { claims: parsed, chat: messages.concat([{ role: 'assistant', content }]), modelUsed: model }
}

export async function generateContextualSuggestion(params: {
  apiKey: string
  model?: string
  lang: 'en'|'da'
  jdText: string
  claims: any[]
  persona?: any
  reasoningEffort?: 'minimal'|'low'|'medium'
}): Promise<string|null> {
  const { apiKey } = params
  let model = params.model || 'gpt-5'
  const lang = params.lang
  const claims = Array.isArray(params.claims) ? params.claims : []
  const persona = params.persona || {}
  const sys = `You are a precise writing aide.
Task: Propose at most ONE short suggestion line that highlights how the applicant bridges coding/AI with creative craft, grounded in the provided claims and JD.

Hard constraints:
- Language: ${lang === 'da' ? 'Danish' : 'English'}.
- ONE sentence, 80–200 characters.
- No new facts, metrics, employers, tool names not present in the JD or claims.
- Be specific and relevant; omit generic clichés.
- If no additive suggestion fits, return exactly: NONE` 
  const user = `JD:
"""
${params.jdText}
"""

Validated claims (facts only; do not add beyond these):
${JSON.stringify(claims, null, 2)}

Persona (optional):
${JSON.stringify(persona, null, 2)}

Return just the sentence (no quotes, no code fences); or NONE.`
  // Prefer Responses for GPT-5
  if (isGpt5(model)) {
    const input = [
      { role: 'system', content: [{ type: 'input_text', text: sys }] },
      { role: 'user', content: [{ type: 'input_text', text: user }] },
    ]
    const payload = {
      model,
      input,
      max_output_tokens: 240,
      text: { format: { type: 'text' }, verbosity: 'low' as const },
      reasoning: { effort: (params.reasoningEffort || 'low') as any },
      tool_choice: 'none' as const,
      parallel_tool_calls: false as const,
    }
    await writeDebugCapture('suggestion.request', { payload_preview: { model, lang, claims_len: claims.length, persona_keys: Object.keys(persona||{}), jd_chars: params.jdText.length } })
    const json = await responsesCreate(apiKey, payload, { tag: 'suggestion.generate' })
    const text = extractOutputText(json).trim()
    await writeDebugCapture('suggestion.response', { text_preview: text.slice(0, 240) })
    if (!text || /^none$/i.test(text)) return null
    return text
  }
  // Chat Completions fallback
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` }
  const body = JSON.stringify({ model, messages: [ { role:'system', content: sys }, { role:'user', content: user } ], temperature: 0.3 })
  let resp = await fetch('https://api.openai.com/v1/chat/completions', { method:'POST', headers, body })
  if (!resp.ok) {
    const text = await resp.text()
    if (String(text).toLowerCase().includes('model') || resp.status === 404 || resp.status === 400) {
      model = 'gpt-4o'
      const body2 = JSON.stringify({ model, messages: [ { role:'system', content: sys }, { role:'user', content: user } ], temperature: 0.3 })
      resp = await fetch('https://api.openai.com/v1/chat/completions', { method:'POST', headers, body: body2 })
    }
    if (!resp.ok) {
      const text2 = await resp.text()
      throw new Error(`OpenAI error ${resp.status}: ${text2}`)
    }
  }
  const json = await resp.json()
  const content = json.choices?.[0]?.message?.content?.trim()
  if (!content || /^none$/i.test(content)) return null
  return content
}

export async function composeWithChatGPT(params: {
  apiKey: string
  systemPrompt: string
  userPrompt: string
  strictMode: boolean
  model?: string
  reasoningEffort?: 'minimal'|'low'|'medium'|'high'
  onToolCall?: (entry: { name: string; args: any }) => void
}): Promise<{ result: ComposeResult; chat: ChatMessage[]; retrievalLog: any[]; modelUsed: string }> {
  const { apiKey, systemPrompt, userPrompt, strictMode, onToolCall } = params
  let model = params.model || 'gpt-5'
  const useResponses = isGpt5(model)
  const tools: ToolDef[] = [
    {
      type: 'function',
      function: {
        name: 'list_files',
        description: 'List files under the library folder, optionally within a subdirectory',
        parameters: { type: 'object', properties: { dir: { type: 'string', nullable: true } }, required: [] },
      },
    },
    {
      type: 'function',
      function: {
        name: 'search_library',
        description: 'Search for a plain-text query across the library files (basic grep-like)',
        parameters: { type: 'object', properties: { query: { type: 'string' }, globs: { type: 'array', items: { type: 'string' }, nullable: true } }, required: ['query'] },
      },
    },
    {
      type: 'function',
      function: {
        name: 'read_file',
        description: 'Read a file by relative path under library, with optional line range',
        parameters: { type: 'object', properties: { path: { type: 'string' }, start: { type: 'number', nullable: true }, end: { type: 'number', nullable: true } }, required: ['path'] },
      },
    },
    {
      type: 'function',
      function: {
        name: 'parse_yaml',
        description: 'Parse a YAML file and optionally select top-level keys',
        parameters: { type: 'object', properties: { path: { type: 'string' }, keys: { type: 'array', items: { type: 'string' }, nullable: true } }, required: ['path'] },
      },
    },
  ]

  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  }

  const msgs: ChatMessage[] = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt },
  ]

  const retrievalLog: any[] = []

  if (useResponses) {
    const respTools = toResponsesTools(tools)
    const msgs: ChatMessage[] = [ { role:'system', content: systemPrompt }, { role:'user', content: userPrompt } ]
    let previousId: string | undefined
    let pendingOutputs: { call_id: string; output: string }[] = []
    let turn = 0
    while (true) {
      const input: any[] = []
      if (!previousId) {
        input.push({ role: 'system', content: [{ type: 'input_text', text: systemPrompt }] })
        input.push({ role: 'user', content: [{ type: 'input_text', text: userPrompt }] })
      }
      for (const tr of pendingOutputs) input.push({ type: 'function_call_output', call_id: tr.call_id, output: tr.output })
      const payload: any = { model, input, tools: respTools, max_output_tokens: strictMode ? 1600 : 2000, text: { format: { type: 'text' }, verbosity: 'medium' as const }, reasoning: { effort: (params.reasoningEffort || 'high') as any }, parallel_tool_calls: false as const, tool_choice: 'auto' as const }
      if (previousId) payload.previous_response_id = previousId
      const json = await responsesCreate(apiKey, payload, { retries: previousId ? 0 : 2, retryDelayMs: 500, tag: `compose.turn${turn}` })
      await writeDebugCapture(`compose.turn${turn}.response`, { payload, response: json })
      turn++
      previousId = json?.id
      const calls = findResponsesToolCalls(json)
      if (calls.length > 0) {
        msgs.push({ role: 'assistant', content: '', tool_calls: calls.map(c => ({ id: c.call_id, type: 'function', function: { name: c.name, arguments: c.arguments } })) as any })
        const newOutputs: { call_id: string; output: string }[] = []
        for (const c of calls) {
          let args: any
          try { args = JSON.parse(c.arguments || '{}') } catch { args = {} }
          onToolCall?.({ name: c.name, args })
          let toolResult = ''
          switch (c.name) {
            case 'list_files': {
              const out = await listFiles(args.dir)
              toolResult = JSON.stringify(out)
              break
            }
            case 'search_library': {
              const out = await searchLibrary(args.query, args.globs)
              retrievalLog.push({ tool: c.name, args, n: out.length })
              toolResult = JSON.stringify(out)
              break
            }
            case 'read_file': {
              const out = await readFile(args.path, args.start, args.end)
              retrievalLog.push({ tool: c.name, args, bytes: out.length })
              toolResult = out
              break
            }
            case 'parse_yaml': {
              const out = await parseYaml(args.path, args.keys)
              retrievalLog.push({ tool: c.name, args })
              toolResult = JSON.stringify(out)
              break
            }
            default: {
              toolResult = JSON.stringify({ error: 'unknown_tool' })
            }
          }
          newOutputs.push({ call_id: c.call_id, output: toolResult })
          msgs.push({ role: 'tool', tool_call_id: c.call_id, content: toolResult })
        }
        pendingOutputs = newOutputs
        continue
      }
      let text = extractOutputText(json)
      function extractJsonText(s: string): string | null {
        const trimmed = (s || '').trim()
        const fenceJson = trimmed.match(/```json\s*([\s\S]*?)```/i)
        if (fenceJson) return fenceJson[1].trim()
        const fenceAny = trimmed.match(/```\s*([\s\S]*?)```/)
        if (fenceAny) return fenceAny[1].trim()
        const startIdx = Math.min(...[trimmed.indexOf('{')].filter(x => x >= 0))
        const endIdx = trimmed.lastIndexOf('}')
        if (startIdx >= 0 && endIdx > startIdx) return trimmed.slice(startIdx, endIdx + 1)
        return null
      }
      // If no visible text (reasoning-only), nudge a no-tools finalization at lower effort to elicit the JSON
      if (!text) {
        const input2: any[] = [
          {
            role: 'user',
            content: [
              {
                type: 'input_text',
                text:
                  'Return only the final JSON object per the contract (keys: "cover_letter_md", "evidence_map", "warnings"). No commentary, no tool mentions.',
              },
            ],
          },
        ]
        const payload2: any = {
          model,
          input: input2,
          max_output_tokens: strictMode ? 3600 : 4200,
          text: { format: { type: 'text' }, verbosity: 'medium' as const },
          reasoning: { effort: 'low' as const },
          tool_choice: 'none' as const,
          parallel_tool_calls: false as const,
          previous_response_id: previousId,
        }
        const json2 = await responsesCreate(apiKey, payload2, { retries: 2, retryDelayMs: 600, tag: 'compose.final.nudge' })
        await writeDebugCapture('compose.final.nudge', { payload: payload2, response: json2 })
        text = extractOutputText(json2)
        if (!text) {
          const payload3: any = {
            model,
            input: input2,
            max_output_tokens: strictMode ? 3800 : 4500,
            text: { format: { type: 'text' }, verbosity: 'medium' as const },
            reasoning: { effort: 'minimal' as const },
            tool_choice: 'none' as const,
            parallel_tool_calls: false as const,
            previous_response_id: previousId,
          }
          const json3 = await responsesCreate(apiKey, payload3, { retries: 2, retryDelayMs: 700, tag: 'compose.final.fallback_low' })
          await writeDebugCapture('compose.final.fallback_low', { payload: payload3, response: json3 })
          text = extractOutputText(json3)
        }
      }
      let parsed: ComposeResult
      try {
        parsed = JSON.parse(text)
      } catch {
        const extracted = extractJsonText(text)
        if (!extracted) {
          // Likely truncation; attempt a minimal-effort parse retry with larger cap
          const retryPayload: any = {
            model,
            input: input2,
            max_output_tokens: strictMode ? 3800 : 4500,
            text: { format: { type: 'text' }, verbosity: 'medium' as const },
            reasoning: { effort: 'minimal' as const },
            tool_choice: 'none' as const,
            parallel_tool_calls: false as const,
            previous_response_id: previousId,
          }
          const retryJson = await responsesCreate(apiKey, retryPayload, { retries: 2, retryDelayMs: 800, tag: 'compose.final.parse_retry' })
          await writeDebugCapture('compose.final.parse_retry', { payload: retryPayload, response: retryJson })
          const retryText = extractOutputText(retryJson)
          const retryExtracted = extractJsonText(retryText || '')
          if (!retryExtracted) {
            console.error('Compose (Responses) raw content:', text)
            throw new Error('Model did not return valid JSON. Raw preview: ' + (text || '').slice(0, 200))
          }
          parsed = JSON.parse(retryExtracted)
        } else {
          try {
            parsed = JSON.parse(extracted)
          } catch {
            // As above, try a minimal-effort parse retry
            const retryPayload: any = {
              model,
              input: input2,
              max_output_tokens: strictMode ? 3800 : 4500,
              text: { format: { type: 'text' }, verbosity: 'medium' as const },
              reasoning: { effort: 'minimal' as const },
              tool_choice: 'none' as const,
              parallel_tool_calls: false as const,
              previous_response_id: previousId,
            }
            const retryJson = await responsesCreate(apiKey, retryPayload, { retries: 2, retryDelayMs: 800, tag: 'compose.final.parse_retry' })
            await writeDebugCapture('compose.final.parse_retry', { payload: retryPayload, response: retryJson })
            const retryText = extractOutputText(retryJson)
            const retryExtracted = extractJsonText(retryText || '')
            if (!retryExtracted) {
              console.error('Compose (Responses) extracted content (first parse failed):', extracted)
              throw new Error('Model did not return valid JSON (extracted parse failed). Raw preview: ' + (text || '').slice(0, 200))
            }
            parsed = JSON.parse(retryExtracted)
          }
        }
      }
      await writeDebugCapture('compose.final.text', { text })
      msgs.push({ role: 'assistant', content: text })
      return { result: parsed, chat: msgs, retrievalLog, modelUsed: model }
    }
  }

  // Helper to send a roundtrip to OpenAI
  async function openaiRoundtrip(messages: ChatMessage[]) {
    const body = JSON.stringify({ model, messages, tools, tool_choice: 'auto', temperature: strictMode ? 0.6 : 0.8 })
    let resp = await fetch('https://api.openai.com/v1/chat/completions', { method: 'POST', headers, body })
    if (!resp.ok) {
      const text = await resp.text()
      if (String(text).toLowerCase().includes('model') || resp.status === 404 || resp.status === 400) {
        model = 'gpt-4o'
        const body2 = JSON.stringify({ model, messages, tools, tool_choice: 'auto', temperature: strictMode ? 0.6 : 0.8 })
        resp = await fetch('https://api.openai.com/v1/chat/completions', { method: 'POST', headers, body: body2 })
      }
      if (!resp.ok) {
        const text2 = await resp.text()
        throw new Error(`OpenAI error ${resp.status}: ${text2}`)
      }
    }
    const json = await resp.json()
    const choice = json.choices?.[0]
    const out: ChatMessage = {
      role: choice.message.role,
      content: choice.message.content,
      tool_calls: choice.message.tool_calls,
    }
    return out
  }

  // Tool dispatcher
  async function dispatchTool(call: ToolCall) {
    const name = call.function.name
    const args = JSON.parse(call.function.arguments || '{}')
    onToolCall?.({ name, args })
    switch (name) {
      case 'list_files': {
        const out = await listFiles(args.dir)
        return JSON.stringify(out)
      }
      case 'search_library': {
        const out = await searchLibrary(args.query, args.globs)
        retrievalLog.push({ tool: name, args, n: out.length })
        return JSON.stringify(out)
      }
      case 'read_file': {
        const out = await readFile(args.path, args.start, args.end)
        retrievalLog.push({ tool: name, args, bytes: out.length })
        return out
      }
      case 'parse_yaml': {
        const out = await parseYaml(args.path, args.keys)
        retrievalLog.push({ tool: name, args })
        return JSON.stringify(out)
      }
      default:
        return JSON.stringify({ error: 'unknown_tool' })
    }
  }

  // Main tool-calling loop
  while (true) {
    const out = await openaiRoundtrip(msgs)
    if (out.tool_calls && out.tool_calls.length > 0) {
      // Append assistant message with tool_calls once
      msgs.push(out)
      // Handle each tool call sequentially and append the required tool messages
      for (const call of out.tool_calls) {
        const toolResult = await dispatchTool(call)
        msgs.push({ role: 'tool', tool_call_id: call.id, content: toolResult })
      }
      // Loop back to let the model continue with tool results
      continue
    }
    if (out.content) {
      // Expect JSON per contract
      let parsed: ComposeResult
      function extractJsonText(s: string): string | null {
        const trimmed = (s || '').trim()
        const fenceJson = trimmed.match(/```json\s*([\s\S]*?)```/i)
        if (fenceJson) return fenceJson[1].trim()
        const fenceAny = trimmed.match(/```\s*([\s\S]*?)```/)
        if (fenceAny) return fenceAny[1].trim()
        const startIdx = Math.min(...[trimmed.indexOf('{')].filter(x => x >= 0))
        const endIdx = trimmed.lastIndexOf('}')
        if (startIdx >= 0 && endIdx > startIdx) return trimmed.slice(startIdx, endIdx + 1)
        return null
      }
      try {
        parsed = JSON.parse(out.content)
      } catch (e) {
        const extracted = extractJsonText(out.content || '')
        if (extracted) {
          try {
            parsed = JSON.parse(extracted)
          } catch (e2) {
            console.error('Compose raw assistant content (failed to parse extracted):', out.content)
            throw new Error('Model did not return valid JSON (extracted parse failed). Raw preview: ' + (out.content || '').slice(0, 200))
          }
        } else {
          console.error('Compose raw assistant content:', out.content)
          throw new Error('Model did not return valid JSON. Raw preview: ' + (out.content || '').slice(0, 200))
        }
      }
      msgs.push(out)
      return { result: parsed, chat: msgs, retrievalLog, modelUsed: model }
    }
    // If no content and no tools, try another round
    msgs.push(out)
  }
}

// Generate concise, facts-only experience description lines for resume (Traditional).
// Does not alter employer/title/years — only returns one short line per employer.
export async function generateResumeExperienceLines(params: {
  apiKey: string
  model?: string
  lang: 'en'|'da'
  angleText?: string
  roles: { employer: string; facts: string }[]
  exemplars?: { employer: string; example: string }[]
  maxChars?: number // hard cap per line (default 100)
  reasoningEffort?: 'minimal'|'low'|'medium'|'high'
}): Promise<{ employer: string; line: string }[]> {
  const { apiKey, lang, roles } = params
  let model = params.model || 'gpt-5'
  // Allow larger caps for spacious templates
  const maxChars = Math.min(Math.max(params.maxChars || 100, 60), 300)

  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` }

  const system = `You write short resume description lines for Experience entries. Constraints:
- Facts-only: Use only the provided facts per employer. Do not add tools, metrics, or claims not present there.
- Keep employer, title, and years untouched (omit them). Return only the description line.
- Language: ${lang === 'da' ? 'Danish' : 'English'}.
- Length: <= ${maxChars} characters (target around 225; ok if 210–235). Single line of text.
- Tone: concise, outcome-oriented, resume-neutral (not JD-specific).
- No em dashes; use basic punctuation; avoid jargon; no first person.
- Novelty: Do NOT copy sentences from the facts or from the exemplars. Paraphrase and compress.
- Use the angle hint only to bias verb choice; do not copy any phrase from it.`

  const angle = (params.angleText || '').replace(/\s+/g, ' ').slice(0, 400)
  const rolesBlock = roles.map(r => `Employer: ${r.employer}\nFacts:\n${r.facts}`).join('\n\n')
  const exBlock = (params.exemplars||[]).map(e => `Employer: ${e.employer}\nExample (style only; do not copy): ${e.example}`).join('\n')
  const user = `Angle hint (do not copy):\n${angle}\n\nStyle exemplars (emulate structure/voice/length; do not copy):\n${exBlock}\n\nFor each employer below, write exactly one short description line that fits the constraints. Keep entries in the same order. Return JSON array of {"employer","line"}.\n\n${rolesBlock}`

  if (isGpt5(model)) {
    const input = [
      { role: 'system', content: [{ type: 'input_text', text: system }] },
      { role: 'user', content: [{ type: 'input_text', text: user }] },
    ]
    const payload = { model, input, max_output_tokens: 1200, text: { format: { type: 'text' }, verbosity: 'medium' as const }, reasoning: { effort: (params.reasoningEffort || 'medium') as any } }
    const json = await responsesCreate(apiKey, payload)
    await writeDebugCapture('resume.experience.typed', { payload, response: json })
    let out = extractOutputText(json) as string
    if (!out) {
      // Nudge to return ONLY the JSON array
      const payloadN: any = { model, input, max_output_tokens: 1400, text: { format: { type: 'text' }, verbosity: 'medium' as const }, reasoning: { effort: 'low' as const }, tool_choice: 'none' as const, parallel_tool_calls: false as const }
      const jsonN = await responsesCreate(apiKey, payloadN)
      await writeDebugCapture('resume.experience.nudge', { payload: payloadN, response: jsonN })
      out = extractOutputText(jsonN) as string
    }
    const extractJsonText = (s: string): string | null => {
      const trimmed = (s || '').trim()
      const fenceJson = trimmed.match(/```json\s*([\s\S]*?)```/i)
      if (fenceJson) return fenceJson[1].trim()
      const fenceAny = trimmed.match(/```\s*([\s\S]*?)```/)
      if (fenceAny) return fenceAny[1].trim()
      const startIdx = Math.min(...[trimmed.indexOf('{'), trimmed.indexOf('[')].filter(x => x >= 0))
      const endIdx = Math.max(trimmed.lastIndexOf('}'), trimmed.lastIndexOf(']'))
      if (startIdx >= 0 && endIdx > startIdx) return trimmed.slice(startIdx, endIdx + 1)
      return null
    }
    let jsonText = extractJsonText(out) || out
    let arr: any
    try { arr = JSON.parse(jsonText) } catch {
      // Try one more low-effort nudge parse
      const payloadN2: any = { model, input, max_output_tokens: 1400, text: { format: { type: 'text' }, verbosity: 'medium' as const }, reasoning: { effort: 'minimal' as const }, tool_choice: 'none' as const, parallel_tool_calls: false as const }
      const jsonN2 = await responsesCreate(apiKey, payloadN2)
      await writeDebugCapture('resume.experience.nudge.low', { payload: payloadN2, response: jsonN2 })
      const out2 = extractOutputText(jsonN2) as string
      jsonText = extractJsonText(out2) || out2
      try { arr = JSON.parse(jsonText) } catch { throw new Error('Model did not return valid JSON for resume experience lines') }
    }
    const lines: { employer: string; line: string }[] = Array.isArray(arr) ? arr : []
    // Do NOT hard-slice here for GPT‑5; allow Compose.tsx to apply
    // sentence/space boundary trimming to ~210–235 chars to avoid
    // mid-word or mid-thought cutoffs.
    const sanitize = (s: string) => s.replace(/[—–−]/g, '-').replace(/\s+/g, ' ').trim()
    return lines.map(x => ({ employer: String(x.employer || ''), line: sanitize(String(x.line || '')) }))
  }

  async function roundtrip(messages: any[], temp: number, tag: string) {
    const payload = { model, messages, temperature: temp }
    let text = await openaiChat({ apiKey, payload, tag })
    let json = JSON.parse(text)
    if (!json?.choices && /model|invalid|unknown/i.test(text)) {
      model = 'gpt-4o'
      const payload2 = { model, messages, temperature: temp }
      text = await openaiChat({ apiKey, payload: payload2, tag: tag + '.fallback4o' })
      json = JSON.parse(text)
    }
    const content = json?.choices?.[0]?.message?.content || ''
    return content as string
  }

  function extractJsonText(s: string): string | null {
    const trimmed = (s || '').trim()
    const fenceJson = trimmed.match(/```json\s*([\s\S]*?)```/i)
    if (fenceJson) return fenceJson[1].trim()
    const fenceAny = trimmed.match(/```\s*([\s\S]*?)```/)
    if (fenceAny) return fenceAny[1].trim()
    const startIdx = Math.min(...[trimmed.indexOf('{'), trimmed.indexOf('[')].filter(x => x >= 0))
    const endIdx = Math.max(trimmed.lastIndexOf('}'), trimmed.lastIndexOf(']'))
    if (startIdx >= 0 && endIdx > startIdx) return trimmed.slice(startIdx, endIdx + 1)
    return null
  }

  const out = await roundtrip([ { role:'system', content: system }, { role:'user', content: user } ], 0.3, 'resume.experience.chat')
  const jsonText = extractJsonText(out) || out
  let arr: any
  try {
    arr = JSON.parse(jsonText)
  } catch (e) {
    throw new Error('Model did not return valid JSON for resume experience lines')
  }
  const lines: { employer: string; line: string }[] = Array.isArray(arr) ? arr : []
  const sanitize = (s: string) => s.replace(/[—–−]/g, '-').replace(/\s+/g, ' ').trim().slice(0, maxChars)
  return lines.map(x => ({ employer: String(x.employer || ''), line: sanitize(String(x.line || '')) }))
}

// Generate two-paragraph resume Summary (Traditional): JD-aware, angle-aware, exemplar-guided, facts-only.
export async function generateResumeSummary(params: {
  apiKey: string
  model?: string
  lang: 'en'|'da'
  angleText?: string // cover-letter angleBridge (short)
  jdText?: string    // JD text (for category/keywords bias)
  roles: { org?: string; title?: string; is_current?: boolean }[]
  topSkills?: string[]
  exemplars: string[] // two example paragraphs (style only; do not copy)
  targetPerPara?: number // default ~300
  maxPerPara?: number    // default ~360
  targetCompany?: string
  targetRole?: string
  reasoningEffort?: 'minimal'|'low'|'medium'|'high'
}): Promise<{ paragraphs: string[] }> {
  const { apiKey, lang, roles, exemplars } = params
  let model = params.model || 'gpt-5'
  const target = Math.min(Math.max(params.targetPerPara || 300, 180), 480)
  const max = Math.min(Math.max(params.maxPerPara || 360, target), 520)

  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` }

  const system = `You write resume Summaries (Traditional). Constraints:\n- Output exactly two paragraphs as JSON array of strings.\n- Each paragraph: 2–3 sentences, ${lang === 'da' ? 'Danish' : 'English'}.\n- Length per paragraph: aim ~${target} characters; do not exceed ${max}.\n- JD-aware: reflect the priorities surfaced in the JD and cover-letter angle, but keep wording truthful and resume-safe; cite no JD-only facts beyond the provided narrative.\n- Facts-only: derive from provided roles/skills and narration; do not invent tools, employers, or metrics.\n- Perspective: first person (I/my). You may address the reader as “you” sparingly when directly addressing the employer; do NOT refer to me as “the candidate” or “this professional”.\n- Company mention: reference the target company/role once in the second paragraph’s final sentence.\n- No em dashes; avoid buzzwords; keep clear and outcome-oriented.\n- Novelty: do not copy sentences from exemplars, JD, or cover-letter angle; paraphrase while preserving intent.`

  const angle = (params.angleText || '').replace(/\s+/g, ' ').slice(0, 800)
  const jd = (params.jdText || '').replace(/\s+/g, ' ').slice(0, 2000)
  const rolesBlock = roles.map(r => `${r.title ? r.title + ' — ' : ''}${r.org || ''}${r.is_current ? ' (current)' : ''}`).filter(Boolean).join('; ')
  const skillsBlock = (params.topSkills || []).slice(0, 8).join(', ')
  const ex1 = exemplars[0] || ''
  const ex2 = exemplars[1] || ''
  const tgtCo = (params.targetCompany || '').trim()
  const tgtRole = (params.targetRole || '').trim()
  const user = `Cover-letter angle (do not copy):\n${angle}\n\nJD (for focus cues; do not copy):\n${jd}\n\nTarget company/role (mention one in the second paragraph's final sentence):\nCompany: ${tgtCo || '—'}\nRole: ${tgtRole || '—'}\n\nRoles timeline (source of truth):\n${rolesBlock}\n\nTop skills (source of truth):\n${skillsBlock}\n\nStyle exemplars (do not copy — emulate voice/shape/length only):\n[1] ${ex1}\n[2] ${ex2}\n\nReturn JSON array of two paragraphs (strings) that satisfy all constraints.`
  if (isGpt5(model)) {
    const input = [
      { role: 'system', content: [{ type: 'input_text', text: system }] },
      { role: 'user', content: [{ type: 'input_text', text: user }] },
    ]
    const payload = { model, input, max_output_tokens: 1800, text: { format: { type: 'text' }, verbosity: 'medium' as const }, reasoning: { effort: (params.reasoningEffort || 'medium') as any } }
    const json = await responsesCreate(apiKey, payload)
    await writeDebugCapture('resume.summary.typed', { payload, response: json })
    var raw = extractOutputText(json)
    if (!raw) {
      // Finalization nudge: ask for ONLY the JSON array of two paragraphs
      const nudge = async (effort: 'low'|'minimal') => {
        const payloadN: any = { model, input, max_output_tokens: 2000, text: { format: { type: 'text' }, verbosity: 'medium' as const }, reasoning: { effort }, tool_choice: 'none' as const, parallel_tool_calls: false as const }
        const jsonN = await responsesCreate(apiKey, payloadN)
        await writeDebugCapture(effort === 'low' ? 'resume.summary.nudge' : 'resume.summary.nudge.low', { payload: payloadN, response: jsonN })
        return extractOutputText(jsonN) || ''
      }
      raw = await nudge('low') || await nudge('minimal') || ''
    }
  } else {
    const body = JSON.stringify({ model, messages: [ { role:'system', content: system }, { role:'user', content: user } ], temperature: 0.4 })
    var raw = await (async () => {
      const payload = { model, messages: [ { role:'system', content: system }, { role:'user', content: user } ], temperature: 0.4 }
      let text = await openaiChat({ apiKey, payload, tag: 'resume.summary.chat' })
      let json = JSON.parse(text)
      if (!json?.choices && /model|invalid|unknown/i.test(text)) {
        model = 'gpt-4o'
        const payload2 = { model, messages: [ { role:'system', content: system }, { role:'user', content: user } ], temperature: 0.4 }
        text = await openaiChat({ apiKey, payload: payload2, tag: 'resume.summary.chat.fallback4o' })
        json = JSON.parse(text)
      }
      return (json?.choices?.[0]?.message?.content || '') as string
    })()
  }
  const extract = (s: string): string[] => {
    const trimmed = s.trim()
    const fenceJson = trimmed.match(/```json\s*([\s\S]*?)```/i)
    const text = fenceJson ? fenceJson[1].trim() : (()=>{
      const fenceAny = trimmed.match(/```\s*([\s\S]*?)```/)
      if (fenceAny) return fenceAny[1].trim()
      return trimmed
    })()
    try {
      const arr = JSON.parse(text)
      if (Array.isArray(arr)) return arr.map(x => String(x))
    } catch {}
    // fallback: split on double newlines
    return trimmed.split(/\n\n+/).slice(0,2)
  }
  let paras = extract(raw).slice(0,2)
  if ((!paras[0] && !paras[1]) && isGpt5(model)) {
    // Try one more parse after a low-effort nudge if both paragraphs are empty
    const input = [ { role: 'system', content: [{ type: 'input_text', text: system }] }, { role: 'user', content: [{ type: 'input_text', text: user }] } ]
    const payloadN: any = { model, input, max_output_tokens: 1400, text: { format: { type: 'text' }, verbosity: 'medium' as const }, reasoning: { effort: 'low' as const }, tool_choice: 'none' as const, parallel_tool_calls: false as const }
    const jsonN = await responsesCreate(apiKey, payloadN)
    await writeDebugCapture('resume.summary.nudge.parse', { payload: payloadN, response: jsonN })
    const rawN = extractOutputText(jsonN) || ''
    paras = extract(rawN).slice(0,2)
  }
  // Enforce per-paragraph max chars and basic sanitization with sentence-aware trimming
  const sanitize = (s: string) => s.replace(/[—–−]/g, '-').replace(/\s+/g, ' ').trim()
  function trimToBoundary(s: string, limit: number) {
    const t = sanitize(s)
    if (t.length <= limit) return t
    const cut = t.slice(0, limit)
    // Prefer the last sentence end before the limit
    const lastDot = cut.lastIndexOf('.')
    const lastQ = cut.lastIndexOf('?')
    const lastEx = cut.lastIndexOf('!')
    const lastEnd = Math.max(lastDot, lastQ, lastEx)
    if (lastEnd >= Math.floor(limit * 0.6)) {
      return cut.slice(0, lastEnd + 1)
    }
    // Otherwise, trim to last space and add a period
    const lastSpace = cut.lastIndexOf(' ')
    if (lastSpace > 0) return (cut.slice(0, lastSpace) + '.')
    return cut // fallback: hard cut
  }
  paras = paras.map(p => trimToBoundary(p, max))
  while (paras.length < 2) paras.push('')
  return { paragraphs: paras.slice(0,2) }
}

// Generate JD-aware, exemplar-guided Skills list (Traditional): reorder/paraphrase from given candidates only.
export async function generateResumeSkills(params: {
  apiKey: string
  model?: string
  lang: 'en'|'da'
  jdText?: string
  angleText?: string
  candidates: string[]
  count: number
  maxCharsPerBullet?: number
  reasoningEffort?: 'minimal'|'low'|'medium'|'high'
}): Promise<string[]> {
  const { apiKey, lang, candidates } = params
  let model = params.model || 'gpt-5'
  const count = Math.min(Math.max(params.count || 7, 3), Math.min(10, candidates.length))
  const maxLen = Math.min(Math.max(params.maxCharsPerBullet || 70, 40), 100)
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` }
  const sys = `You rewrite and select resume Skills bullets (Traditional). Constraints:\n- Output exactly ${count} bullets as a JSON array of strings.\n- Each bullet MUST be a paraphrase of one of the provided candidates. Do NOT introduce new items.\n- Language: ${lang === 'da' ? 'Danish' : 'English'}.\n- Length: <= ${maxLen} characters each; short phrases (no periods).\n- Tone: neutral, resume-style; start with capital letter; avoid first person.\n- JD-aware ordering/emphasis; avoid jargon and buzzwords; keep clear.\n- Novelty: do not copy candidate text verbatim.\n- No em dashes.`
  const jd = (params.jdText || '').replace(/\s+/g, ' ').slice(0, 600)
  const angle = (params.angleText || '').replace(/\s+/g, ' ').slice(0, 300)
  const cands = candidates.slice(0, 20).map((c,i)=>`[${i+1}] ${c}`).join('\n')
  const user = `JD focus (do not copy):\n${jd}\n\nAngle hint (do not copy):\n${angle}\n\nCandidates (paraphrase only from this list; do not add new items):\n${cands}\n\nReturn JSON array of ${count} bullets.`
  if (isGpt5(model)) {
    const input = [
      { role: 'system', content: [{ type: 'input_text', text: sys }] },
      { role: 'user', content: [{ type: 'input_text', text: user }] },
    ]
    const payload = { model, input, max_output_tokens: 900, text: { format: { type: 'text' }, verbosity: 'medium' as const }, reasoning: { effort: (params.reasoningEffort || 'medium') as any } }
    const json = await responsesCreate(apiKey, payload)
    const content = extractOutputText(json)
    const extract = (s: string): string[] => {
      const trimmed = s.trim()
      const fenceJson = trimmed.match(/```json\s*([\s\S]*?)```/i)
      const text = fenceJson ? fenceJson[1].trim() : (()=>{ const any=trimmed.match(/```\s*([\s\S]*?)```/); return any? any[1].trim(): trimmed })()
      try { const arr = JSON.parse(text); if (Array.isArray(arr)) return arr.map(x=>String(x)) } catch {}
      return trimmed.split(/\n+/).filter(Boolean).slice(0, count)
    }
    let out = extract(content).slice(0, count)
    // If GPT-5 didn't return a proper array/count, force a no-tools nudge to elicit the JSON array
    if (out.length !== count) {
      const payloadN: any = { model, input, max_output_tokens: 1100, text: { format: { type: 'text' }, verbosity: 'medium' as const }, reasoning: { effort: 'low' as const }, tool_choice: 'none' as const, parallel_tool_calls: false as const }
      const jsonN = await responsesCreate(apiKey, payloadN)
      await writeDebugCapture('resume.skills.nudge', { payload: payloadN, response: jsonN })
      const contentN = extractOutputText(jsonN)
      try {
        const arrN = JSON.parse((()=>{ const t=contentN.trim(); const m=t.match(/```json\s*([\s\S]*?)```/i)||t.match(/```\s*([\s\S]*?)```/); return m? m[1].trim(): t })())
        if (Array.isArray(arrN)) out = arrN.map((x:string)=>String(x)).slice(0, count)
      } catch {}
      if (out.length !== count) {
        const payloadN2: any = { model, input, max_output_tokens: 1200, text: { format: { type: 'text' }, verbosity: 'medium' as const }, reasoning: { effort: 'minimal' as const }, tool_choice: 'none' as const, parallel_tool_calls: false as const }
        const jsonN2 = await responsesCreate(apiKey, payloadN2)
        await writeDebugCapture('resume.skills.nudge.low', { payload: payloadN2, response: jsonN2 })
        const contentN2 = extractOutputText(jsonN2)
        try {
          const arrN2 = JSON.parse((()=>{ const t=contentN2.trim(); const m=t.match(/```json\s*([\s\S]*?)```/i)||t.match(/```\s*([\s\S]*?)```/); return m? m[1].trim(): t })())
          if (Array.isArray(arrN2)) out = arrN2.map((x:string)=>String(x)).slice(0, count)
        } catch {}
      }
    }
    const sanitize = (s:string)=> s.replace(/[—–−]/g,'-').replace(/\.+$/,'').replace(/\s+/g,' ').trim().slice(0, maxLen)
    return out.map(sanitize)
  }
  if (isGpt5(model)) {
    const input = [
      { role: 'system', content: [{ type: 'input_text', text: sys }] },
      { role: 'user', content: [{ type: 'input_text', text: user }] },
    ]
    const payload = { model, input, max_output_tokens: 900, text: { verbosity: 'medium' as const } }
    const json = await responsesCreate(apiKey, payload)
    var content = extractOutputText(json) || ''
  } else {
    var content = await (async () => {
      const payload = { model, messages: [ { role:'system', content: sys }, { role:'user', content: user } ], temperature: 0.3 }
      let text = await openaiChat({ apiKey, payload, tag: 'resume.skills.chat' })
      let json = JSON.parse(text)
      if (!json?.choices && /model|invalid|unknown/i.test(text)) {
        model = 'gpt-4o'
        const payload2 = { model, messages: [ { role:'system', content: sys }, { role:'user', content: user } ], temperature: 0.3 }
        text = await openaiChat({ apiKey, payload: payload2, tag: 'resume.skills.chat.fallback4o' })
        json = JSON.parse(text)
      }
      return json?.choices?.[0]?.message?.content || ''
    })()
  }
  const extract = (s: string): string[] => {
    const trimmed = s.trim()
    const fenceJson = trimmed.match(/```json\s*([\s\S]*?)```/i)
    const text = fenceJson ? fenceJson[1].trim() : (()=>{ const any=trimmed.match(/```\s*([\s\S]*?)```/); return any? any[1].trim(): trimmed })()
    try { const arr = JSON.parse(text); if (Array.isArray(arr)) return arr.map(x=>String(x)) } catch {}
    return trimmed.split(/\n+/).filter(Boolean).slice(0, count)
  }
  const out = extract(content).slice(0, count)
  const sanitize = (s:string)=> s.replace(/[—–−]/g,'-').replace(/\.+$/,'').replace(/\s+/g,' ').trim().slice(0, maxLen)
  return out.map(sanitize)
}

// Generate Strengths entries (Traditional): fixed icons, JD-aware microcopy within themes.
export async function generateResumeStrengths(params: {
  apiKey: string
  model?: string
  lang: 'en'|'da'
  jdText?: string
  angleText?: string
  themes: { icon: 'i-puzzle'|'i-ai'|'i-heart'; theme: string }[]
  exemplars: { icon: string; title: string; description: string }[]
  maxDescChars?: number
  reasoningEffort?: 'minimal'|'low'|'medium'|'high'
}): Promise<{ icon: string; title: string; description: string }[]> {
  const { apiKey, lang, themes, exemplars } = params
  let model = params.model || 'gpt-5'
  const maxDesc = Math.min(Math.max(params.maxDescChars || 140, 80), 200)
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` }
  const sys = `You write resume Strengths entries (Traditional). Constraints:\n- Output JSON array of objects: {icon, title, description}. Keep the same order as the provided themes.\n- Title: 4–6 words; Sentence case.\n- Description: one sentence; <= ${maxDesc} characters; ${lang === 'da' ? 'Danish' : 'English'}.\n- Icon themes:\n  i-puzzle = structure, delivery, operations, problem-solving.\n  i-ai = applied AI/LLMs, automation, rapid prototyping.\n  i-heart = human-centered clarity, accessibility, communication.\n- JD-aware emphasis within each theme; resume-neutral wording.\n- Facts-neutral microcopy (no new metrics/tools/org names).\n- No first person; no em dashes; avoid buzzwords.\n- Novelty: do not copy exemplar sentences; paraphrase.`
  const jd = (params.jdText || '').replace(/\s+/g,' ').slice(0,600)
  const angle = (params.angleText || '').replace(/\s+/g,' ').slice(0,300)
  const themeList = themes.map(t=>`{ icon: ${t.icon}, theme: ${t.theme} }`).join('\n')
  const exList = exemplars.map(e=>`{ icon: ${e.icon}, title: ${e.title}, description: ${e.description} }`).join('\n')
  const user = `JD focus (do not copy):\n${jd}\n\nAngle hint (do not copy):\n${angle}\n\nThemes (keep order):\n${themeList}\n\nExemplars (style only, do not copy):\n${exList}\n\nReturn JSON array of {icon,title,description}.`
  if (isGpt5(model)) {
    const input = [
      { role: 'system', content: [{ type: 'input_text', text: sys }] },
      { role: 'user', content: [{ type: 'input_text', text: user }] },
    ]
    const payload = { model, input, max_output_tokens: 1000, text: { format: { type: 'text' }, verbosity: 'medium' as const }, reasoning: { effort: (params.reasoningEffort || 'medium') as any } }
    const json = await responsesCreate(apiKey, payload)
    await writeDebugCapture('resume.strengths.typed', { payload, response: json })
    let content = extractOutputText(json) || ''
    if (!content) {
      const payloadN: any = { model, input, max_output_tokens: 1200, text: { format: { type: 'text' }, verbosity: 'medium' as const }, reasoning: { effort: 'low' as const }, tool_choice: 'none' as const, parallel_tool_calls: false as const }
      const jsonN = await responsesCreate(apiKey, payloadN)
      await writeDebugCapture('resume.strengths.nudge', { payload: payloadN, response: jsonN })
      content = extractOutputText(jsonN) || ''
      if (!content) {
        const payloadN2: any = { model, input, max_output_tokens: 1200, text: { format: { type: 'text' }, verbosity: 'medium' as const }, reasoning: { effort: 'minimal' as const }, tool_choice: 'none' as const, parallel_tool_calls: false as const }
        const jsonN2 = await responsesCreate(apiKey, payloadN2)
        await writeDebugCapture('resume.strengths.nudge.low', { payload: payloadN2, response: jsonN2 })
        content = extractOutputText(jsonN2) || ''
      }
    }
    const extract = (s:string)=>{
      const trimmed = s.trim()
      const fence = trimmed.match(/```json\s*([\s\S]*?)```/i)
      const text = fence ? fence[1].trim() : trimmed
      try { const arr = JSON.parse(text); if (Array.isArray(arr)) return arr } catch{}
      return [] as any[]
    }
    const arr = extract(content)
    const sanitize = (s:string)=> s.replace(/[—–−]/g,'-').replace(/\s+/g,' ').trim()
    const out: { icon: string; title: string; description: string }[] = []
    for (let i=0;i<themes.length;i++) {
      const t = themes[i]
      const obj = (arr[i] || {})
      let title = sanitize(String(obj.title || ''))
      let desc = sanitize(String(obj.description || ''))
      if (!title) title = (lang==='da') ? 'Struktureret problemløsning' : 'Structured problem solving'
      if (!desc) desc = (lang==='da') ? 'Kort, resultatorienteret sætning om temaet.' : 'Concise, outcome-focused sentence within the theme.'
      desc = desc.slice(0, maxDesc)
      out.push({ icon: t.icon, title, description: desc })
    }
    return out
  }
  let content = ''
  if (isGpt5(model)) {
    const input = [
      { role: 'system', content: [{ type: 'input_text', text: sys }] },
      { role: 'user', content: [{ type: 'input_text', text: user }] },
    ]
    const payload = { model, input, max_output_tokens: 1000, text: { verbosity: 'medium' as const } }
    const json = await responsesCreate(apiKey, payload)
    content = extractOutputText(json) || ''
  } else {
    const body = JSON.stringify({ model, messages: [ { role:'system', content: sys }, { role:'user', content: user } ], temperature: 0.35 })
    let resp = await fetch('https://api.openai.com/v1/chat/completions', { method:'POST', headers, body })
    if (!resp.ok) {
      const text = await resp.text()
      if (String(text).toLowerCase().includes('model') || resp.status === 404 || resp.status === 400) {
        model = 'gpt-4o'
        const body2 = JSON.stringify({ model, messages: [ { role:'system', content: sys }, { role:'user', content: user } ], temperature: 0.35 })
        resp = await fetch('https://api.openai.com/v1/chat/completions', { method:'POST', headers, body: body2 })
      }
      if (!resp.ok) {
        const text2 = await resp.text()
        throw new Error(`OpenAI error ${resp.status}: ${text2}`)
      }
    }
    const json = await resp.json()
    content = json?.choices?.[0]?.message?.content || ''
  }
  const extract = (s:string)=>{
    const trimmed = s.trim()
    const fence = trimmed.match(/```json\s*([\s\S]*?)```/i)
    const text = fence ? fence[1].trim() : trimmed
    try { const arr = JSON.parse(text); if (Array.isArray(arr)) return arr } catch{}
    return [] as any[]
  }
  const arr = extract(content)
  const sanitize = (s:string)=> s.replace(/[—–−]/g,'-').replace(/\s+/g,' ').trim()
  const out: { icon: string; title: string; description: string }[] = []
  for (let i=0;i<themes.length;i++) {
    const t = themes[i]
    const obj = (arr[i] || {})
    let title = sanitize(String(obj.title || ''))
    let desc = sanitize(String(obj.description || ''))
    if (!title) title = (lang==='da') ? 'Struktureret problemløsning' : 'Structured problem solving'
    if (!desc) desc = (lang==='da') ? 'Kort, resultatorienteret sætning om temaet.' : 'Concise, outcome-focused sentence within the theme.'
    desc = desc.slice(0, maxDesc)
    out.push({ icon: t.icon, title, description: desc })
  }
  return out
}
  
