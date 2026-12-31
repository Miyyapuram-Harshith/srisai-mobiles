export function escapeHtml(value: unknown) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

export function spreadsheetText(value: unknown) {
  const text = String(value ?? '');
  return /^\s*[=+@-]/.test(text) ? "'" + text : text;
}

export function escapeCsv(value: unknown) {
  return '"' + spreadsheetText(value).replaceAll('"', '""') + '"';
}
