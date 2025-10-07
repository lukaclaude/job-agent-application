import { useEffect, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { revealInFinder, renderPdf } from '@/services/tauri'

type Session = { folder: string; path: string; cover_letter: string[]; resume: string[] }

const LINK_STYLE = 'color: var(--accent-color, var(--accent, #1b6dff)); text-decoration: underline; text-decoration-color: var(--accent-color, var(--accent, #1b6dff));'

export default function History() {
  const [sessions, setSessions] = useState<Session[]>([])
  const [selected, setSelected] = useState<Session|null>(null)
  const [selectedFile, setSelectedFile] = useState<string>('')
  const [html, setHtml] = useState<string>('')
  const [tab, setTab] = useState<'rendered'|'source'>('rendered')
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const [busy, setBusy] = useState(false)
  const [fitWidth, setFitWidth] = useState(true)
  const [zoom, setZoom] = useState(1)
  const [sidebarWidth, setSidebarWidth] = useState(320)
  const [viewerWidth, setViewerWidth] = useState<number | null>(null) // null = fill
  const viewerWrapRef = useRef<HTMLDivElement>(null)
  const dragState = useRef<{ kind: 'sidebar'|'viewer'|null; startX: number; startVal: number }>({ kind: null, startX: 0, startVal: 0 })
  const [search, setSearch] = useState('')
  const [linkDialogOpen, setLinkDialogOpen] = useState(false)
  const [linkUrlInput, setLinkUrlInput] = useState('https://')
  const lastSelectionRef = useRef<Range | null>(null)
  const linkContextRef = useRef<{ range: Range; existingAnchor: HTMLAnchorElement | null; anchorStart: HTMLAnchorElement | null; anchorEnd: HTMLAnchorElement | null; collapsed: boolean } | null>(null)
  const linkInputRef = useRef<HTMLInputElement | null>(null)

  // Load persisted layout on mount
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('history.layout') || '{}')
      if (typeof saved.sidebarWidth === 'number') setSidebarWidth(saved.sidebarWidth)
      if (typeof saved.viewerWidth === 'number') setViewerWidth(saved.viewerWidth)
      if (typeof saved.fitWidth === 'boolean') setFitWidth(saved.fitWidth)
      if (typeof saved.zoom === 'number') setZoom(saved.zoom)
    } catch {}
  }, [])
  // Persist layout when it changes
  useEffect(() => {
    const payload = { sidebarWidth, viewerWidth, fitWidth, zoom }
    try { localStorage.setItem('history.layout', JSON.stringify(payload)) } catch {}
  }, [sidebarWidth, viewerWidth, fitWidth, zoom])

  useEffect(() => { (async()=>{
    try {
      const list = await invoke('list_sessions') as any[]
      setSessions(list as Session[])
    } catch (e) { console.error('list_sessions', e) }
  })() }, [])

  async function openFile(file: string) {
    try {
      setSelectedFile(file)
      setLinkDialogOpen(false)
      linkContextRef.current = null
      lastSelectionRef.current = null
      const content = await invoke('read_repo_file', { path: file }) as string
      // Inline critical CSS for preview and add base href so assets resolve
      const inlined = await inlineAssets(file, content)
      const withBase = injectBase(file, inlined)
      setHtml(withBase)
      setTab('rendered')
    } catch (e) { alert(String(e)) }
  }

  function isCoverLetter(file: string) { return /export\/cover-letter\/.+\.html$/i.test(file) }
  function isResume(file: string) { return /export\/resume\/.+\.html$/i.test(file) }

  // Enable safe inline edits in the iframe and apply responsive scaling
  useEffect(() => {
    if (tab !== 'rendered' || !selectedFile || !html) return
    const iframe = iframeRef.current
    if (!iframe) return
    const doc = iframe.contentDocument
    if (!doc) return
    // Apply editable regions and scaling
    const apply = async () => {
      const d = iframe.contentDocument!
      try {
        const sheet = d.querySelector<HTMLElement>('.sheet')
        const cont = viewerWrapRef.current || iframe
        if (sheet && cont) {
          const rect0 = sheet.getBoundingClientRect()
          const containerW = Math.max(100, cont.clientWidth - 16)
          let scale = fitWidth ? (containerW / Math.max(1, rect0.width)) : zoom
          scale = Math.max(0.5, Math.min(1.5, scale))
          ;(d.body as any).style.zoom = String(scale)
          const baseH = sheet.scrollHeight || sheet.clientHeight || rect0.height
          const scaledH = Math.ceil(baseH * scale + 24)
          iframe.style.height = `${Math.max(scaledH, Math.floor(window.innerHeight * 0.85))}px`
        }
      } catch {}
      const markEditable = (nodes: NodeListOf<HTMLElement>) => {
        nodes.forEach(el => { el.contentEditable = 'true'; el.style.outline = '1px dashed #55aaff' })
      }
      if (isCoverLetter(selectedFile)) {
        const bodyModern = d.querySelector<HTMLElement>('.letter-body')
        const bodyTraditional = d.querySelector<HTMLElement>('.letter-content')
        const target = bodyModern || bodyTraditional
        if (target) { target.contentEditable = 'true'; target.style.outline = '1px dashed #55aaff' }
        // Tagline (both templates): modern uses .sender-tagline; traditional uses .tagline
        markEditable(d.querySelectorAll('.sender-tagline, .tagline'))
      } else if (isResume(selectedFile)) {
        // Modern resume
        markEditable(d.querySelectorAll('.summary p'))
        markEditable(d.querySelectorAll('.timeline .description'))
        markEditable(d.querySelectorAll('.strengths-list .strength-item div'))
        markEditable(d.querySelectorAll('.technical-skills .skills-list li, .technical-skills .skill-item, .technical-skills .skill-name'))
        // Traditional resume: sidebar paragraphs (summary), sidebar skills list items, and strengths bullets
        markEditable(d.querySelectorAll('.sidebar p'))
        markEditable(d.querySelectorAll('.sidebar .bullet-list li'))
        markEditable(d.querySelectorAll('.sidebar li.tight'))
        // Main-column role descriptions
        markEditable(d.querySelectorAll('.role .desc'))
        // Tagline (both resume templates)
        markEditable(d.querySelectorAll('.tagline'))
      }

      // Preview-only: inline images so they render in srcDoc (reverted on save)
      try {
        const baseDir = selectedFile.substring(0, selectedFile.lastIndexOf('/') + 1)
        const imgs = Array.from(d.querySelectorAll('img')) as HTMLImageElement[]
        for (const img of imgs) {
          const src = img.getAttribute('src') || ''
          if (!src || src.startsWith('http') || src.startsWith('data:') || img.dataset.originSrc) continue
          let rel = src.startsWith('/') ? src.slice(1) : src
          const abs = resolvePath(baseDir, rel)
          const lower = abs.toLowerCase()
          try {
            let dataUri = ''
            if (lower.endsWith('.svg')) {
              const svgText = await invoke('read_repo_file', { path: abs }) as string
              dataUri = 'data:image/svg+xml,' + encodeURIComponent(svgText)
            } else {
              const b64 = await invoke('read_repo_file_base64', { path: abs }) as string
              const mime = lower.endsWith('.png') ? 'image/png' : (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) ? 'image/jpeg' : lower.endsWith('.gif') ? 'image/gif' : 'application/octet-stream'
              dataUri = `data:${mime};base64,${b64}`
            }
            img.dataset.originSrc = src
            img.setAttribute('src', dataUri)
          } catch {}
        }
      } catch {}
    }
    const handleSelection = () => {
      try {
        const sel = iframe.contentWindow?.getSelection()
        if (sel && sel.rangeCount > 0) {
          const r = sel.getRangeAt(0)
          lastSelectionRef.current = r.collapsed ? lastSelectionRef.current : r.cloneRange()
        }
      } catch {}
    }
    iframe.onload = () => { apply(); handleSelection() }
    setTimeout(() => { try { apply(); handleSelection() } catch {} }, 0)
    const onResize = () => { try { apply() } catch {} }
    window.addEventListener('resize', onResize)
    doc.addEventListener('selectionchange', handleSelection)
    return () => {
      window.removeEventListener('resize', onResize)
      doc.removeEventListener('selectionchange', handleSelection)
    }
  }, [tab, selectedFile, html, fitWidth, zoom])

  async function saveNow() {
    if (!selectedFile) return
    try {
      setBusy(true)
      let content = html
      if (tab === 'rendered' && iframeRef.current?.contentDocument) {
        const d = iframeRef.current.contentDocument
        // Remove preview-only edit affordances (contenteditable + dashed outlines)
        try {
          d?.querySelectorAll('[contenteditable]')?.forEach(el => {
            ;(el as HTMLElement).removeAttribute('contenteditable')
            ;(el as HTMLElement).style.outline = ''
            const st = (el as HTMLElement).getAttribute('style') || ''
            if (st.trim() === '') { (el as HTMLElement).removeAttribute('style') }
          })
        } catch {}
        // Remove preview zoom from body if present
        try {
          (d.body as HTMLElement).style.removeProperty('zoom')
          const bs = (d.body as HTMLElement).getAttribute('style') || ''
          if (bs.trim() === '') { (d.body as HTMLElement).removeAttribute('style') }
        } catch {}
        // Revert preview-only inlined images
        try {
          d?.querySelectorAll('img[data-origin-src]')?.forEach(el => {
            const orig = (el as HTMLImageElement).dataset.originSrc
            if (orig) { (el as HTMLImageElement).setAttribute('src', orig); (el as HTMLImageElement).removeAttribute('data-origin-src') }
          })
        } catch {}
        content = d!.documentElement.outerHTML
      }
      // strip preview-only injections (base + inlined preview styles)
      content = content.replace(/<base[^>]*>/ig, '')
      content = content.replace(/<style[^>]*data-inlined-preview=["']true["'][^>]*>[\s\S]*?<\/style>/ig, '')
      // ensure DOCTYPE present for consistent print layout
      if (!/^<!doctype\s+html/i.test(content)) {
        content = '<!doctype html>\n' + content
      }
      await invoke('write_repo_file', { path: selectedFile, content })
      alert('Saved changes to HTML')
    } catch (e) { alert(String(e)) } finally { setBusy(false) }
  }

  async function pdfNow() {
    if (!selectedFile) return
    try {
      setBusy(true)
      // Ensure sanitized HTML on disk before printing to PDF
      await saveNow()
      await renderPdf(selectedFile)
      alert('Saved PDF next to HTML')
    } catch (e:any) { alert('PDF failed: ' + (e?.message||e)) } finally { setBusy(false) }
  }

  // saveDebug removed per request

  const srcDoc = html

  const anchorFromNode = (node: Node | null): HTMLAnchorElement | null => {
    if (!node) return null
    if (node.nodeType === Node.ELEMENT_NODE) {
      return (node as Element).closest('a') as HTMLAnchorElement | null
    }
    return node.parentElement ? node.parentElement.closest('a') : null
  }

  const applyAccentStyle = (el: HTMLAnchorElement) => {
    const prev = el.getAttribute('style') || ''
    const styles = prev.split(';').map(s => s.trim()).filter(Boolean)
    const filtered = styles.filter(s => !/^color:/i.test(s) && !/^text-decoration:/i.test(s))
    filtered.push(LINK_STYLE)
    el.setAttribute('style', filtered.join('; '))
  }

  function closeLinkDialog() {
    setLinkDialogOpen(false)
    setLinkUrlInput('https://')
    linkContextRef.current = null
  }

  function normalizeUrl(raw: string) {
    let url = raw.trim()
    if (!url) return ''
    if (!/^[a-zA-Z][a-zA-Z0-9+\-.]*:/.test(url)) {
      url = `https://${url}`
    }
    return url
  }

  function promptForLink() {
    if (tab !== 'rendered') {
      alert('Switch to the rendered view to add a link.')
      return
    }
    const iframe = iframeRef.current
    const doc = iframe?.contentDocument
    const win = iframe?.contentWindow
    if (!iframe || !doc || !win) {
      alert('Preview not ready yet. Try again in a moment.')
      return
    }
    win.focus()
    const selection = win.getSelection()
    if (!selection) {
      alert('Unable to access the current selection.')
      return
    }
    if (!selection.rangeCount || selection.isCollapsed) {
      const stored = lastSelectionRef.current
      if (stored) {
        try {
          selection.removeAllRanges()
          selection.addRange(stored.cloneRange())
        } catch {}
      }
    }
    if (!selection.rangeCount) {
      alert('Select the text you want to turn into a link first.')
      return
    }
    const range = selection.getRangeAt(0)
    const anchorStart = anchorFromNode(range.startContainer)
    const anchorEnd = anchorFromNode(range.endContainer)
    const primaryAnchor = anchorFromNode(selection.anchorNode) || anchorFromNode(selection.focusNode) || anchorStart
    const sameAnchor = anchorStart && anchorStart === anchorEnd ? anchorStart : null
    const existingAnchor: HTMLAnchorElement | null = (sameAnchor || primaryAnchor || null)
    if (range.collapsed && !existingAnchor) {
      alert('Select the text you want to turn into a link first.')
      return
    }
    linkContextRef.current = {
      range: range.cloneRange(),
      existingAnchor,
      anchorStart: anchorStart || null,
      anchorEnd: anchorEnd || null,
      collapsed: range.collapsed,
    }
    lastSelectionRef.current = range.cloneRange()
    setLinkUrlInput(existingAnchor?.getAttribute('href') || 'https://')
    setLinkDialogOpen(true)
    setTimeout(() => {
      if (linkInputRef.current) {
        linkInputRef.current.focus()
        linkInputRef.current.select()
      }
    }, 16)
  }

  function confirmLink(e?: { preventDefault(): void }) {
    e?.preventDefault()
    const ctx = linkContextRef.current
    const iframe = iframeRef.current
    const doc = iframe?.contentDocument
    const win = iframe?.contentWindow
    if (!ctx || !iframe || !doc || !win) {
      closeLinkDialog()
      return
    }
    const normalized = normalizeUrl(linkUrlInput)
    if (!normalized) {
      alert('Enter a link URL.')
      return
    }
    const selection = win.getSelection()
    try {
      selection?.removeAllRanges()
      selection?.addRange(ctx.range.cloneRange())
    } catch {}
    const workingRange = ctx.range.cloneRange()
    const existing = ctx.existingAnchor && doc.contains(ctx.existingAnchor) ? ctx.existingAnchor : null
    const anchorStart = ctx.anchorStart && doc.contains(ctx.anchorStart) ? ctx.anchorStart : anchorFromNode(workingRange.startContainer)
    const anchorEnd = ctx.anchorEnd && doc.contains(ctx.anchorEnd) ? ctx.anchorEnd : anchorFromNode(workingRange.endContainer)
    const sameAnchor = existing && anchorStart && anchorStart === anchorEnd && existing === anchorStart
    if (existing && (ctx.collapsed || sameAnchor)) {
      existing.setAttribute('href', normalized)
      applyAccentStyle(existing)
      if (selection) {
        selection.removeAllRanges()
        const newRange = doc.createRange()
        newRange.selectNodeContents(existing)
        selection.addRange(newRange)
        lastSelectionRef.current = newRange.cloneRange()
      }
      closeLinkDialog()
      return
    }
    if (workingRange.collapsed) {
      closeLinkDialog()
      return
    }
    const fragment = workingRange.extractContents()
    if (!fragment.textContent?.trim()) {
      workingRange.insertNode(fragment)
      closeLinkDialog()
      return
    }
    const linkEl = doc.createElement('a')
    linkEl.setAttribute('href', normalized)
    linkEl.appendChild(fragment)
    applyAccentStyle(linkEl)
    workingRange.insertNode(linkEl)
    if (selection) {
      selection.removeAllRanges()
      const newRange = doc.createRange()
      newRange.selectNodeContents(linkEl)
      selection.addRange(newRange)
      lastSelectionRef.current = newRange.cloneRange()
    }
    closeLinkDialog()
  }

  function cancelLink() {
    closeLinkDialog()
  }

  function resolvePath(baseDir: string, rel: string): string {
    try { const u = new URL(rel, 'file://' + (baseDir.endsWith('/')?baseDir:baseDir+'/')); return decodeURI(u.pathname) } catch { return baseDir + rel }
  }

  function escReg(s: string) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') }

  async function inlineAssets(filePath: string, htmlText: string): Promise<string> {
    try {
      const baseDir = filePath.substring(0, filePath.lastIndexOf('/') + 1)
      let result = htmlText
      // Inline CSS links first
      const cssRe = /<link[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*>/ig
      let m: RegExpExecArray | null
      while ((m = cssRe.exec(result)) !== null) {
        const tag = m[0]
        let href = m[1]
        if (!href.startsWith('http')) {
          if (href.startsWith('/')) href = href.slice(1)
          const abs = resolvePath(baseDir, href)
          try {
            const css = await invoke('read_repo_file', { path: abs }) as string
            const styleTag = `${tag}\n<style data-inlined-preview="true">\n${css}\n</style>`
            result = result.replace(tag, styleTag)
          } catch {}
        }
      }
      // Skip image inlining to avoid bloating saves; base href handles them
      return result
    } catch {
      return htmlText
    }
  }

  function injectBase(filePath: string, htmlText: string): string {
    try {
      const dir = filePath.substring(0, filePath.lastIndexOf('/') + 1)
      const base = `<base href="file://${dir}">`
      // Remove any existing base tags
      let result = htmlText.replace(/<base[^>]*>/ig, '')
      // If there is a <head>, insert right after it; otherwise create one
      if (/<head[^>]*>/i.test(result)) {
        result = result.replace(/<head([^>]*)>/i, (m, attrs) => `<head${attrs}>\n${base}`)
      } else if (/<html[^>]*>/i.test(result)) {
        result = result.replace(/<html([^>]*)>/i, (m, attrs) => `<html${attrs}><head>${base}</head>`)
      } else {
        // No html/head wrapper; prepend a minimal head
        result = `<!doctype html><head>${base}</head>${result}`
      }
      return result
    } catch {
      return htmlText
    }
  }

  function startDrag(kind:'sidebar'|'viewer', e: any) {
    const startVal = kind === 'sidebar' ? sidebarWidth : (viewerWidth ?? (viewerWrapRef.current?.clientWidth || 0))
    dragState.current = { kind, startX: e.clientX, startVal }
    window.addEventListener('mousemove', onDrag)
    window.addEventListener('mouseup', endDrag)
    e.preventDefault()
  }
  function onDrag(e: any) {
    const st = dragState.current
    if (!st.kind) return
    const dx = e.clientX - st.startX
    if (st.kind === 'sidebar') {
      const next = Math.max(220, Math.min(720, st.startVal + dx))
      setSidebarWidth(next)
    } else {
      const next = Math.max(420, Math.min(1800, st.startVal + dx))
      setViewerWidth(next)
      setFitWidth(true)
    }
  }
  function endDrag() {
    dragState.current.kind = null
    window.removeEventListener('mousemove', onDrag)
    window.removeEventListener('mouseup', endDrag)
  }

  return (
    <>
      {linkDialogOpen && (
        <div
          style={{
            position:'fixed', inset:0, zIndex:2000,
            display:'flex', alignItems:'center', justifyContent:'center',
            background:'rgba(15,18,20,0.55)'
          }}
          onMouseDown={cancelLink}
        >
          <div
            style={{
              background:'#141517', color:'#e6edf3',
              border:'1px solid #2a2f35', borderRadius:8,
              padding:16, minWidth:320, maxWidth:'90%'
            }}
            onMouseDown={e=> e.stopPropagation()}
          >
            <div style={{fontWeight:600, marginBottom:8}}>Add Link</div>
            <form onSubmit={confirmLink} style={{display:'flex', flexDirection:'column', gap:12}}>
              <input
                ref={linkInputRef}
                value={linkUrlInput}
                onChange={e=> setLinkUrlInput(e.target.value)}
                onKeyDown={e=> {
                  if (e.key === 'Escape') { e.preventDefault(); cancelLink() }
                }}
                placeholder="https://example.com"
                style={{
                  background:'#0f1214', color:'#e6edf3',
                  border:'1px solid #2a2f35', borderRadius:6,
                  padding:'6px 8px'
                }}
              />
              <div style={{display:'flex', justifyContent:'flex-end', gap:8}}>
                <button type="button" onClick={cancelLink} style={{background:'#22272e', color:'#e6edf3', border:'1px solid #3a3f45', borderRadius:6, padding:'6px 10px'}}>Cancel</button>
                <button type="submit" style={{background:'#238636', color:'#fff', border:'none', borderRadius:6, padding:'6px 12px'}}>Apply</button>
              </div>
            </form>
          </div>
        </div>
      )}
      <div className="history" style={{display:'grid', gridTemplateColumns: `${sidebarWidth}px 8px 1fr`, gap:12}}>
      <div className="left" style={{minWidth:0, gridColumn:'1'}}>
        <div style={{display:'flex', alignItems:'center', justifyContent:'space-between', gap:8}}>
          <h3 style={{margin:0}}>History</h3>
          <input
            placeholder="Search…"
            value={search}
            onChange={e=> setSearch(e.target.value)}
            style={{flex:'0 0 160px', padding:'6px 8px', borderRadius:6, border:'1px solid #2a2f35', background:'#0f1214', color:'#e8e8e8'}}
          />
        </div>
        <div style={{maxHeight: '75vh', overflow:'auto', border:'1px solid #2a2f35', borderRadius:6, padding:6, marginTop:8}}>
          {(sessions||[]).filter(s => {
            if (!search.trim()) return true
            const date = (s as any).date || ''
            const title = (s as any).title || ''
            const company = (s as any).company || ''
            const hay = [s.folder, date, title, company].join(' ').toLowerCase()
            return hay.includes(search.toLowerCase())
          }).map(s => {
            const date = (s as any).date || ''
            const title = (s as any).title || ''
            const company = (s as any).company || ''
            const header = company && title ? `${company} — ${title}` : s.folder.replace(/-\d{4}-\d{2}-\d{2}$/, '')
            return (
            <div key={s.path} style={{marginBottom:10, padding:8, border:'1px solid #2a2f35', borderRadius:6, background:'#0f1214'}}>
              <div style={{display:'flex', justifyContent:'space-between', alignItems:'baseline'}}>
                <div style={{fontWeight:700, overflow:'hidden', whiteSpace:'nowrap', textOverflow:'ellipsis', maxWidth:220}} title={header}>{header}</div>
                <div style={{fontSize:12, opacity:.7}}>{date}</div>
              </div>
              <div style={{display:'flex', alignItems:'center', gap:8, marginTop:2}}>
                <div style={{fontSize:12, opacity:.85}}>{s.cover_letter.length} cover • {s.resume.length} resume</div>
                <button style={{marginLeft:'auto'}} onClick={()=> revealInFinder(s.path)} title="Show session in Finder">Show in Finder</button>
              </div>
              <div style={{marginTop:6}}>
                {s.cover_letter.map(f => (
                  <div key={f} style={{fontSize:12, cursor:'pointer', padding:'2px 0'}} onDoubleClick={()=>{ setSelected(s); openFile(f) }} onClick={()=> setSelected(s)}>
                    📄 Cover — <span style={{opacity:.8}}>{f.split('/').pop()}</span>
                  </div>
                ))}
                {s.resume.map(f => (
                  <div key={f} style={{fontSize:12, cursor:'pointer', padding:'2px 0'}} onDoubleClick={()=>{ setSelected(s); openFile(f) }} onClick={()=> setSelected(s)}>
                    📄 Resume — <span style={{opacity:.8}}>{f.split('/').pop()}</span>
                  </div>
                ))}
              </div>
            </div>
          )})}
        </div>
      </div>

      {/* Sidebar resizer */}
      <div style={{gridColumn:'2', cursor:'col-resize', userSelect:'none', position:'relative'}} onMouseDown={e=> startDrag('sidebar', e)} title="Resize sidebar">
        <div style={{width:8, height:'100%', background:'linear-gradient(90deg, transparent, #2a2f35, transparent)'}} />
        <div style={{position:'absolute', top:'50%', left:'50%', transform:'translate(-50%,-50%)', color:'#6b7280', fontSize:16, lineHeight:1}} aria-hidden>⋮⋮</div>
      </div>

      <div className="right" style={{minWidth:0, gridColumn:'3'}}>
        <h3>Editor</h3>
        {!selectedFile && <div>Select a file to edit from the left.</div>}
        {selectedFile && (
          <>
            <div style={{display:'flex', gap:8, marginBottom:8, alignItems:'center'}}>
              <button onClick={()=> setTab('rendered')} aria-pressed={tab==='rendered'}>Rendered</button>
              <button onClick={()=> setTab('source')} aria-pressed={tab==='source'}>Source</button>
              {tab==='rendered' && (
                <div style={{display:'flex', alignItems:'center', gap:8, marginLeft:12}}>
                  <label style={{display:'flex', alignItems:'center', gap:6}}>
                    <input type="checkbox" checked={fitWidth} onChange={e=> setFitWidth(e.target.checked)} /> Fit width
                  </label>
                  {!fitWidth && (
                    <>
                      <span style={{opacity:.7, fontSize:12}}>Zoom</span>
                      <input type="range" min={50} max={150} step={5} value={Math.round(zoom*100)} onChange={e=> setZoom(Number(e.target.value)/100)} />
                      <span style={{width:34, textAlign:'right', fontSize:12}}>{Math.round(zoom*100)}%</span>
                    </>
                  )}
                </div>
              )}
              <div style={{marginLeft:'auto', display:'flex', gap:8}}>
                <button onMouseDown={e=> e.preventDefault()} onClick={promptForLink} disabled={busy || tab!=='rendered' || linkDialogOpen} title="Add hyperlink to selected text">Add Link</button>
                <button onClick={saveNow} disabled={busy}>Save</button>
                {/* Debug copy removed per request */}
                <button onClick={()=> revealInFinder(selectedFile)} disabled={busy}>Open in Finder</button>
                <button onClick={pdfNow} disabled={busy}>Render as PDF</button>
              </div>
            </div>
            {tab==='rendered' ? (
              <div ref={viewerWrapRef} style={{position:'relative', width: viewerWidth ? `${viewerWidth}px` : '100%', maxWidth:'100%'}}>
                <iframe ref={iframeRef} style={{width:'100%', height:'75vh', background:'#fff'}} srcDoc={srcDoc} />
                <div onMouseDown={e=> startDrag('viewer', e)} title="Resize viewer" style={{position:'absolute', top:0, right:0, width:8, height:'100%', cursor:'col-resize', userSelect:'none', background:'linear-gradient(90deg, transparent, rgba(42,47,53,.6), transparent)'}}>
                  <div style={{position:'absolute', top:'50%', right:2, transform:'translateY(-50%)', color:'#6b7280', fontSize:16, lineHeight:1}} aria-hidden>⋮⋮</div>
                </div>
              </div>
            ) : (
              <textarea value={html} onChange={e=> setHtml(e.target.value)} style={{width:'100%', height:'75vh'}} />
            )}
          </>
        )}
      </div>
      </div>
    </>
  )
}
