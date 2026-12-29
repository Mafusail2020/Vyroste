import { Extension, type Editor } from '@tiptap/react'
import { Plugin } from '@tiptap/pm/state'
import type { Transaction } from '@tiptap/pm/state'
import { toast } from 'react-hot-toast'
import api from './api'
import { shrinkImage } from './shrinkImage'

interface ImageFilesOptions {
  uploadUrl: string
  /** Called with true when an upload starts and false when it ends. */
  onUploading?: (busy: boolean) => void
}

/** Shrink and upload pictures, then put them where the caret was, even if the
 * author keeps typing in the meantime. */
export async function insertImages(
  editor: Editor, files: File[], at: number, { uploadUrl, onUploading }: ImageFilesOptions,
) {
  let pos = at
  const follow = ({ transaction }: { transaction: Transaction }) => { pos = transaction.mapping.map(pos) }
  editor.on('transaction', follow)
  const note = toast.loading('Завантажуємо зображення…')
  onUploading?.(true)
  try {
    for (const file of files) {
      const small = await shrinkImage(file)
      const fd = new FormData()
      fd.append('file', small)
      const r = await api.post<{ url: string }>(uploadUrl, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      if (editor.isDestroyed) return
      editor.commands.insertContentAt(
        pos, { type: 'image', attrs: { src: r.data.url } }, { updateSelection: false },
      )
    }
  } catch {
    toast.error('Не вдалось завантажити зображення. Спробуйте JPG або PNG до 5 МБ.')
  } finally {
    editor.off('transaction', follow)
    toast.dismiss(note)
    onUploading?.(false)
  }
}

const imagesIn = (data: DataTransfer | null) =>
  Array.from(data?.files ?? []).filter(f => f.type.startsWith('image/'))

const htmlText = (html: string) =>
  new DOMParser().parseFromString(html, 'text/html').body.textContent?.trim() ?? ''

/** Pictures pasted (Ctrl+V) or dropped into the text. */
export const ImageFiles = Extension.create<ImageFilesOptions>({
  name: 'imageFiles',
  addOptions() {
    return { uploadUrl: '' }
  },
  addProseMirrorPlugins() {
    const { editor, options } = this
    return [new Plugin({
      props: {
        handlePaste(view, event) {
          const files = imagesIn(event.clipboardData)
          // Word and Excel add a picture of the copied text or table: keep the text then.
          if (files.length === 0 || htmlText(event.clipboardData!.getData('text/html'))) return false
          if (!view.state.selection.empty) editor.commands.deleteSelection()
          insertImages(editor, files, view.state.selection.from, options)
          return true
        },
        handleDrop(view, event, _slice, moved) {
          if (moved || !event.dataTransfer?.files.length) return false
          // Always ours: otherwise the browser opens the file and the text is lost.
          event.preventDefault()
          const files = imagesIn(event.dataTransfer)
          if (files.length === 0) { toast.error('Сюди можна перетягнути лише зображення'); return true }
          const at = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos
          insertImages(editor, files, at ?? view.state.doc.content.size, options)
          return true
        },
      },
    })]
  },
})
