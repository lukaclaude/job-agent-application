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

export async function composeWithChatGPT(params: {
  apiKey: string
  systemPrompt: string
  userPrompt: string
  strictMode: boolean
  onToolCall?: (entry: { name: string; args: any }) => void
}): Promise<{ result: ComposeResult; chat: ChatMessage[]; retrievalLog: any[] }> {
  const { apiKey, systemPrompt, userPrompt, strictMode, onToolCall } = params
  const model = 'gpt-4o-mini'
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
    const resp = await fetch('https://api.openai.com/v1/chat/completions', { method: 'POST', headers, body })
    if (!resp.ok) {
      const text = await resp.text()
      throw new Error(`OpenAI error ${resp.status}: ${text}`)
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
      try {
        parsed = JSON.parse(out.content)
      } catch (e) {
        throw new Error('Model did not return valid JSON. Please try again.')
      }
      msgs.push(out)
      return { result: parsed, chat: msgs, retrievalLog }
    }
    // If no content and no tools, try another round
    msgs.push(out)
  }
}
