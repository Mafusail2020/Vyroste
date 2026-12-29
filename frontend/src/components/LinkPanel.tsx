import { useState } from 'react'
import { useEditorState, type Editor } from '@tiptap/react'
import { internalPath } from '../lib/tiptap'

export interface LinkTarget {
  id: string
  title: string
  slug: string
  published: boolean
}

/** The address typed by the author, ready for a link, or null if it isn't one. */
function asAddress(text: string): string | null {
  const t = text.trim()
  if (/\s/.test(t)) return null
  if (/^(https?:\/\/.|mailto:.|tel:.|\/(?!\/))/i.test(t)) return internalPath(t) ?? t
  if (/^[\p{L}\d-]+(\.[\p{L}\d-]+)*\.\p{L}{2,}([/?#]\S*)?$/u.test(t)) {
    const url = `https://${t}`
    return internalPath(url) ?? url
  }
  return null
}

/** Drops down from the editor toolbar: link the selected text to one of our
 * articles (found by title) or to any address. With nothing selected, the
 * article title is put into the text as a link. */
export default function LinkPanel({ editor, targets, onClose }: {
  editor: Editor
  targets: LinkTarget[]
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const { empty, selected, current } = useEditorState({
    editor,
    selector: ({ editor }) => {
      const { from, to, empty } = editor.state.selection
      return {
        empty,
        selected: editor.state.doc.textBetween(from, to, ' ').trim(),
        current: editor.isActive('link') ? String(editor.getAttributes('link').href ?? '') : null,
      }
    },
  })

  const address = asAddress(query)
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const found = address ? [] : targets.filter(t => words.every(w => t.title.toLowerCase().includes(w))).slice(0, 8)

  function apply(href: string, title: string) {
    const chain = editor.chain().focus()
    if (current !== null) chain.extendMarkRange('link').setLink({ href })
    else if (!empty) chain.setLink({ href })
    else {
      chain
        .insertContent({ type: 'text', text: title, marks: [{ type: 'link', attrs: { href } }] })
        .unsetMark('link')   // what is typed next is plain text
    }
    chain.run()
    onClose()
  }

  // The address of a draft still changes with its title, so link it by id.
  const applyArticle = (t: LinkTarget) => apply(`/knowledge/${t.published ? t.slug : t.id}`, t.title)

  return (
    <div className="absolute left-0 right-0 top-full z-20 bg-white border border-gray-300 rounded-b-xl shadow-lg p-3 space-y-2"
      onKeyDown={e => { if (e.key === 'Escape') { onClose(); editor.commands.focus() } }}>
      <p className="text-xs text-gray-500">
        {current !== null ? <>Зараз посилання веде на <b className="break-all">{current}</b></>
          : selected ? <>Посиланням стане: <b>«{selected.length > 60 ? `${selected.slice(0, 60)}…` : selected}»</b></>
            : 'Текст не виділено, тому в статтю вставиться назва обраної статті.'}
      </p>
      <div className="flex flex-wrap gap-2">
        <input
          autoFocus type="text" value={query} onChange={e => setQuery(e.target.value)}
          onKeyDown={e => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            if (address) apply(address, address)
            else if (words.length && found[0]) applyArticle(found[0])
          }}
          placeholder="Назва статті або адреса https://…" aria-label="Назва статті або адреса"
          className="flex-1 min-w-48 border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:border-forest"
        />
        {address && (
          <button type="button" onClick={() => apply(address, address)}
            className="px-3 py-2 rounded bg-forest text-white text-sm font-semibold">Вставити адресу</button>
        )}
        {current !== null && (
          <button type="button"
            onClick={() => { editor.chain().focus().extendMarkRange('link').unsetLink().run(); onClose() }}
            className="px-3 py-2 rounded border border-gray-300 text-sm font-semibold text-gray-700 hover:bg-gray-100">
            Прибрати посилання
          </button>
        )}
        <button type="button" onClick={onClose}
          className="px-3 py-2 rounded border border-gray-300 text-sm text-gray-600 hover:bg-gray-100">Закрити</button>
      </div>
      {!address && (
        <ul className="max-h-64 overflow-y-auto divide-y divide-gray-100">
          {found.map(t => (
            <li key={t.id}>
              <button type="button" onClick={() => applyArticle(t)}
                className="w-full px-2 py-2 text-left text-sm text-gray-700 hover:bg-gray-100">
                {t.title}
                {!t.published && <span className="ml-2 text-xs text-gray-500">(чернетка: посилання запрацює після публікації)</span>}
              </button>
            </li>
          ))}
          {found.length === 0 && <li className="px-2 py-2 text-sm text-gray-500">Статей не знайдено</li>}
        </ul>
      )}
    </div>
  )
}
