import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { installInlineDecoder } from '../src/inlineDecoder'
import { lazyLoad } from '../src/lazyLoad'
import { createPngDataUri } from '../src/thumbhash'
import { BLURHASH, createImageUrl, makeLazyImg, recordSourceValues, THUMBHASH } from './fixtures'

const PLACEHOLDER = createPngDataUri(THUMBHASH)

beforeAll(() => {
  // The parsed documents run the decoder from their first script, as an inlined one would.
  Object.assign(window, { installInlineDecoder })
})

afterEach(() => {
  document.body.innerHTML = ''
})

describe('installInlineDecoder', () => {
  it('decodes a parsed image before the parser runs the next script', async () => {
    const frame = await parseDocument(`
      <img data-thumbhash="${THUMBHASH}">
      <script>window.sourceAtNextScript = document.querySelector('img').getAttribute('src')</script>
    `)

    expect((frame.window as any).sourceAtNextScript).toMatch(placeholderPattern())
  })

  it('keeps the src and data-thumbhash of an image with its own src', async () => {
    const frame = await parseDocument(`<img src="real.jpg" data-thumbhash="${THUMBHASH}">`)
    const image = frame.document.querySelector('img')!

    expect(image.getAttribute('src')).toBe('real.jpg')
    expect(image.dataset.thumbhash).toBe(THUMBHASH)
  })

  it('gives two images with the same hash distinct placeholder URLs', async () => {
    const frame = await parseDocument(`
      <img data-thumbhash="${THUMBHASH}">
      <img data-thumbhash="${THUMBHASH}">
    `)
    const [first, second] = frame.document.querySelectorAll('img')

    expect(first!.getAttribute('src')).toMatch(placeholderPattern())
    expect(second!.getAttribute('src')).toMatch(placeholderPattern())
    expect(first!.getAttribute('src')).not.toBe(second!.getAttribute('src'))
  })

  it('skips an invalid hash and decodes the next image', async () => {
    const frame = await parseDocument(`
      <img data-thumbhash="!">
      <img data-thumbhash="${THUMBHASH}">
    `)
    const [invalid, valid] = frame.document.querySelectorAll('img')

    expect(invalid!.hasAttribute('src')).toBe(false)
    expect(invalid!.dataset.thumbhash).toBe('!')
    expect(valid!.getAttribute('src')).toMatch(placeholderPattern())
  })

  it('decodes an image nested in a subtree inserted during parsing before deferred scripts run', async () => {
    const frame = await parseDocument(`
      <script>document.body.insertAdjacentHTML('beforeend', '<div><img data-thumbhash="${THUMBHASH}"></div>')</script>
      <script type="module">window.sourceAtDeferredScript = document.querySelector('img').getAttribute('src')</script>
    `)

    expect((frame.window as any).sourceAtDeferredScript).toMatch(placeholderPattern())
  })

  it('leaves an image a deferred script inserts without a src', async () => {
    const frame = await parseDocument(`
      <script type="module">document.body.insertAdjacentHTML('beforeend', '<img data-thumbhash="${THUMBHASH}">')</script>
    `)

    expect(frame.document.querySelector('img')!.hasAttribute('src')).toBe(false)
  })

  it('decodes the images of an already parsed document at once', () => {
    const image = makeLazyImg({ dataThumbhash: THUMBHASH })
    document.body.append(image)

    installInlineDecoder(document)

    expect(image.getAttribute('src')).toMatch(placeholderPattern())
  })

  it('lets lazyLoad with hash decoding keep the placeholder of an image with both hashes and load it in the viewport', async () => {
    const url = createImageUrl()
    const image = makeLazyImg({ dataSrc: url, dataThumbhash: THUMBHASH, dataBlurhash: BLURHASH })
    document.body.append(image)
    installInlineDecoder(document)
    const placeholderSource = image.getAttribute('src')
    await expect.poll(() => image.complete).toBe(true)
    const sourceValues = recordSourceValues(image)

    await new Promise<void>((resolve) => lazyLoad(image, { onImageLoad: () => resolve() }))

    expect(sourceValues()).toEqual([placeholderSource, url])
  }, 2000)
})

async function parseDocument(body: string): Promise<{ window: Window; document: Document }> {
  const iframe = document.createElement('iframe')
  iframe.srcdoc = `<!doctype html><script>parent.installInlineDecoder(document)</script><body>${body}`
  const loaded = new Promise((resolve) => iframe.addEventListener('load', resolve, { once: true }))
  document.body.append(iframe)
  await loaded
  return { window: iframe.contentWindow!, document: iframe.contentDocument! }
}

function placeholderPattern(): RegExp {
  return new RegExp(`^${RegExp.escape(PLACEHOLDER)}#i\\d+$`)
}
