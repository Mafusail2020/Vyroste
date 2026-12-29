/** Formats left alone: animation or vectors would be lost. */
const KEEP = ['image/gif', 'image/svg+xml']

function draw(source: ImageBitmap, scale: number, type: string): Promise<Blob | null> {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(source.width * scale)
  canvas.height = Math.round(source.height * scale)
  const ctx = canvas.getContext('2d')!
  if (type === 'image/jpeg') {   // JPEG has no transparency: without this it turns black
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  return new Promise(resolve => canvas.toBlob(resolve, type, 0.85))
}

/** Make a photo small enough for the site: the longer side at most `maxSide` px,
 * re-encoded as `type`. Rejects when the browser can't read the picture (HEIC). */
export async function shrinkImage(
  file: File, type: 'image/webp' | 'image/jpeg' = 'image/webp', maxSide = 1600,
): Promise<File> {
  if (KEEP.includes(file.type)) return file
  const source = await createImageBitmap(file)
  const scale = Math.min(1, maxSide / Math.max(source.width, source.height))
  let blob = await draw(source, scale, type)
  // Safari can't write WebP and answers with a (big) PNG.
  if (blob?.type !== type) blob = await draw(source, scale, 'image/jpeg')
  source.close()
  if (!blob || (scale === 1 && blob.size >= file.size)) return file
  const name = file.name.replace(/\.[^.]*$/, '') || 'image'
  return new File([blob], `${name}.${blob.type === 'image/webp' ? 'webp' : 'jpg'}`, { type: blob.type })
}
