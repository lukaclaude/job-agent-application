#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use anyhow::{anyhow, Result};
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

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

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![list_files, search_library, read_file, parse_yaml, export_session])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
