# Resume Template Usage Guide

This directory contains a set of files for generating a dynamic, printable resume. The system is designed to be used by an automated agent.

## File Structure

- `template.html`: The master HTML template. It contains placeholders like `{{NAME}}` for content.
- `resume_en.json`: The data file for the English version of the resume.
- `resume_da.json`: The data file for the Danish version of the resume.
- `styles/cv.css`: The stylesheet for the resume.
- `CV files/`: A directory containing assets like images.

## Agent Workflow

To generate a final resume, the agent should follow these steps:

1.  **Choose a language**: Decide whether to generate the English or Danish resume.
2.  **Read the template**: Load the content of `template.html`.
3.  **Read the data file**: Load the content of the corresponding JSON file (`resume_en.json` or `resume_da.json`).
4.  **Populate the template**:
    - Parse the JSON data.
    - Perform a find-and-replace for all `{{PLACEHOLDER}}` values in the template string with the corresponding values from the JSON file.
    - For lists (like experience, education, skills), the agent needs to loop through the JSON array, generate the appropriate HTML for each item, and concatenate the results. This entire HTML block then replaces the list placeholder (e.g., `{{EXPERIENCE_LIST}}`).
5.  **Save the output**: Save the fully populated HTML content to a new file (e.g., `output/resume_en.html`).

The resulting HTML file is static, self-contained (in terms of content), and ready to be opened in a browser and printed to PDF.
