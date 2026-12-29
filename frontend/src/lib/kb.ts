/* Knowledge base types + helpers shared by the public pages and the admin. */
import type { JSONContent } from '@tiptap/react'

export interface KbSub {
  id: string
  name: string
  /** Unique only inside its category. */
  slug: string
  /** Published articles in it. */
  article_count: number
}

export interface KbCategory {
  id: string
  name: string
  slug: string
  emoji: string | null
  description: string | null
  subs: KbSub[]
  article_count: number
  read_count: number
}

/** An article's place in the knowledge base. */
export interface KbTopics {
  category_ids: string[]
  subcategory_ids: string[]
}

export interface AdminArticle extends KbTopics {
  id: string
  title: string
  slug: string
  excerpt: string | null
  seo_description: string | null
  content: JSONContent
  cover_image: string | null
  tags: string[] | null
  published: boolean
  views: number
}

/** `/knowledge` address of a category or its subcategory. A subcategory without
 * articles leads to the whole category instead of an empty page. */
export function categoryLink(category: KbCategory, sub?: KbSub): string {
  const base = `/knowledge?category=${category.slug}`
  return sub && sub.article_count > 0 ? `${base}&sub=${sub.slug}` : base
}

/** «стаття / статті / статей» for a number. */
export function articlesWord(n: number): string {
  const d = n % 10, dd = n % 100
  if (d === 1 && dd !== 11) return 'стаття'
  if (d >= 2 && d <= 4 && (dd < 12 || dd > 14)) return 'статті'
  return 'статей'
}

/** Swap an item with its neighbour. */
export function moveItem<T>(list: T[], i: number, dir: -1 | 1): T[] {
  const j = i + dir
  if (j < 0 || j >= list.length) return list
  const next = [...list]
  ;[next[i], next[j]] = [next[j], next[i]]
  return next
}
