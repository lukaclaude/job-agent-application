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

