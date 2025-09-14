# Traditional Template Suite Usage Guide

This directory contains a set of templates for generating a traditional-style, printable resume and cover letter. The system is designed to be used by an automated agent.

## File Structure

- **/resume**: Contains the resume template and its data.
  - `template.html`: The master HTML template for the resume.
  - `resume_en.json`: Data for the English resume.
  - `resume_da.json`: Data for the Danish resume.
- **/cover_letter**: Contains the cover letter template and its data.
  - `template.html`: The master HTML template for the cover letter.
  - `cover_letter_en.json`: Data for the English cover letter.
  - `cover_letter_da.json`: Data for the Danish cover letter.
- **/assets**: Contains shared assets.
  - `styles/styles.css`: The stylesheet for both the resume and cover letter.
  - `CV files/`: Directory for images.

## Agent Workflow

To generate a document (resume or cover letter):

1.  **Choose the document and language**.
2.  **Read the appropriate template**: e.g., `resume/template.html`.
3.  **Read the corresponding data file**: e.g., `resume/resume_en.json`.
4.  **Populate the template**:
    - Parse the JSON data.
    - Perform a find-and-replace for all `{{PLACEHOLDER}}` values in the template string with the values from the JSON file.
    - For lists, loop through the JSON array to generate and concatenate the HTML for each item.
5.  **Save the output**: Save the populated HTML to a new file (e.g., `output/resume_traditional_en.html`).

The resulting HTML file is static and ready to be printed to PDF.

## Cover Letter (Traditional)

The traditional cover letter matches the resume’s clean typography and contact styling. It presents a single‑column layout with a prominent name, a tagline, and a contact grid with icons. It omits recipient address blocks and dates for digital submissions.

### Data Schema

Use the following keys in `cover_letter_en.json` or `cover_letter_da.json`:

- `lang`: Document language code (e.g., `en`, `da`).
- `name`: Candidate name (large, bold header style).
- `tagline`: Short tagline beneath the name (uppercase, muted).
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

- The header copies the resume’s contact design: icons, hover accent, and a grid layout; on the cover letter it’s adapted for a light background.
- No recipient/company addresses or dates are shown.
- `letter_body` is rendered with `white-space: pre-wrap` to preserve newlines and paragraph spacing.
- Styles are shared with the resume via `../assets/styles/styles.css`.
