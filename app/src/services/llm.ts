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

import { listFiles, searchLibrary, readFile, parseYaml } from './tauri'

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

export async function suggestPlanWithChatGPT(params: {
  apiKey: string
  systemPrompt: string
  userPrompt: string
  model?: string
  onToolCall?: (entry: { name: string; args: any }) => void
}): Promise<{ text: string; chat: ChatMessage[]; retrievalLog: any[]; modelUsed: string }> {
  const { apiKey, systemPrompt, userPrompt, onToolCall } = params
  let model = params.model || 'gpt-5'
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

  async function openaiRoundtrip(messages: ChatMessage[]) {
    const body = JSON.stringify({ model, messages, tools, tool_choice: 'auto', temperature: 0.8 })
    let resp = await fetch('https://api.openai.com/v1/chat/completions', { method:'POST', headers, body })
    if (!resp.ok) {
      const text = await resp.text()
      if (String(text).toLowerCase().includes('model') || resp.status === 404 || resp.status === 400) {
        model = 'gpt-4o'
        const body2 = JSON.stringify({ model, messages, tools, tool_choice: 'auto', temperature: 0.8 })
        resp = await fetch('https://api.openai.com/v1/chat/completions', { method:'POST', headers, body: body2 })
      }
      if (!resp.ok) {
        const text2 = await resp.text()
        throw new Error(`OpenAI error ${resp.status}: ${text2}`)
      }
    }
    const json = await resp.json()
    const choice = json.choices?.[0]
    const out: ChatMessage = { role: choice.message.role, content: choice.message.content, tool_calls: choice.message.tool_calls }
    return out
  }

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
}): Promise<string> {
  const { apiKey, instruction } = params
  let model = params.model || 'gpt-5'
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` }
  const sys = `You are a precise editor. Apply the user's small request with the lightest possible touch.`
  const claims = Array.isArray(params.claims) ? params.claims : []
  const claimsBlock = claims.length > 0 ? `- Preserve only these claims (no new facts):\n${JSON.stringify(claims, null, 2)}` : ''
  const user = `Edit the draft minimally to satisfy this request:
"""
${instruction}
"""

Constraints:
- Preserve existing content and structure as much as possible.
- Do not add new facts. Only rephrase or insert short bridging language where necessary.
- Enforce claim.tense exactly; do not change tenses.
- Do not change the signature or the portfolio footer line(s).
- Keep URLs out of paragraphs per policy.
${claimsBlock}

Draft:
"""
${params.draft}
"""
Return only the rewritten draft.`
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
  const content = json.choices?.[0]?.message?.content
  if (!content) throw new Error('No content returned when refining draft')
  return content
}

