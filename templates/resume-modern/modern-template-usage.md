# Modern Resume Template Usage Guide

This directory contains a set of files for generating a dynamic, printable "dev-folio" style resume. The system is designed to be used by an automated agent.

## File Structure

- `template-modern.html`: The master HTML template for the modern design. It contains placeholders like `{{NAME}}`.
- `resume_en.json`: The data file for the English version, containing an expanded data structure.
- `resume_da.json`: The data file for the Danish version, containing an expanded data structure.
- `styles/modern.css`: The stylesheet for this specific template.
- `CV files/`: A directory containing assets (headshot, QR code SVG).

## Agent Workflow

The workflow is the same as the traditional template:

1.  **Choose a language**: Decide whether to generate the English or Danish resume.
2.  **Read the template**: Load the content of `template-modern.html`.
3.  **Read the data file**: Load the content of the corresponding local JSON file (`resume_en.json` or `resume_da.json`).
4.  **Populate the template**:
    - Parse the JSON data.
    - Perform a find-and-replace for all `{{PLACEHOLDER}}` values.
    - For lists (experience, education, strengths), generate the HTML for each item and replace the list placeholder.
    - **Special Note**: This template uses a `technical_skills` object in the JSON. The agent should loop through each `category` and then loop through the `skills` within that category to generate the skill meter bars.

5.  **Save the output**: Save the fully populated HTML content to a new file (e.g., `output/resume_modern_en.html`).

The resulting HTML file is static and ready to be printed to PDF.
