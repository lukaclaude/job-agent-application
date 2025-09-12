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