/** Add typed or pasted text to a tag list: splits on commas, semicolons and new
 * lines, drops a leading «#», and skips tags already there (any letter case). */
export function addTags(tags: string[], text: string): string[] {
  const out = [...tags]
  for (const part of text.split(/[,;\n]/)) {
    const tag = part.trim().replace(/^#\s*/, '').replace(/\s+/g, ' ')
    if (tag && !out.some(t => t.toLowerCase() === tag.toLowerCase())) out.push(tag)
  }
  return out
}
