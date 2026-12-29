import { useRef } from 'react'
import { useEditor, useEditorState, EditorContent, type Editor, type JSONContent } from '@tiptap/react'
import Placeholder from '@tiptap/extension-placeholder'
import { toast } from 'react-hot-toast'
import api from '../lib/api'
import { articleExtensions } from '../lib/tiptap'
import { looksLikeMarkdown, markdownToHtml } from '../lib/markdownPaste'

interface Props {
  initialContent: JSONContent | null
  onChange: (doc: JSONContent) => void
  uploadUrl?: string
  placeholder?: string
  /** Tailwind `top-*` classes: where the toolbar sticks while a long text
   * scrolls. The default sits right under the site header (96px + border). */
  toolbarTop?: string
}

const NO_FORMAT = {
  bold: false, italic: false, h2: false, h3: false,
  bulletList: false, orderedList: false, blockquote: false, table: false,
}

function Btn({ on, active, children, label }: {
  on: () => void; active?: boolean; children: React.ReactNode; label: string
}) {
  return (
    <button
      type="button"
      title={label}
      onClick={on}
      className={`px-2.5 py-1 rounded text-sm font-semibold transition-colors ${
        active ? 'bg-forest text-white' : 'text-gray-600 hover:bg-gray-100'
      }`}
    >
      {children}
    </button>
  )
}

const Divider = () => <span className="w-px h-5 bg-gray-200 mx-1" />

// Remount (via `key`) when switching articles so the editor re-seeds content.
export default function TipTapEditor({
  initialContent, onChange, uploadUrl = '/api/knowledge/upload',
  placeholder = 'Почніть писати статтю…', toolbarTop = 'top-[97px]',
}: Props) {
  const fileRef = useRef<HTMLInputElement>(null)

  const editor = useEditor({
    extensions: [
      ...articleExtensions,
      Placeholder.configure({ placeholder }),
    ],
    content: initialContent && 'type' in initialContent ? initialContent : '',
    onUpdate: ({ editor }) => onChange(editor.getJSON()),
    editorProps: {
      attributes: { class: 'prose-article min-h-[320px] focus:outline-none px-4 py-3' },
      // Keep the caret clear of the site header + sticky toolbar when scrolling to it.
      scrollThreshold: { top: 200, bottom: 40, left: 0, right: 0 },
      scrollMargin: { top: 220, bottom: 60, left: 0, right: 0 },
      // «Copy» buttons of AI chats put Markdown on the clipboard as plain text.
      // Rich (HTML) clipboards keep the editor's own handling.
      handlePaste: (view, event) => {
        const clip = event.clipboardData
        const text = clip?.getData('text/plain') ?? ''
        if (clip?.getData('text/html') || view.state.selection.$from.parent.type.spec.code) return false
        if (!looksLikeMarkdown(text)) return false
        markdownToHtml(text)
          .then(html => view.pasteHTML(html))
          .catch(() => view.pasteText(text))
        return true
      },
    },
  })

  // The editor object never changes identity, so read the toolbar state through
  // a selector to have the buttons follow the caret.
  const format = useEditorState({
    editor,
    selector: ({ editor }: { editor: Editor | null }) => editor ? {
      bold: editor.isActive('bold'),
      italic: editor.isActive('italic'),
      h2: editor.isActive('heading', { level: 2 }),
      h3: editor.isActive('heading', { level: 3 }),
      bulletList: editor.isActive('bulletList'),
      orderedList: editor.isActive('orderedList'),
      blockquote: editor.isActive('blockquote'),
      table: editor.isActive('table'),
    } : NO_FORMAT,
  }) ?? NO_FORMAT

  if (!editor) return null

  async function uploadImage(file: File) {
    const fd = new FormData()
    fd.append('file', file)
    try {
      const r = await api.post<{ url: string }>(uploadUrl, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      editor!.chain().focus().setImage({ src: r.data.url }).run()
    } catch {
      toast.error('Не вдалось завантажити зображення')
    }
  }

  return (
    // No overflow-hidden here: it would stop the toolbar from sticking.
    <div className="border-2 border-gray-200 rounded-xl focus-within:border-forest transition-colors">
      {/* Toolbar */}
      <div className={`sticky ${toolbarTop} z-10 rounded-t-[10px] border-b border-gray-200 bg-gray-50`}>
        <div className="flex flex-wrap items-center gap-0.5 px-2 py-1.5">
          <Btn label="Жирний" on={() => editor.chain().focus().toggleBold().run()} active={format.bold}><b>B</b></Btn>
          <Btn label="Курсив" on={() => editor.chain().focus().toggleItalic().run()} active={format.italic}><i>I</i></Btn>
          <Divider />
          <Btn label="Заголовок 2" on={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} active={format.h2}>H2</Btn>
          <Btn label="Заголовок 3" on={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} active={format.h3}>H3</Btn>
          <Divider />
          <Btn label="Список" on={() => editor.chain().focus().toggleBulletList().run()} active={format.bulletList}>• List</Btn>
          <Btn label="Нумерований" on={() => editor.chain().focus().toggleOrderedList().run()} active={format.orderedList}>1.</Btn>
          <Btn label="Цитата" on={() => editor.chain().focus().toggleBlockquote().run()} active={format.blockquote}>❝</Btn>
          <Divider />
          <Btn label="Зображення" on={() => fileRef.current?.click()}>🖼️</Btn>
          {!format.table && (
            <Btn label="Вставити таблицю"
              on={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}>
              Таблиця
            </Btn>
          )}
          <input
            ref={fileRef} type="file" accept="image/*" hidden
            onChange={e => { const f = e.target.files?.[0]; if (f) uploadImage(f); e.target.value = '' }}
          />
        </div>

        {/* Table tools: only while the caret is inside a table */}
        {format.table && (
          <div className="flex flex-wrap items-center gap-0.5 px-2 py-1 border-t border-gray-200">
            <span className="px-1.5 text-xs text-gray-500">Таблиця:</span>
            <Btn label="Додати рядок нижче" on={() => editor.chain().focus().addRowAfter().run()}>+ рядок</Btn>
            <Btn label="Додати стовпець праворуч" on={() => editor.chain().focus().addColumnAfter().run()}>+ стовпець</Btn>
            <Divider />
            <Btn label="Видалити рядок" on={() => editor.chain().focus().deleteRow().run()}>− рядок</Btn>
            <Btn label="Видалити стовпець" on={() => editor.chain().focus().deleteColumn().run()}>− стовпець</Btn>
            <Divider />
            <Btn label="Видалити всю таблицю" on={() => editor.chain().focus().deleteTable().run()}>Видалити</Btn>
          </div>
        )}
      </div>

      <EditorContent editor={editor} />
    </div>
  )
}
