import { invoke } from '@tauri-apps/api/core'

export type HtmlVariant = 'modern'|'traditional'

export async function exportHtmlCoverLetter(args: {
  title: string
  company: string
  role: string
  variant: HtmlVariant
  lang: 'en'|'da'
  identity: {
    name: string
    tagline?: string
    location?: string
    phone_text?: string
    phone_href?: string
    email_text?: string
    email_href?: string
    portfolio_text?: string
    portfolio_href?: string
  }
  letterMd: string
  usedProject?: boolean
  overwrite?: boolean
}): Promise<{ folder: string; file: string }> {
  const { title, company, role, variant, lang, identity, letterMd, usedProject, overwrite } = args
  return invoke('export_html_cover_letter', { args: {
    title, company, role, variant, lang,
    name: identity.name,
    tagline: identity.tagline ?? null,
    location: identity.location ?? null,
    phone_text: identity.phone_text ?? null,
    phone_href: identity.phone_href ?? null,
    email_text: identity.email_text ?? null,
    email_href: identity.email_href ?? null,
    portfolio_text: identity.portfolio_text ?? null,
    portfolio_href: identity.portfolio_href ?? null,
    letter_md: letterMd,
    used_project: !!usedProject,
    overwrite: !!overwrite,
  } })
}

export async function exportHtmlResume(args: {
  title: string
  company: string
  role: string
  variant: HtmlVariant
  lang: 'en'|'da'
  cvLabel: string
  identity: {
    name: string
    tagline: string
    location?: string
    phone_text?: string
    phone_href?: string
    email_text?: string
    email_href?: string
    website_text?: string
    website_href?: string
    headshot?: string // Traditional only; relative to assets root
  }
  summary: string[]
  experience: { employer: string; title: string; period: string; description: string }[]
  education: { institution: string; period: string; description: string }[]
  skills: string[]
  strengths: { icon: string; title: string; description: string }[]
  overwrite?: boolean
  debug?: any
}): Promise<{ folder: string; file: string }> {
  const { title, company, role, variant, lang, cvLabel, identity, summary, experience, education, skills, strengths, overwrite, debug } = args
  return invoke('export_html_resume', { args: {
    title, company, role, variant, lang,
    cv_label: cvLabel,
    name: identity.name,
    tagline: identity.tagline,
    headshot: identity.headshot ?? null,
    contact: {
      phone_text: identity.phone_text ?? null,
      phone_href: identity.phone_href ?? null,
      email_text: identity.email_text ?? null,
      email_href: identity.email_href ?? null,
      website_text: identity.website_text ?? null,
      website_href: identity.website_href ?? null,
      location: identity.location ?? null,
    },
    summary,
    experience,
    education,
    skills,
    strengths,
    overwrite: !!overwrite,
    debug_json: debug ? JSON.stringify(debug) : null,
  } })
}
