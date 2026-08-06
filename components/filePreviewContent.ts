export function formatPreviewContent(content: string, fileName: string, fileType: string): string {
  if (fileType !== 'json' && !fileName.toLowerCase().endsWith('.json')) return content;

  try {
    return JSON.stringify(JSON.parse(content), null, 2);
  } catch {
    return content;
  }
}
