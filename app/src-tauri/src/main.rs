#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use anyhow::{anyhow, Result};
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use walkdir::WalkDir;
use pulldown_cmark::{html, Options, Parser};
use ammonia::Builder as AmmoniaBuilder;
use std::collections::HashSet;
use uuid::Uuid;

async fn http_client() -> Result<reqwest::Client, String> {
    let client = reqwest::Client::builder()
        .http2_adaptive_window(true)
        .pool_idle_timeout(std::time::Duration::from_secs(30))
        .connect_timeout(std::time::Duration::from_secs(30))
        .timeout(std::time::Duration::from_secs(300))
        .user_agent("job-agent-tauri/1.0")
        .build()
        .map_err(|e| e.to_string())?;
    Ok(client)
}

fn now_stamp() -> String {
    let now = chrono::Local::now();
    now.format("%Y%m%d-%H%M%S").to_string()
}

fn write_backend_debug(kind: &str, val: &serde_json::Value) {
    if let Ok((repo, _)) = repo_and_library_root() {
        let path = repo.join("applications").join("_debug").join(format!("{}-{}.json", kind, now_stamp()));
        if let Some(parent) = path.parent() { let _ = fs::create_dir_all(parent); }
        let _ = fs::write(&path, serde_json::to_string_pretty(val).unwrap_or("{}".to_string()));
    }
}

#[derive(serde::Deserialize)]
struct OpenAIArgs { api_key: String, payload_json: String, tag: Option<String> }

async fn openai_post(url: &str, args: OpenAIArgs) -> Result<String, String> {
    let client = http_client().await?;
    let payload = args.payload_json;
    let tag = args.tag.unwrap_or_else(|| "".to_string());
    let mut attempt: u32 = 0;
    let max_attempts: u32 = 3;
    let idem = Uuid::new_v4().to_string();
    loop {
        attempt += 1;
        let req = client
            .post(url)
            .header("Content-Type", "application/json")
            .header("Authorization", format!("Bearer {}", args.api_key))
            .header("Idempotency-Key", &idem)
            .body(payload.clone());
        let start = std::time::Instant::now();
        let res = req.send().await;
        match res {
            Ok(resp) => {
                let status = resp.status();
                let text = resp.text().await.map_err(|e| e.to_string())?;
                if !status.is_success() {
                    let body_preview = &text[..std::cmp::min(text.len(), 1600)];
                    let dbg = serde_json::json!({
                        "status": status.as_u16(),
                        "tag": tag,
                        "attempt": attempt,
                        "url": url,
                        "elapsed_ms": start.elapsed().as_millis(),
                        "body_preview": body_preview,
                    });
                    write_backend_debug("responses.http_error", &dbg);
                    // Retry only on 429/5xx
                    if attempt < max_attempts && (status.as_u16() == 429 || status.is_server_error()) {
                        let backoff = 300 + (attempt as u64) * 200;
                        std::thread::sleep(std::time::Duration::from_millis(backoff));
                        continue;
                    }
                    return Err(format!("OpenAI error {}", status.as_u16()));
                }
                let dbg = serde_json::json!({
                    "tag": tag,
                    "attempt": attempt,
                    "url": url,
                    "elapsed_ms": start.elapsed().as_millis(),
                    "ok": true,
                });
                write_backend_debug("responses.backend.response", &dbg);
                return Ok(text);
            }
            Err(e) => {
                let dbg = serde_json::json!({
                    "exception": e.to_string(),
                    "tag": tag,
                    "attempt": attempt,
                    "url": url,
                });
                write_backend_debug("responses.http_error", &dbg);
                if attempt < max_attempts {
                    let backoff = 500 + (attempt as u64) * 250;
                    std::thread::sleep(std::time::Duration::from_millis(backoff));
                    continue;
                }
                return Err(e.to_string());
            }
        }
    }
}

#[tauri::command]
async fn openai_responses(args: OpenAIArgs) -> Result<String, String> {
    let url = "https://api.openai.com/v1/responses";
    // Write minimal request debug (no secrets)
    let dbg = serde_json::json!({ "tag": args.tag, "url": url, "payload_preview": args.payload_json.chars().take(800).collect::<String>() });
    write_backend_debug("responses.backend.request", &dbg);
    openai_post(url, args).await
}

#[tauri::command]
async fn openai_chat(args: OpenAIArgs) -> Result<String, String> {
    let url = "https://api.openai.com/v1/chat/completions";
    let dbg = serde_json::json!({ "tag": args.tag, "url": url, "payload_preview": args.payload_json.chars().take(800).collect::<String>() });
    write_backend_debug("responses.backend.request", &dbg);
    openai_post(url, args).await
}

fn find_repo_root(start: &Path) -> Option<PathBuf> {
    let mut cur = start.to_path_buf();
    for _ in 0..5 {
        if cur.join("library").is_dir() && cur.join("applications").is_dir() || cur.join("library").is_dir() {
            return Some(cur);
        }
        if !cur.pop() {
            break;
        }
    }
    None
}

fn ensure_under(base: &Path, target: &Path) -> Result<()> {
    let canon_base = base.canonicalize()?;
    let canon_target = target.canonicalize()?;
    if canon_target.starts_with(&canon_base) {
        Ok(())
    } else {
        Err(anyhow!("Path escapes allowed directory"))
    }
}

fn repo_and_library_root() -> Result<(PathBuf, PathBuf)> {
    let exe = std::env::current_exe()?;
    let start = exe
        .parent()
        .and_then(|p| p.parent())
        .and_then(|p| p.parent())
        .unwrap_or_else(|| Path::new(".")).to_path_buf();
    let repo = find_repo_root(&start).ok_or_else(|| anyhow!("Could not locate repo root with 'library' folder"))?;
    let lib = repo.join("library");
    Ok((repo, lib))
}

