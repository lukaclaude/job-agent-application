import { listFiles, parseYaml } from '@/services/tauri'

export type ProfileMemory = {
  roles: { org?: string; title?: string; start?: number; end?: number | 'present'; is_current: boolean }[]
  skills?: { id: string; name?: string; provenance: 'work'|'training'|'mixed' }[]
  allowed_tool_terms?: string[]
  style?: { danish_dash?: string }
  portfolio_site?: string
}

const TOOL_TERMS = ['seo','adwords','google ads','google analytics','analytics','linkbuilding','leadgenerering','facebook','instagram','youtube','tracking','tagging']

export async function buildProfileMemory(): Promise<ProfileMemory> {
  // Roles
  const expFiles = (await listFiles('experience')).filter(p => p.endsWith('.yaml'))
  const roles: ProfileMemory['roles'] = []
  const workText: string[] = []
  for (const file of expFiles) {
    const base = `experience/${file.split('/').pop()}`
    const data = await parseYaml(base)
    const org = data?.org as string | undefined
    const title = data?.title as string | undefined
    const p = data?.period as any | undefined
    const is_current = p && (p.end === 'present' || p.end_year === 'present') ? true : false
    const start = p?.start_year
    const end = is_current ? 'present' : (p?.end_year ?? undefined)
    roles.push({ org, title, start, end, is_current })
    const bullets = Array.isArray(data?.bullets) ? data.bullets as any[] : []
    for (const b of bullets) { if (b?.text) workText.push(String(b.text)) }
  }

  // Skills (optional provenance sketch from skills.yaml)
  const skills: ProfileMemory['skills'] = []
  try {
    const s = await parseYaml('skills/skills.yaml')
    if (Array.isArray(s?.skills)) {
      for (const sk of s.skills) {
        if (sk?.id) skills.push({ id: sk.id, name: sk?.name_en, provenance: 'mixed' })
      }
    }
  } catch {}

  // Allowed tool terms from work evidence
  const joined = workText.join(' ').toLowerCase()
  const allowed_tool_terms = TOOL_TERMS.filter(t => joined.includes(t))

  // Style pointers
  let danish_dash: string | undefined
  try {
    const style = await parseYaml('writing/style.yaml')
    danish_dash = style?.typography_preferences?.danish_dash
  } catch {}

  // Portfolio site from identity
  let portfolio_site: string | undefined
  try {
    const idy = await parseYaml('identity/identity.yaml')
    portfolio_site = idy?.portfolio?.website
  } catch {}

  return { roles, skills, allowed_tool_terms, style: { danish_dash }, portfolio_site }
}
