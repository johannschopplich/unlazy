import { createPngDataUri } from './thumbhash'
import { withUniqueFragment } from './utils'

/**
 * Decodes the `data-thumbhash` of every `<img>` without sources into its `src`
 * as the parser inserts it, so placeholders show before a deferred `lazyLoad`
 * bundle runs. Once the HTML has parsed, it decodes the images the observer
 * missed: those of the last records, which `disconnect` drops, and those inside
 * an inserted subtree, which reports only its root.
 */
export function installInlineDecoder(document: Document): void {
  if (document.readyState !== 'loading') {
    decodeImages(document)
    return
  }

  const observer = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if ((node as Element).localName === 'img') decodeImage(node as HTMLImageElement)
      }
    }
  })
  observer.observe(document.documentElement, { childList: true, subtree: true })

  // The first change leaves `loading` before deferred scripts run, unlike
  // `DOMContentLoaded`, which fires after them.
  document.addEventListener(
    'readystatechange',
    () => {
      observer.disconnect()
      decodeImages(document)
    },
    { once: true },
  )
}

function decodeImages(document: Document): void {
  for (const image of document.querySelectorAll<HTMLImageElement>('img[data-thumbhash]'))
    decodeImage(image)
}

function decodeImage(image: HTMLImageElement): void {
  const hash = image.dataset.thumbhash
  if (!hash || image.hasAttribute('src') || image.hasAttribute('srcset')) return

  let placeholder: string
  try {
    placeholder = createPngDataUri(hash)
  } catch {
    // An invalid hash stays for a development `lazyLoad` to log.
    return
  }

  image.src = withUniqueFragment(placeholder, 'i')
  // Without either hash, `lazyLoad` skips its own decode and keeps this
  // placeholder, which a remaining `data-blurhash` would replace.
  image.removeAttribute('data-thumbhash')
  image.removeAttribute('data-blurhash')
}