#[tauri::command]
fn list_sessions() -> Result<Vec<serde_json::Value>, String> {
    let (repo, _lib_root) = repo_and_library_root().map_err(|e| e.to_string())?;
    let apps = repo.join("applications");
    let mut out = vec![];
    if apps.is_dir() {
        for entry in fs::read_dir(&apps).map_err(|e| e.to_string())? {
            if let Ok(ent) = entry { let p = ent.path(); if p.is_dir() {
                let folder = p.file_name().unwrap_or_default().to_string_lossy().to_string();
                // Find artifacts
                let cover = p.join("export").join("cover-letter");
                let resume = p.join("export").join("resume");
                let mut cover_files: Vec<String> = vec![];
                let mut resume_files: Vec<String> = vec![];
                if cover.is_dir() { for f in fs::read_dir(&cover).unwrap_or_else(|_| fs::read_dir(".").unwrap()) {
                    if let Ok(fent) = f { let fp = fent.path(); if fp.is_file() && fp.extension().and_then(|s| s.to_str()) == Some("html") {
                        cover_files.push(fp.to_string_lossy().to_string());
                    }}
                }}
                if resume.is_dir() { for f in fs::read_dir(&resume).unwrap_or_else(|_| fs::read_dir(".").unwrap()) {
                    if let Ok(fent) = f { let fp = fent.path(); if fp.is_file() && fp.extension().and_then(|s| s.to_str()) == Some("html") {
                        resume_files.push(fp.to_string_lossy().to_string());
                    }}
                }}
                // Extract date from folder suffix YYYY-MM-DD if present
                let mut date = String::new();
                let mut ts: i64 = 0;
                if folder.len() >= 10 {
                    let ds = &folder[folder.len().saturating_sub(10)..];
                    if ds.chars().nth(4) == Some('-') && ds.chars().nth(7) == Some('-') {
                        date = ds.to_string();
                        if let Ok(nd) = chrono::NaiveDate::parse_from_str(&date, "%Y-%m-%d") {
                            ts = nd.and_hms_opt(0,0,0).unwrap_or_default().and_utc().timestamp();
                        }
                    }
                }
                // Try to derive pretty title/company from exported filenames: "<Role> - <Company> - <DocType> - Luka Claudewitz.html"
                let mut title_pretty = String::new();
                let mut company_pretty = String::new();
                let name_from_file = |path: &String| -> Option<(String,String)> {
                    let stem = std::path::Path::new(path).file_stem()?.to_string_lossy().to_string();
                    let parts: Vec<&str> = stem.split(" - ").collect();
                    if parts.len() >= 2 { Some((parts[0].to_string(), parts[1].to_string())) } else { None }
                };
                if let Some(first) = cover_files.get(0).or_else(|| resume_files.get(0)) {
                    if let Some((t,c)) = name_from_file(first) { title_pretty = t; company_pretty = c; }
                }
                out.push(serde_json::json!({
                    "folder": folder,
                    "path": p.to_string_lossy().to_string(),
                    "date": date,
                    "ts": ts,
                    "title": title_pretty,
                    "company": company_pretty,
                    "cover_letter": cover_files,
                    "resume": resume_files,
                }));
            }}
        }
    }
    // sort newest first by timestamp then folder
    out.sort_by(|a,b| {
        let ta = a["ts"].as_i64().unwrap_or(0);
        let tb = b["ts"].as_i64().unwrap_or(0);
        if tb != ta { tb.cmp(&ta) } else { b["folder"].as_str().unwrap_or("").cmp(a["folder"].as_str().unwrap_or("")) }
    });
    Ok(out)
}

#[tauri::command]
fn read_repo_file(path: String) -> Result<String, String> {
    let (repo, _lib) = repo_and_library_root().map_err(|e| e.to_string())?;
    let target = Path::new(&path);
    if let Err(e) = ensure_under(&repo, &target) { return Err(e.to_string()); }
    fs::read_to_string(&target).map_err(|e| e.to_string())
}

