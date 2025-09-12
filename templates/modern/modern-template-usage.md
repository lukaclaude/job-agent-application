# Modern Template Suite Usage Guide

This directory contains a set of templates for generating a modern "dev-folio" style, printable resume and cover letter. The system is designed to be used by an automated agent.

## File Structure

- **/resume**: Contains the resume template and its data.
  - `template.html`: The master HTML template for the resume.
  - `resume_en.json`: Data for the English resume, with an expanded `technical_skills` section.
  - `resume_da.json`: Data for the Danish resume, with an expanded `technical_skills` section.
- **/cover_letter**: Contains the cover letter template and its data.
  - `template.html`: The master HTML template for the cover letter.
  - `cover_letter_en.json`: Data for the English cover letter.
  - `cover_letter_da.json`: Data for the Danish cover letter.
- **/assets**: Contains shared assets.
  - `styles/styles.css`: The stylesheet for both the resume and cover letter.
  - `CV files/`: Directory for images and SVGs.

## Agent Workflow

To generate a document (resume or cover letter):

1.  **Choose the document and language**.
2.  **Read the appropriate template**: e.g., `resume/template.html`.
3.  **Read the corresponding data file**: e.g., `resume/resume_en.json`.
4.  **Populate the template**:
    - Parse the JSON data.
    - Perform a find-and-replace for all `{{PLACEHOLDER}}` values.
    - **Special Note for Resume**: The resume uses a `technical_skills` object. The agent should loop through each `category` and then the `skills` within to generate the skill meter bars.
5.  **Save the output**: Save the populated HTML to a new file (e.g., `output/resume_modern_en.html`).

The resulting HTML file is static and ready to be printed to PDF.

## Cover Letter (Modern "Dev Memo")

The modern cover letter mirrors the resume’s aesthetic and uses a code‑preamble style header with clickable contact links. It intentionally omits recipient address blocks and dates to suit digital submissions.

### Data Schema

Use the following keys in `cover_letter_en.json` or `cover_letter_da.json`:

- `lang`: Document language code (e.g., `en`, `da`).
- `name`: Candidate name (displayed in mono headline style).
- `tagline`: Short tagline under the name.
- `location`: City/area string (e.g., `2100 København Ø`).
- `phone_text`: Phone label shown to the user (e.g., `+45 28688343`).
- `phone_href`: Link target for phone (e.g., `tel:+4528688343`).
- `email_text`: Email label (e.g., `luka@claudewitz.dk`).
- `email_href`: Link target for email (e.g., `mailto:luka@claudewitz.dk`).
- `portfolio_text`: Portfolio label (e.g., `lukalike.com`).
- `portfolio_href`: Full portfolio URL (e.g., `https://lukalike.com`).
- `letter_body`: Full letter content including greeting; line breaks are preserved.

Example (English):

```
{
  "lang": "en",
  "name": "LUKA CLAUDEWITZ",
  "tagline": "BRIDGING TECH, CREATIVITY & EXECUTION",
  "location": "2100 København Ø",
  "phone_text": "+45 28688343",
  "phone_href": "tel:+4528688343",
  "email_text": "luka@claudewitz.dk",
  "email_href": "mailto:luka@claudewitz.dk",
  "portfolio_text": "lukalike.com",
  "portfolio_href": "https://lukalike.com",
  "letter_body": "Dear …\n\n…full letter text…\n\nBest regards,\nLuka"
}
```

### Placeholder Mapping

The template at `cover_letter/template.html` uses uppercase placeholders:

- `{{LANG}}` ← `lang`
- `{{NAME}}` ← `name`
- `{{TAGLINE}}` ← `tagline`
- `{{LOCATION}}` ← `location`
- `{{PHONE_TEXT}}` ← `phone_text`
- `{{PHONE_HREF}}` ← `phone_href`
- `{{EMAIL_TEXT}}` ← `email_text`
- `{{EMAIL_HREF}}` ← `email_href`
- `{{PORTFOLIO_TEXT}}` ← `portfolio_text`
- `{{PORTFOLIO_HREF}}` ← `portfolio_href`
- `{{LETTER_BODY}}` ← `letter_body`

### Rendering Notes

- Header uses a code‑preamble block with mono font and line numbers; links are clickable.
- No recipient/company addresses or dates are shown.
- `letter_body` is rendered with `white-space: pre-wrap` to preserve newlines and paragraph spacing.
- Styles are shared with the resume via `../assets/styles/styles.css` and Google Fonts preloads.
