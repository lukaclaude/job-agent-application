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

export async function exportSession(params: { title: string; company: string; jd: string; notes?: string; coverLetterMd?: string; evidenceMap?: any; retrievalLog?: any; chatLines?: string[] }): Promise<{folder:string; files:string[]}> {
  const { title, company, jd, notes, coverLetterMd, evidenceMap, retrievalLog, chatLines } = params
  return invoke('export_session', { args: { title, company, jd, notes, cover_letter_md: coverLetterMd, evidence_map_json: evidenceMap ? JSON.stringify(evidenceMap) : null, retrieval_log_json: retrievalLog ? JSON.stringify(retrievalLog) : null, chat_jsonl: chatLines ? chatLines.join('\n') : null } })
}