#[tauri::command]
fn write_repo_file(path: String, content: String) -> Result<(), String> {
    let (repo, _lib) = repo_and_library_root().map_err(|e| e.to_string())?;
    // Accept absolute or repo-relative path, but ensure it stays under the repo root
    let input = std::path::Path::new(&path);
    let target_abs = if input.is_absolute() { input.to_path_buf() } else { repo.join(input) };
    // Create parent directory first
    if let Some(parent) = target_abs.parent() { fs::create_dir_all(parent).map_err(|e| e.to_string())?; }
    // Safety: ensure the parent of the target (and thus the file) lies under the repo root
    let canon_repo = repo.canonicalize().map_err(|e| e.to_string())?;
    let canon_parent = target_abs.parent().unwrap_or(&repo).canonicalize().map_err(|e| e.to_string())?;
    if !canon_parent.starts_with(&canon_repo) { return Err("Path escapes allowed directory".to_string()); }
    fs::write(&target_abs, content).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn read_repo_file_base64(path: String) -> Result<String, String> {
    let (repo, _lib) = repo_and_library_root().map_err(|e| e.to_string())?;
    let target = std::path::Path::new(&path);
    if let Err(e) = ensure_under(&repo, &target) { return Err(e.to_string()); }
    let bytes = fs::read(&target).map_err(|e| e.to_string())?;
    use base64::engine::general_purpose::STANDARD;
    use base64::Engine as _;
    Ok(STANDARD.encode(bytes))
}

fn resolve_library_path(lib_root: &Path, input: &str) -> PathBuf {
    use std::path::Component;
    let p = Path::new(input);
    if p.is_absolute() {
        return p.to_path_buf();
    }
    let mut rel = PathBuf::from(input);
    // If the first component is 'library', strip it so we resolve relative to lib_root
    if let Some(first) = rel.components().next() {
        if let Component::Normal(s) = first {
            if s == "library" { // e.g., "library/writing/style.yaml"
                rel = rel.components().skip(1).collect();
            }
        }
    }
    lib_root.join(rel)
}

#[tauri::command]
fn list_files(dir: Option<String>) -> Result<Vec<String>, String> {
    let (_repo, lib_root) = repo_and_library_root().map_err(|e| e.to_string())?;
    let base = match dir {
        Some(d) => lib_root.join(d),
        None => lib_root.clone(),
    };
    let mut files = vec![];
    for entry in WalkDir::new(&base).into_iter().filter_map(|e| e.ok()) {
        if entry.file_type().is_file() {
            let p = entry.path();
            if let Some(rel) = pathdiff::diff_paths(p, &lib_root) {
                files.push(rel.to_string_lossy().to_string());
            }
        }
    }
    Ok(files)
}

#[derive(Serialize)]
struct SearchHit { path: String, line: usize, text: String }

#[tauri::command]
fn search_library(query: String, globs: Option<Vec<String>>) -> Result<Vec<SearchHit>, String> {
    let (_repo, lib_root) = repo_and_library_root().map_err(|e| e.to_string())?;
    let re = Regex::new(&regex::escape(&query)).map_err(|e| e.to_string())?;
    let mut hits = vec![];

    let patterns = globs.unwrap_or_default();
    let matcher = |path: &Path| -> bool {
        if patterns.is_empty() { return true; }
        let s = path.strip_prefix(&lib_root).unwrap_or(path).to_string_lossy();
        patterns.iter().any(|g| glob::Pattern::new(g).map(|p| p.matches(&s)).unwrap_or(false))
    };

    for entry in WalkDir::new(&lib_root).into_iter().filter_map(|e| e.ok()) {
        if entry.file_type().is_file() {
            let p = entry.path();
            if !matcher(p) { continue; }
            if let Ok(file) = fs::File::open(p) {
                for (i, line) in BufReader::new(file).lines().enumerate() {
                    if let Ok(text) = line {
                        if re.is_match(&text) {
                            let rel = pathdiff::diff_paths(p, &lib_root).unwrap_or_else(|| p.to_path_buf());
                            hits.push(SearchHit { path: rel.to_string_lossy().to_string(), line: i + 1, text });
                        }
                    }
                }
            }
        }
    }
    Ok(hits)
}

#[tauri::command]
fn read_file(path: String, start: Option<usize>, end: Option<usize>) -> Result<String, String> {
    let (_repo, lib_root) = repo_and_library_root().map_err(|e| e.to_string())?;
    let target = resolve_library_path(&lib_root, &path);
    if !target.exists() { return Err(format!("File not found: {}", path)); }
    if let Err(e) = ensure_under(&lib_root, &target) { return Err(e.to_string()); }
    let content = fs::read_to_string(&target).map_err(|e| e.to_string())?;
    if start.is_none() && end.is_none() { return Ok(content); }
    let lines: Vec<&str> = content.lines().collect();
    let s = start.unwrap_or(1).saturating_sub(1);
    let e = end.unwrap_or(lines.len());
    let slice = if s < e && e <= lines.len() { &lines[s..e] } else { &lines[..] };
    Ok(slice.join("\n"))
}

#[tauri::command]
fn parse_yaml(path: String, keys: Option<Vec<String>>) -> Result<serde_json::Value, String> {
    let (_repo, lib_root) = repo_and_library_root().map_err(|e| e.to_string())?;
    let target = resolve_library_path(&lib_root, &path);
    if !target.exists() { return Err(format!("File not found: {}", path)); }
    if let Err(e) = ensure_under(&lib_root, &target) { return Err(e.to_string()); }
    let content = fs::read_to_string(&target).map_err(|e| e.to_string())?;
    let val: serde_yaml::Value = serde_yaml::from_str(&content).map_err(|e| e.to_string())?;
    let json_val = serde_json::to_value(val).map_err(|e| e.to_string())?;
    if let Some(keys) = keys {
        let mut obj = serde_json::Map::new();
        for k in keys {
            if let Some(v) = json_val.get(&k) {
                obj.insert(k, v.clone());
            }
        }
        Ok(serde_json::Value::Object(obj))
    } else {
        Ok(json_val)
    }
}

fn sanitize_component(s: &str) -> String {
    let lower = s.to_lowercase();
    let mut out = String::with_capacity(lower.len());
    for ch in lower.chars() {
        match ch {
            'a'..='z' | '0'..='9' => out.push(ch),
            ' ' | '_' | '-' => out.push('-'),
            _ => {},
        }
    }
    while out.contains("--") { out = out.replace("--", "-"); }
    let trimmed = out.trim_matches('-').to_string();
    if trimmed.is_empty() { "untitled".to_string() } else { trimmed }
}

fn safe_filename_component_pretty(s: &str) -> String {
    // Preserve spaces and capitalization, but remove unsafe characters
    let forbidden = ['/', '\\', ':', '*', '?', '"', '<', '>', '|'];
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        if forbidden.contains(&ch) { continue; }
        // Normalize weird control characters
        if ch.is_control() { continue; }
        out.push(ch);
    }
    let trimmed = out.trim();
    if trimmed.is_empty() { "Untitled".to_string() } else { trimmed.to_string() }
}

#[derive(Deserialize)]
struct ExportArgs {
    title: String,
    company: String,
    jd: String,
    notes: Option<String>,
    cover_letter_md: Option<String>,
    evidence_map_json: Option<String>,
    retrieval_log_json: Option<String>,
    chat_jsonl: Option<String>,
    claims_json: Option<String>,
    debug_json: Option<String>,
}

#[derive(Serialize)]
struct ExportResult { folder: String, files: Vec<String> }

