import { invoke } from '@tauri-apps/api/core'

export async function listFiles(dir?: string): Promise<string[]> {
  return invoke('list_files', { dir })
}

export async function readFile(path: string, start?: number, end?: number): Promise<string> {
  return invoke('read_file', { path, start, end })
}

export async function searchLibrary(query: string, globs?: string[]): Promise<{path:string,line:number,text:string}[]> {
  return invoke('search_library', { query, globs })
}

export async function parseYaml(path: string, keys?: string[]): Promise<any> {
  return invoke('parse_yaml', { path, keys })
}

export async function exportSession(params: { title: string; company: string; jd: string; notes?: string; coverLetterMd?: string; evidenceMap?: any; retrievalLog?: any; chatLines?: string[]; claims?: any[]; debug?: any; model?: {claims?: string; compose?: string} }): Promise<{folder:string; files:string[]}> {
  const { title, company, jd, notes, coverLetterMd, evidenceMap, retrievalLog, chatLines, claims, debug, model } = params
  const debugAug = debug ? { ...debug, model } : { model }
  return invoke('export_session', { args: { title, company, jd, notes, cover_letter_md: coverLetterMd, evidence_map_json: evidenceMap ? JSON.stringify(evidenceMap) : null, retrieval_log_json: retrievalLog ? JSON.stringify(retrievalLog) : null, chat_jsonl: chatLines ? chatLines.join('\n') : null, claims_json: claims ? JSON.stringify(claims) : null, debug_json: JSON.stringify(debugAug) } })
}

export async function revealInFinder(path: string): Promise<void> {
  return invoke('reveal_in_finder', { path })
}

export async function renderPdf(htmlPath: string): Promise<void> {
  return invoke('render_pdf', { htmlPath })
}

// Generic repo file IO (used for debug captures)
export async function writeRepoFile(path: string, content: string): Promise<void> {
  return invoke('write_repo_file', { path, content })
}

export async function readRepoFile(path: string): Promise<string> {
  return invoke('read_repo_file', { path })
}

// Backend HTTP proxies for OpenAI APIs (stabilize renderer fetch)
export async function openaiResponses(params: { apiKey: string; payload: any; tag?: string }): Promise<string> {
  const { apiKey, payload, tag } = params
  const payload_json = typeof payload === 'string' ? payload : JSON.stringify(payload)
  return invoke('openai_responses', { args: { api_key: apiKey, payload_json, tag: tag ?? null } })
}

export async function openaiChat(params: { apiKey: string; payload: any; tag?: string }): Promise<string> {
  const { apiKey, payload, tag } = params
  const payload_json = typeof payload === 'string' ? payload : JSON.stringify(payload)
  return invoke('openai_chat', { args: { api_key: apiKey, payload_json, tag: tag ?? null } })
}
