import StarterKit from '@tiptap/starter-kit'
import Image from '@tiptap/extension-image'
import Link from '@tiptap/extension-link'
import { TableKit } from '@tiptap/extension-table'
import { generateHTML } from '@tiptap/html'
import type { JSONContent } from '@tiptap/react'

const siteHost = (url: string) => new URL(url).host.replace(/^www\./, '')
const SITE_HOST = siteHost(import.meta.env.VITE_SITE_URL || 'https://vyroste.com.ua')

/** Path of a link to our own site («/knowledge/…»), or null for other sites. */
export function internalPath(href: string): string | null {
  if (/^\/(?!\/)/.test(href)) return href
  try {
    const url = new URL(href)
    return /^https?:$/.test(url.protocol) && siteHost(href) === SITE_HOST
      ? url.pathname + url.search + url.hash
      : null
  } catch {
    return null
  }
}

// Links open in a new tab with rel=nofollow by default. Links to our own pages
// must not: they open in place, and search engines should follow them.
const ArticleLink = Link.extend({
  renderHTML(props) {
    const [tag, attrs, hole] = this.parent!(props) as [string, Record<string, unknown>, 0]
    if (internalPath(String(attrs.href ?? ''))) {
      delete attrs.target
      delete attrs.rel
    }
    return [tag, attrs, hole]
  },
}).configure({ openOnClick: false })

// Extensions shared by the editor and the read-time HTML renderer so both
// agree on the document schema. (Placeholder is editor-only, added there.)
// Without the table nodes the editor silently turns every pasted cell into a paragraph.
export const articleExtensions = [
  StarterKit.configure({ link: false }),
  ArticleLink,
  Image,
  // The wrapper lets wide tables scroll sideways on phones.
  TableKit.configure({ table: { resizable: false, renderWrapper: true } }),
]

/** Render a stored TipTap document (JSONB) to HTML for the reading view. */
export function renderArticleHtml(doc: JSONContent | null | undefined): string {
  if (!doc || typeof doc !== 'object' || !('type' in doc)) return ''
  try {
    return generateHTML(doc as JSONContent, articleExtensions)
  } catch {
    return ''
  }
}

/** Pull plain headings (H2/H3) out of a doc for the table of contents. */
export interface TocItem { id: string; text: string; level: number }

export function extractToc(doc: JSONContent | null | undefined): TocItem[] {
  const items: TocItem[] = []
  function walk(node: JSONContent) {
    if (node.type === 'heading' && (node.attrs?.level === 2 || node.attrs?.level === 3)) {
      const text = (node.content ?? []).map(c => c.text ?? '').join('')
      if (text) items.push({ id: slugifyHeading(text), text, level: node.attrs.level })
    }
    ;(node.content ?? []).forEach(walk)
  }
  if (doc && typeof doc === 'object' && 'content' in doc) walk(doc as JSONContent)
  return items
}

export function slugifyHeading(text: string): string {
  return 'h-' + text.toLowerCase().replace(/\s+/g, '-').replace(/[^\wа-яіїєґ-]/gi, '').slice(0, 50)
}