#[tauri::command]
fn export_session(args: ExportArgs) -> Result<ExportResult, String> {
    let (repo, _lib_root) = repo_and_library_root().map_err(|e| e.to_string())?;
    let apps = repo.join("applications");
    let now = chrono::Local::now();
    let date = now.format("%Y-%m-%d").to_string();
    let time = now.format("%H%M").to_string();
    let title = sanitize_component(&args.title);
    let company = sanitize_component(&args.company);
    let folder = apps.join(format!("{}-{}-{}", title, company, date));
    fs::create_dir_all(&folder).map_err(|e| e.to_string())?;

    let mut written = vec![];
    let jd_path = folder.join("jd.txt");
    fs::write(&jd_path, args.jd.as_str()).map_err(|e| e.to_string())?;
    written.push(jd_path.to_string_lossy().to_string());

    let notes_path = folder.join("notes.md");
    if let Some(notes) = args.notes {
        fs::write(&notes_path, notes).map_err(|e| e.to_string())?;
    } else {
        fs::write(&notes_path, "").map_err(|e| e.to_string())?;
    }
    written.push(notes_path.to_string_lossy().to_string());

    if let Some(md) = args.cover_letter_md {
        let fname = format!("{}-{}-cover-letter-luka_claudewitz-{}.md", title, company, time);
        let path = folder.join(fname);
        fs::write(&path, md).map_err(|e| e.to_string())?;
        written.push(path.to_string_lossy().to_string());
    }

    if let Some(ev) = args.evidence_map_json {
        let path = folder.join("evidence_map.json");
        fs::write(&path, ev).map_err(|e| e.to_string())?;
        written.push(path.to_string_lossy().to_string());
    }
    if let Some(log) = args.retrieval_log_json {
        let path = folder.join("retrieval_log.json");
        fs::write(&path, log).map_err(|e| e.to_string())?;
        written.push(path.to_string_lossy().to_string());
    }
    if let Some(chat) = args.chat_jsonl {
        let path = folder.join("chat.jsonl");
        fs::write(&path, chat).map_err(|e| e.to_string())?;
        written.push(path.to_string_lossy().to_string());
    }
    if let Some(claims) = args.claims_json {
        let path = folder.join("claims.json");
        fs::write(&path, claims).map_err(|e| e.to_string())?;
        written.push(path.to_string_lossy().to_string());
    }
    if let Some(debug) = args.debug_json {
        let path = folder.join("debug.json");
        fs::write(&path, debug).map_err(|e| e.to_string())?;
        written.push(path.to_string_lossy().to_string());
    }

    Ok(ExportResult { 
        folder: folder.to_string_lossy().to_string(),
        files: written,
    })
}

fn copy_dir_all(src: &Path, dst: &Path) -> Result<()> {
    fs::create_dir_all(dst)?;
    for entry in WalkDir::new(src).into_iter().filter_map(|e| e.ok()) {
        let path = entry.path();
        let rel = path.strip_prefix(src).unwrap_or(path);
        let target = dst.join(rel);
        if entry.file_type().is_dir() {
            fs::create_dir_all(&target)?;
        } else if entry.file_type().is_file() {
            if let Some(parent) = target.parent() { fs::create_dir_all(parent)?; }
            fs::copy(path, &target)?;
        }
    }
    Ok(())
}

#[allow(dead_code)]
fn md_to_html_sanitized(md: &str) -> String {
    let mut opts = Options::empty();
    opts.insert(Options::ENABLE_TABLES);
    opts.insert(Options::ENABLE_STRIKETHROUGH);
    opts.insert(Options::ENABLE_SMART_PUNCTUATION);
    let parser = Parser::new_ext(md, opts);
    let mut html_out = String::new();
    html::push_html(&mut html_out, parser);
    // Sanitize to avoid any dangerous HTML
    let schemes: HashSet<&'static str> = ["http","https","mailto","tel"].into_iter().collect();
    let mut builder = AmmoniaBuilder::default();
    builder.url_schemes(schemes);
    builder.clean(&html_out).to_string()
}

fn sanitize_dashes(s: &str) -> String {
    let mut out = s.replace('—', " - ").replace('–', " - ").replace('−', " - ");
    while out.contains("  -  ") { out = out.replace("  -  ", " - "); }
    out
}

fn html_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(ch),
        }
    }
    out
}

#[derive(Deserialize)]
struct ResumeContact {
    phone_text: Option<String>,
    phone_href: Option<String>,
    email_text: Option<String>,
    email_href: Option<String>,
    website_text: Option<String>,
    website_href: Option<String>,
    location: Option<String>,
}

#[derive(Deserialize)]
struct ResumeExperienceItem { employer: String, title: String, period: String, description: String }
#[derive(Deserialize)]
struct ResumeEducationItem { institution: String, period: String, description: String }
#[derive(Deserialize)]
struct ResumeStrengthItem { icon: String, title: String, description: String }

#[derive(Deserialize)]
struct ExportHtmlResumeArgs {
    title: String,
    company: String,
    role: String,
    variant: String, // 'traditional' | 'modern'
    lang: String,    // 'en' | 'da'
    cv_label: String,
    name: String,
    tagline: String,
    headshot: Option<String>, // only used by Traditional
    contact: ResumeContact,
    summary: Vec<String>,
    experience: Vec<ResumeExperienceItem>,
    education: Vec<ResumeEducationItem>,
    skills: Vec<String>,
    strengths: Vec<ResumeStrengthItem>,
    overwrite: Option<bool>,
    debug_json: Option<String>,
}

#[derive(Serialize)]
struct ExportHtmlResumeResult { folder: String, file: String }

