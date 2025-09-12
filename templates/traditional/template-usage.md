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