export async function buildClaimsWithChatGPT(params: {
  apiKey: string
  systemPrompt: string
  userPrompt: string
  model?: string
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
  const body = JSON.stringify({ model, messages, temperature: 0.4 })
  let resp = await fetch('https://api.openai.com/v1/chat/completions', { method: 'POST', headers, body })
  if (!resp.ok) {
    const text = await resp.text()
    if (String(text).toLowerCase().includes('model') || resp.status === 404 || resp.status === 400) {
      model = 'gpt-4o'
      const body2 = JSON.stringify({ model, messages, temperature: 0.4 })
      resp = await fetch('https://api.openai.com/v1/chat/completions', { method: 'POST', headers, body: body2 })
    }
    if (!resp.ok) {
      const text2 = await resp.text()
      throw new Error(`OpenAI error ${resp.status}: ${text2}`)
    }
  }
  const json = await resp.json()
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

export async function composeWithChatGPT(params: {
  apiKey: string
  systemPrompt: string
  userPrompt: string
  strictMode: boolean
  model?: string
  onToolCall?: (entry: { name: string; args: any }) => void
}): Promise<{ result: ComposeResult; chat: ChatMessage[]; retrievalLog: any[]; modelUsed: string }> {
  const { apiKey, systemPrompt, userPrompt, strictMode, onToolCall } = params
  let model = params.model || 'gpt-5'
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

  const body = JSON.stringify({ model, messages: [ { role:'system', content: system }, { role:'user', content: user } ], temperature: 0.3 })
  async function roundtrip(payload: string) {
    let resp = await fetch('https://api.openai.com/v1/chat/completions', { method:'POST', headers, body: payload })
    if (!resp.ok) {
      const text = await resp.text()
      if (String(text).toLowerCase().includes('model') || resp.status === 404 || resp.status === 400) {
        model = 'gpt-4o'
        const body2 = JSON.stringify({ model, messages: [ { role:'system', content: system }, { role:'user', content: user } ], temperature: 0.3 })
        resp = await fetch('https://api.openai.com/v1/chat/completions', { method:'POST', headers, body: body2 })
      }
      if (!resp.ok) {
        const text2 = await resp.text()
        throw new Error(`OpenAI error ${resp.status}: ${text2}`)
      }
    }
    const json = await resp.json()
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

  const out = await roundtrip(body)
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
}): Promise<{ paragraphs: string[] }> {
  const { apiKey, lang, roles, exemplars } = params
  let model = params.model || 'gpt-5'
  const target = Math.min(Math.max(params.targetPerPara || 300, 180), 480)
  const max = Math.min(Math.max(params.maxPerPara || 360, target), 520)

  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` }

  const system = `You write resume Summaries (Traditional). Constraints:\n- Output exactly two paragraphs as JSON array of strings.\n- Each paragraph: 2–3 sentences, ${lang === 'da' ? 'Danish' : 'English'}.\n- Length per paragraph: aim ~${target} characters; do not exceed ${max}.\n- Resume-neutral: broad arc, not JD-specific; no brand names from JD.\n- Facts-only: derive from provided roles/skills; do not invent tools, employers, or metrics.\n- Perspective: first person (I/my). You may address the reader as “you” sparingly when directly addressing the employer; do NOT refer to me as “the candidate” or “this professional”.\n- No em dashes; avoid buzzwords; keep clear and outcome-oriented.\n- Novelty: do not copy sentences from exemplars or JD or cover-letter angle; paraphrase.`

  const angle = (params.angleText || '').replace(/\s+/g, ' ').slice(0, 400)
  const jd = (params.jdText || '').replace(/\s+/g, ' ').slice(0, 800)
  const rolesBlock = roles.map(r => `${r.title ? r.title + ' — ' : ''}${r.org || ''}${r.is_current ? ' (current)' : ''}`).filter(Boolean).join('; ')
  const skillsBlock = (params.topSkills || []).slice(0, 8).join(', ')
  const ex1 = exemplars[0] || ''
  const ex2 = exemplars[1] || ''
  const tgtCo = (params.targetCompany || '').trim()
  const tgtRole = (params.targetRole || '').trim()
  const user = `Cover-letter angle (do not copy):\n${angle}\n\nJD (for focus cues; do not copy):\n${jd}\n\nTarget company/role (mention one in the second paragraph's final sentence):\nCompany: ${tgtCo || '—'}\nRole: ${tgtRole || '—'}\n\nRoles timeline (source of truth):\n${rolesBlock}\n\nTop skills (source of truth):\n${skillsBlock}\n\nStyle exemplars (do not copy — emulate voice/shape/length only):\n[1] ${ex1}\n[2] ${ex2}\n\nReturn JSON array of two paragraphs (strings) that satisfy all constraints.`

  const body = JSON.stringify({ model, messages: [ { role:'system', content: system }, { role:'user', content: user } ], temperature: 0.4 })
  async function roundtrip(payload: string) {
    let resp = await fetch('https://api.openai.com/v1/chat/completions', { method:'POST', headers, body: payload })
    if (!resp.ok) {
      const text = await resp.text()
      if (String(text).toLowerCase().includes('model') || resp.status === 404 || resp.status === 400) {
        model = 'gpt-4o'
        const body2 = JSON.stringify({ model, messages: [ { role:'system', content: system }, { role:'user', content: user } ], temperature: 0.4 })
        resp = await fetch('https://api.openai.com/v1/chat/completions', { method:'POST', headers, body: body2 })
      }
      if (!resp.ok) {
        const text2 = await resp.text()
        throw new Error(`OpenAI error ${resp.status}: ${text2}`)
      }
    }
    const json = await resp.json()
    const content = json?.choices?.[0]?.message?.content || ''
    return content as string
  }

  const raw = await roundtrip(body)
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
  const content = json?.choices?.[0]?.message?.content || ''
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
  const content = json?.choices?.[0]?.message?.content || ''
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
  