fn build_contact_list(c: &ResumeContact) -> String {
    let mut out = String::new();
    if let (Some(text), Some(href)) = (c.phone_text.as_ref(), c.phone_href.as_ref()) {
        out.push_str(&format!("<li><svg class=\"ico ico-contact\" aria-hidden=\"true\"><use href=\"#i-phone\"/></svg> <a href=\"{}\">{}</a></li>", html_escape(href), html_escape(text)));
    }
    if let (Some(text), Some(href)) = (c.email_text.as_ref(), c.email_href.as_ref()) {
        out.push_str(&format!("<li><svg class=\"ico ico-contact\" aria-hidden=\"true\"><use href=\"#i-email\"/></svg> <a href=\"{}\">{}</a></li>", html_escape(href), html_escape(text)));
    }
    if let (Some(text), Some(href)) = (c.website_text.as_ref(), c.website_href.as_ref()) {
        out.push_str(&format!("<li><svg class=\"ico ico-contact\" aria-hidden=\"true\"><use href=\"#i-link\"/></svg> <a href=\"{}\">{}</a></li>", html_escape(href), html_escape(text)));
    }
    if let Some(loc) = c.location.as_ref() {
        out.push_str(&format!("<li><svg class=\"ico ico-contact\" aria-hidden=\"true\"><use href=\"#i-location\"/></svg> {}</li>", html_escape(loc)));
    }
    out
}

fn build_contact_list_modern(c: &ResumeContact) -> String {
    // For Modern, place text first then icon, right-aligned via CSS
    let mut out = String::new();
    if let (Some(text), Some(href)) = (c.phone_text.as_ref(), c.phone_href.as_ref()) {
        out.push_str(&format!("<li><a href=\"{}\">{}</a> <svg class=\"ico\" aria-hidden=\"true\"><use href=\"#i-phone\"/></svg></li>", html_escape(href), html_escape(text)));
    }
    if let (Some(text), Some(href)) = (c.email_text.as_ref(), c.email_href.as_ref()) {
        out.push_str(&format!("<li><a href=\"{}\">{}</a> <svg class=\"ico\" aria-hidden=\"true\"><use href=\"#i-email\"/></svg></li>", html_escape(href), html_escape(text)));
    }
    if let (Some(text), Some(href)) = (c.website_text.as_ref(), c.website_href.as_ref()) {
        out.push_str(&format!("<li><a href=\"{}\">{}</a> <svg class=\"ico\" aria-hidden=\"true\"><use href=\"#i-link\"/></svg></li>", html_escape(href), html_escape(text)));
    }
    if let Some(loc) = c.location.as_ref() {
        out.push_str(&format!("<li>{} <svg class=\"ico\" aria-hidden=\"true\"><use href=\"#i-location\"/></svg></li>", html_escape(loc)));
    }
    out
}

fn build_summary_list(paragraphs: &[String]) -> String {
    let mut out = String::new();
    for p in paragraphs {
        out.push_str(&format!("<p>{}</p>", html_escape(p)));
    }
    out
}

fn build_experience_list(items: &[ResumeExperienceItem]) -> String {
    let mut out = String::new();
    for it in items {
        out.push_str(&format!(
            "<div class=\"role\"><div class=\"line1\"><div><span class=\"employer\">{}</span> <span class=\"title\">{}</span></div><div class=\"period\">{}</div></div><div class=\"desc\">{}</div></div>",
            html_escape(&it.employer), html_escape(&it.title), html_escape(&it.period), html_escape(&it.description)
        ));
    }
    out
}

fn build_experience_list_modern(items: &[ResumeExperienceItem]) -> String {
    let mut out = String::new();
    for it in items {
        out.push_str(&format!(
            "<div class=\"timeline-item\"><div class=\"item-header\"><div class=\"employer-title\"><span class=\"employer\">{}</span> / <span class=\"title\">{}</span></div><div class=\"period\">{}</div></div><div class=\"description\">{}</div></div>",
            html_escape(&it.employer), html_escape(&it.title), html_escape(&it.period), html_escape(&it.description)
        ));
    }
    out
}

fn build_education_list(items: &[ResumeEducationItem]) -> String {
    let mut out = String::new();
    for it in items {
        out.push_str(&format!(
            "<div class=\"item\"><div class=\"inst\">{}</div><div class=\"period\">{}</div><div class=\"desc muted\">{}</div></div>",
            html_escape(&it.institution), html_escape(&it.period), html_escape(&it.description)
        ));
    }
    out
}

fn build_education_list_modern(items: &[ResumeEducationItem]) -> String {
    let mut out = String::new();
    for it in items {
        out.push_str(&format!(
            "<div class=\"timeline-item\"><div class=\"institution-period\"><div class=\"institution\">{}</div><div class=\"period\">{}</div></div><div class=\"desc muted\">{}</div></div>",
            html_escape(&it.institution), html_escape(&it.period), html_escape(&it.description)
        ));
    }
    out
}

fn build_skills_list(items: &[String]) -> String {
    let mut out = String::new();
    for s in items { out.push_str(&format!("<li>{}</li>", html_escape(s))); }
    out
}

fn build_strengths_list(items: &[ResumeStrengthItem]) -> String {
    let mut out = String::new();
    for it in items {
        out.push_str(&format!(
            "<li class=\"tight\"><svg class=\"ico ico-bullet\" aria-hidden=\"true\"><use href=\"#{}\"/></svg> <strong>{}</strong><br/><span class=\"muted small\">{}</span></li>",
            html_escape(&it.icon), html_escape(&it.title), html_escape(&it.description)
        ));
    }
    out
}

fn build_strengths_list_modern(items: &[ResumeStrengthItem]) -> String {
    let mut out = String::new();
    for it in items {
        out.push_str(&format!(
            "<li class=\"strength-item\"><svg class=\"ico\" aria-hidden=\"true\"><use href=\"#{}\"/></svg><div><strong>{}</strong><span class=\"muted small\">{}</span></div></li>",
            html_escape(&it.icon), html_escape(&it.title), html_escape(&it.description)
        ));
    }
    out
}

