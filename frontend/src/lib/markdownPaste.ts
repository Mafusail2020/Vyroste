/** The dashes row under a Markdown table header: `|---|:--:|`. */
const TABLE_RULE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/m
const HEADING = /^#{1,6}\s+\S/m
const BOLD = /\*\*[^*\n]+\*\*/

/** True for text with Markdown that would otherwise be pasted as raw symbols. */
export function looksLikeMarkdown(text: string): boolean {
  return TABLE_RULE.test(text) || HEADING.test(text) || BOLD.test(text)
}

/** Convert Markdown to HTML for pasting. The editor schema drops anything it
 * doesn't know (scripts, handlers), so the result needs no sanitizing. The parser
 * loads on first use to stay out of the public bundle. */
export async function markdownToHtml(text: string): Promise<string> {
  const { marked } = await import('marked')
  return marked.parse(text, { gfm: true, async: false })
}