#[tauri::command]
fn export_html_resume(args: ExportHtmlResumeArgs) -> Result<ExportHtmlResumeResult, String> {
    let (repo, _lib_root) = repo_and_library_root().map_err(|e| e.to_string())?;
    let apps = repo.join("applications");
    let now = chrono::Local::now();
    let date = now.format("%Y-%m-%d").to_string();
    let title_s = sanitize_component(&args.title);
    let company_s = sanitize_component(&args.company);
    let session_folder = apps.join(format!("{}-{}-{}", title_s, company_s, date));
    fs::create_dir_all(&session_folder).map_err(|e| e.to_string())?;

    // Export subfolder
    let export_folder = session_folder.join("export").join("resume");
    fs::create_dir_all(&export_folder).map_err(|e| e.to_string())?;

    // Copy assets
    let variant = if args.variant.to_lowercase().contains("modern") { "modern" } else { "traditional" };
    let tpl_assets = repo.join("templates").join(variant).join("assets");
    if tpl_assets.is_dir() {
        let dst_assets = export_folder.join("assets");
        copy_dir_all(&tpl_assets, &dst_assets).map_err(|e| e.to_string())?;
    }

    // Load template
    let template_path = repo.join("templates").join(variant).join("resume").join("template.html");
    let mut rendered = fs::read_to_string(&template_path).map_err(|e| e.to_string())?;

    // Headshot: only Traditional has {{HEADSHOT}} placeholder; point to copied assets path by default
    let headshot_rel = args.headshot.unwrap_or_else(|| "assets/CV files/Images/Luka headshot.png".to_string());

    // Build lists
    let contact_list = if variant == "modern" { build_contact_list_modern(&args.contact) } else { build_contact_list(&args.contact) };
    let summary_list = build_summary_list(&args.summary);
    let experience_list = if variant == "modern" { build_experience_list_modern(&args.experience) } else { build_experience_list(&args.experience) };
    let education_list = if variant == "modern" { build_education_list_modern(&args.education) } else { build_education_list(&args.education) };
    let skills_list = build_skills_list(&args.skills);
    let strengths_list = if variant == "modern" { build_strengths_list_modern(&args.strengths) } else { build_strengths_list(&args.strengths) };

    // Replace placeholders
    rendered = rendered
        .replace("{{LANG}}", &args.lang)
        .replace("{{CV_LABEL}}", &html_escape(&args.cv_label))
        .replace("{{EXPERIENCE_TITLE}}", if args.lang == "da" { "ERFARING" } else { "EXPERIENCE" })
        .replace("{{EDUCATION_TITLE}}", if args.lang == "da" { "UDDANNELSE" } else { "EDUCATION" })
        .replace("{{SUMMARY_TITLE}}", if args.lang == "da" { "OPSUMMERING" } else { "SUMMARY" })
        .replace("{{SKILLS_TITLE}}", if args.lang == "da" { "KOMPETENCER" } else { "SKILLS" })
        .replace("{{STRENGTHS_TITLE}}", if args.lang == "da" { "STYRKER" } else { "STRENGTHS" })
        .replace("{{NAME}}", &html_escape(&args.name))
        .replace("{{TAGLINE}}", &html_escape(&args.tagline))
        .replace("{{CONTACT_LIST}}", &contact_list)
        .replace("{{SUMMARY_LIST}}", &summary_list)
        .replace("{{EXPERIENCE_LIST}}", &experience_list)
        .replace("{{EDUCATION_LIST}}", &education_list)
        .replace("{{SKILLS_LIST}}", &skills_list)
        .replace("{{STRENGTHS_LIST}}", &strengths_list)
        .replace("{{HEADSHOT}}", &headshot_rel)
        // Modern QR section localization (placeholders exist only in modern template; harmless for traditional)
        .replace(
            "{{QR_TITLE}}",
            if args.lang == "da" { "Tidligere projekter" } else { "See My Work" }
        )
        .replace(
            "{{QR_TEXT}}",
            if args.lang == "da" { "Skan koden og gå på opdagelse" } else { "Scan the code to view my online portfolio and projects." }
        );

    // Rewrite asset paths
    rendered = rendered.replace("../assets/", "assets/");
    if variant == "modern" {
        // Fix headshot relative path in modern template
        rendered = rendered.replace("src=\"CV files/", "src=\"assets/CV files/");
    }

    // Modern technical skills support
    if variant == "modern" {
        // Title
        let tech_title = if args.lang == "da" { "TEKNISKE KOMPETENCER" } else { "TECHNICAL SKILLS" };
        rendered = rendered.replace("{{TECHNICAL_SKILLS_TITLE}}", tech_title);
        // Curated list rendered from template defaults
        let mut tech_html = String::new();
        if args.lang == "da" {
            tech_html.push_str("<div class=\"skills-group\"><h3>Kernekompetencer</h3><ul class=\"skills-list\">");
            for n in ["Forretningsstrategi","Teknisk Excellence","Kreativ Retning","Projektledelse"].iter() {
                tech_html.push_str(&format!("<li class=\"skill-item\"><span class=\"skill-name\">{}</span></li>", html_escape(n)));
            }
            tech_html.push_str("</ul></div>");
            tech_html.push_str("<div class=\"skills-group\"><h3>AI & Prototyping</h3><ul class=\"skills-list\">");
            for n in ["AI & Automatisering","Rapid Prototyping"].iter() {
                tech_html.push_str(&format!("<li class=\"skill-item\"><span class=\"skill-name\">{}</span></li>", html_escape(n)));
            }
            tech_html.push_str("</ul></div>");
            tech_html.push_str("<div class=\"skills-group\"><h3>Design & CX</h3><ul class=\"skills-list\">");
            for n in ["UX/UI Design","CX/CRM Excellence"].iter() {
                tech_html.push_str(&format!("<li class=\"skill-item\"><span class=\"skill-name\">{}</span></li>", html_escape(n)));
            }
            tech_html.push_str("</ul></div>");
        } else {
            tech_html.push_str("<div class=\"skills-group\"><h3>Core Competencies</h3><ul class=\"skills-list\">");
            for n in ["Business Strategy","Technology Excellence","Creative Direction","Project Management"].iter() {
                tech_html.push_str(&format!("<li class=\"skill-item\"><span class=\"skill-name\">{}</span></li>", html_escape(n)));
            }
            tech_html.push_str("</ul></div>");
            tech_html.push_str("<div class=\"skills-group\"><h3>AI & Prototyping</h3><ul class=\"skills-list\">");
            for n in ["AI & Automation","Rapid Prototyping"].iter() {
                tech_html.push_str(&format!("<li class=\"skill-item\"><span class=\"skill-name\">{}</span></li>", html_escape(n)));
            }
            tech_html.push_str("</ul></div>");
            tech_html.push_str("<div class=\"skills-group\"><h3>Design & CX</h3><ul class=\"skills-list\">");
            for n in ["UX/UI Design","CX/CRM Excellence"].iter() {
                tech_html.push_str(&format!("<li class=\"skill-item\"><span class=\"skill-name\">{}</span></li>", html_escape(n)));
            }
            tech_html.push_str("</ul></div>");
        }
        rendered = rendered.replace("{{TECHNICAL_SKILLS_LIST}}", &tech_html);
    } else {
        rendered = rendered
            .replace("{{TECHNICAL_SKILLS_TITLE}}", "")
            .replace("{{TECHNICAL_SKILLS_LIST}}", "");
    }

    // Set document title to employer-facing filename stem for better PDF naming
    let doc_type = match args.lang.as_str() { "da" => "CV", _ => "Resume" };
    let title_text = format!("{} - {} - {} - Luka Claudewitz", safe_filename_component_pretty(&args.role), safe_filename_component_pretty(&args.company), doc_type);
    if let Some(start) = rendered.find("<title>") { if let Some(end) = rendered[start..].find("</title>") {
        let end_idx = start + end + "</title>".len();
        rendered.replace_range(start..end_idx, &format!("<title>{}</title>", title_text));
    }}

    // Filename
    let fname = format!("{} - {} - {} - Luka Claudewitz.html", safe_filename_component_pretty(&args.role), safe_filename_component_pretty(&args.company), doc_type);
    let out_path = export_folder.join(&fname);
    if out_path.exists() && !args.overwrite.unwrap_or(false) {
        return Err("File already exists; set overwrite to true to replace".to_string());
    }
    fs::write(&out_path, rendered).map_err(|e| e.to_string())?;

    // Optional debug log for inspection
    if let Some(dbg) = args.debug_json {
        let dbg_path = export_folder.join("resume_debug.json");
        let _ = fs::write(&dbg_path, dbg);
    }

    Ok(ExportHtmlResumeResult { folder: export_folder.to_string_lossy().to_string(), file: out_path.to_string_lossy().to_string() })
}

#[derive(Deserialize)]
struct ExportHtmlCoverArgs {
    title: String,
    company: String,
    role: String,
    variant: String, // 'modern' | 'traditional'
    lang: String,    // 'en' | 'da'
    name: String,
    tagline: Option<String>,
    location: Option<String>,
    phone_text: Option<String>,
    phone_href: Option<String>,
    email_text: Option<String>,
    email_href: Option<String>,
    portfolio_text: Option<String>,
    portfolio_href: Option<String>,
    letter_md: String,
    used_project: Option<bool>,
    overwrite: Option<bool>,
}

#[derive(Serialize)]
struct ExportHtmlCoverResult { folder: String, file: String }

#[tauri::command]
fn export_html_cover_letter(args: ExportHtmlCoverArgs) -> Result<ExportHtmlCoverResult, String> {
    let (repo, _lib_root) = repo_and_library_root().map_err(|e| e.to_string())?;
    let apps = repo.join("applications");
    let now = chrono::Local::now();
    let date = now.format("%Y-%m-%d").to_string();
    let title_s = sanitize_component(&args.title);
    let company_s = sanitize_component(&args.company);
    let session_folder = apps.join(format!("{}-{}-{}", title_s, company_s, date));
    fs::create_dir_all(&session_folder).map_err(|e| e.to_string())?;

    // Export subfolder
    let export_folder = session_folder.join("export").join("cover-letter");
    fs::create_dir_all(&export_folder).map_err(|e| e.to_string())?;

    // Copy assets for selected variant
    let variant = if args.variant.to_lowercase().contains("modern") { "modern" } else { "traditional" };
    let tpl_assets = repo.join("templates").join(variant).join("assets");
    if tpl_assets.is_dir() {
        let dst_assets = export_folder.join("assets");
        copy_dir_all(&tpl_assets, &dst_assets).map_err(|e| e.to_string())?;
    }

    // Load template
    let template_path = repo.join("templates").join(variant).join("cover_letter").join("template.html");
    let html_tpl = fs::read_to_string(&template_path).map_err(|e| e.to_string())?;

    // Build data JSON for trace and letter body (plain text => HTML-escaped, preserve newlines via template CSS pre-wrap)
    let _used_project = args.used_project.unwrap_or(false);
    let body_raw = sanitize_dashes(&args.letter_md);
    let body_html = html_escape(&body_raw);

    // Placeholder replacements
    let name = args.name;
    let tagline = args.tagline.unwrap_or_default();
    let location = args.location.unwrap_or_default();
    let phone_text = args.phone_text.unwrap_or_default();
    let phone_href = args.phone_href.unwrap_or_default();
    let email_text = args.email_text.unwrap_or_default();
    let email_href = args.email_href.unwrap_or_default();
    let portfolio_text = args.portfolio_text.unwrap_or_else(|| "lukalike.com".to_string());
    let portfolio_href = args.portfolio_href.unwrap_or_else(|| "https://lukalike.com".to_string());

    // Replace placeholders
    let mut rendered = html_tpl
        .replace("{{LANG}}", &args.lang)
        .replace("{{NAME}}", &name)
        .replace("{{TAGLINE}}", &tagline)
        .replace("{{LOCATION}}", &location)
        .replace("{{PHONE_TEXT}}", &phone_text)
        .replace("{{PHONE_HREF}}", &phone_href)
        .replace("{{EMAIL_TEXT}}", &email_text)
        .replace("{{EMAIL_HREF}}", &email_href)
        .replace("{{PORTFOLIO_TEXT}}", &portfolio_text)
        .replace("{{PORTFOLIO_HREF}}", &portfolio_href)
        .replace("{{LETTER_BODY}}", &body_html);

    // Rewrite asset paths for export layout
    rendered = rendered.replace("../assets/", "assets/");

    // Set document title to employer-facing filename stem for better PDF naming
    let doc_type = match args.lang.as_str() { "da" => "Ansøgning", _ => "Cover Letter" };
    let title_text = format!("{} - {} - {} - Luka Claudewitz", safe_filename_component_pretty(&args.role), safe_filename_component_pretty(&args.company), doc_type);
    if let Some(start) = rendered.find("<title>") { if let Some(end) = rendered[start..].find("</title>") {
        let end_idx = start + end + "</title>".len();
        rendered.replace_range(start..end_idx, &format!("<title>{}</title>", title_text));
    }}

    // No export-time CSS overrides; templates control spacing (pre-wrap preserves editor newlines)

    // Compute employer-facing filename
    let fname = format!("{} - {} - {} - Luka Claudewitz.html", safe_filename_component_pretty(&args.role), safe_filename_component_pretty(&args.company), doc_type);
    let out_path = export_folder.join(&fname);
    if out_path.exists() && !args.overwrite.unwrap_or(false) {
        return Err("File already exists; set overwrite to true to replace".to_string());
    }
    fs::write(&out_path, rendered).map_err(|e| e.to_string())?;

    // Write trace JSON
    let trace = serde_json::json!({
        "lang": args.lang,
        "name": name,
        "tagline": tagline,
        "location": location,
        "phone_text": phone_text,
        "phone_href": phone_href,
        "email_text": email_text,
        "email_href": email_href,
        "portfolio_text": portfolio_text,
        "portfolio_href": portfolio_href,
        "letter_body": body_raw,
    });
    let trace_name = format!("data.cover_letter.{}.json", args.lang);
    fs::write(export_folder.join(trace_name), serde_json::to_string_pretty(&trace).unwrap_or("{}".to_string())).map_err(|e| e.to_string())?;

    Ok(ExportHtmlCoverResult { folder: export_folder.to_string_lossy().to_string(), file: out_path.to_string_lossy().to_string() })
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![list_files, search_library, read_file, parse_yaml, export_session, export_html_cover_letter, export_html_resume, reveal_in_finder, render_pdf, list_sessions, read_repo_file, write_repo_file, read_repo_file_base64, openai_responses, openai_chat])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[tauri::command]
fn reveal_in_finder(path: String) -> Result<(), String> {
    use std::process::Command;
    let p = std::path::Path::new(&path);
    let target = if p.exists() { p } else { std::path::Path::new(&path) };
    #[cfg(target_os = "macos")]
    {
        // If it's a file, reveal (-R); otherwise open the folder
        let mut cmd = Command::new("open");
        if target.is_file() {
            cmd.arg("-R").arg(target);
        } else {
            cmd.arg(target);
        }
        cmd.spawn().map_err(|e| e.to_string())?;
        return Ok(());
    }
    #[cfg(target_os = "windows")]
    {
        Command::new("explorer").arg(target.to_string_lossy().to_string()).spawn().map_err(|e| e.to_string())?;
        return Ok(());
    }
    #[cfg(target_os = "linux")]
    {
        Command::new("xdg-open").arg(target.to_string_lossy().to_string()).spawn().map_err(|e| e.to_string())?;
        return Ok(());
    }
    #[allow(unreachable_code)]
    Err("Unsupported OS for reveal_in_finder".to_string())
}

#[tauri::command]
fn render_pdf(html_path: String) -> Result<(), String> {
    use std::process::Command;
    use std::path::PathBuf;
    let html = std::path::Path::new(&html_path).canonicalize().map_err(|e| e.to_string())?;
    let mut pdf = PathBuf::from(&html);
    pdf.set_extension("pdf");
    let file_url = format!("file://{}", html.to_string_lossy());

    #[cfg(target_os = "macos")]
    {
        let candidates = vec![
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            "/Applications/Chromium.app/Contents/MacOS/Chromium",
            "google-chrome",
            "chromium",
        ];
        for bin in candidates {
            let status = Command::new(bin)
                .arg("--headless=new")
                .arg("--disable-gpu")
                .arg(format!("--print-to-pdf={}", pdf.to_string_lossy()))
                .arg(&file_url)
                .status();
            if let Ok(st) = status { if st.success() { return Ok(()); } }
        }
        return Err("No Chromium/Chrome found for PDF rendering".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        let candidates = vec!["chrome", "chrome.exe", "msedge", "msedge.exe", "google-chrome", "chromium"];
        for bin in candidates {
            let status = Command::new(bin)
                .arg("--headless=new")
                .arg("--disable-gpu")
                .arg(format!("--print-to-pdf={}", pdf.to_string_lossy()))
                .arg(&file_url)
                .status();
            if let Ok(st) = status { if st.success() { return Ok(()); } }
        }
        return Err("No Chromium/Chrome/Edge found for PDF rendering".to_string());
    }
    #[cfg(target_os = "linux")]
    {
        let candidates = vec!["google-chrome", "chromium", "chromium-browser"];
        for bin in candidates {
            let status = Command::new(bin)
                .arg("--headless=new")
                .arg("--disable-gpu")
                .arg(format!("--print-to-pdf={}", pdf.to_string_lossy()))
                .arg(&file_url)
                .status();
            if let Ok(st) = status { if st.success() { return Ok(()); } }
        }
        return Err("No Chromium/Chrome found for PDF rendering".to_string());
    }
    #[allow(unreachable_code)]
    Err("Unsupported OS".to_string())
}
