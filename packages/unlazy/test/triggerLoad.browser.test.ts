import { describe, expect, it, vi } from 'vitest'
import { autoSizes, triggerLoad } from '../src/lazyLoad'
import { createImageUrl, fetchImageRequests, makePictureImg, TINY_PNG } from './fixtures'

describe('triggerLoad', () => {
  function loadPicture(picture: HTMLPictureElement, img: HTMLImageElement): Promise<void> {
    document.body.append(picture)
    return new Promise((resolve) =>
      triggerLoad(img, {
        onImageLoad: () => resolve(),
      }),
    )
  }

  it('invokes onImageLoad once for picture-wrapped images', async () => {
    const picture = document.createElement('picture')
    const img = document.createElement('img')
    img.dataset.src = TINY_PNG
    // Real apps via `lazyLoad` set `image.src = placeholder` before `triggerLoad` runs.
    img.src = TINY_PNG
    picture.appendChild(img)
    document.body.appendChild(picture)

    const calls: string[] = []

    await new Promise<void>((resolve) =>
      triggerLoad(img, {
        onImageLoad: (image) => {
          calls.push(image.src)
          resolve()
        },
      }),
    )

    expect(calls).toHaveLength(1)
    expect(img.dataset.src).toBeUndefined()
    expect(img.src).toBe(TINY_PNG)
  }, 2000)

  it('keeps the placeholder of a picture-wrapped image and sets data-error when its source fails to load', async () => {
    const { picture, img } = makePictureImg({
      dataSrc: createImageUrl(),
      sources: [
        {
          dataSrcset: createImageUrl({ status: '404' }),
        },
      ],
    })
    img.src = TINY_PNG
    document.body.appendChild(picture)

    await new Promise<void>((resolve) =>
      triggerLoad(img, {
        onImageError: () => resolve(),
      }),
    )
    await new Promise((resolve) => setTimeout(resolve, 100))

    expect(img.currentSrc).toBe(TINY_PNG)
    expect(img.hasAttribute('data-error')).toBe(true)
  }, 2000)

  it('fetches the source a picture-wrapped image selects once', async () => {
    const sourceUrl = createImageUrl()
    const { picture, img } = makePictureImg({
      dataSrc: createImageUrl(),
      sources: [
        {
          dataSrcset: sourceUrl,
        },
      ],
    })
    img.src = TINY_PNG
    document.body.appendChild(picture)

    await new Promise<void>((resolve) =>
      triggerLoad(img, {
        onImageLoad: () => resolve(),
      }),
    )

    expect(img.currentSrc).toBe(sourceUrl)
    expect(await fetchImageRequests(sourceUrl)).toHaveLength(1)
  }, 2000)

  it('switches the image to loading="eager" as it swaps in the source', async () => {
    const img = document.createElement('img')
    img.loading = 'lazy'
    img.dataset.src = createImageUrl()
    const { img: pictureImg } = makePictureImg({
      dataSrc: createImageUrl(),
    })

    const swaps = [img, pictureImg].map(
      (image) =>
        new Promise<void>((resolve) =>
          triggerLoad(image, {
            onImageLoad: () => resolve(),
          }),
        ),
    )

    expect([img.loading, pictureImg.loading]).toEqual(['lazy', 'lazy'])
    await Promise.all(swaps)
    expect([img.loading, pictureImg.loading]).toEqual(['eager', 'eager'])
  })

  it('cleanup cancels an in-flight standalone preload', async () => {
    const img = document.createElement('img')
    img.dataset.src = TINY_PNG
    document.body.appendChild(img)

    const onImageLoad = vi.fn()
    const cleanup = triggerLoad(img, { onImageLoad })
    cleanup()

    await new Promise((resolve) => setTimeout(resolve, 200))

    expect(onImageLoad).not.toHaveBeenCalled()
  })

  it('tolerates calling cleanup twice', () => {
    const img = document.createElement('img')
    img.dataset.src = TINY_PNG
    document.body.appendChild(img)

    const cleanup = triggerLoad(img, {
      onImageLoad: vi.fn(),
    })
    cleanup()
    expect(() => cleanup()).not.toThrow()
  })

  it('invokes onImageLoad once the visible image has loaded the real source', async () => {
    const url = createImageUrl()
    const img = document.createElement('img')
    img.crossOrigin = 'anonymous'
    img.src = TINY_PNG
    img.dataset.src = url
    document.body.appendChild(img)

    const loadedState = await new Promise((resolve) => {
      triggerLoad(img, {
        onImageLoad: (image) =>
          resolve({ currentSrc: image.currentSrc, isComplete: image.complete }),
      })
    })

    expect(loadedState).toEqual({ currentSrc: url, isComplete: true })
  }, 2000)

  it('fetches a crossorigin="anonymous" image once', async () => {
    const url = createImageUrl()
    const img = document.createElement('img')
    img.crossOrigin = 'anonymous'
    img.src = TINY_PNG
    img.dataset.src = url
    document.body.appendChild(img)

    await new Promise<void>((resolve) =>
      triggerLoad(img, {
        onImageLoad: () => resolve(),
      }),
    )

    expect(await fetchImageRequests(url)).toHaveLength(1)
  }, 2000)

  it('sends no Referer for referrerpolicy="no-referrer"', async () => {
    const url = createImageUrl()
    const img = document.createElement('img')
    img.referrerPolicy = 'no-referrer'
    img.src = TINY_PNG
    img.dataset.src = url
    document.body.appendChild(img)

    await new Promise<void>((resolve) =>
      triggerLoad(img, {
        onImageLoad: () => resolve(),
      }),
    )
    const requests = await fetchImageRequests(url)

    expect(requests.map((request) => request.referer)).toEqual([undefined])
  }, 2000)

  it('keeps the placeholder, sets data-error and dispatches error before onImageError when the image fails to load', async () => {
    const img = document.createElement('img')
    img.src = TINY_PNG
    img.dataset.src = createImageUrl({ status: '404' })
    document.body.appendChild(img)
    const events: string[] = []
    img.addEventListener('error', () => events.push('error'))

    await new Promise<void>((resolve) =>
      triggerLoad(img, {
        onImageError: () => {
          events.push('onImageError')
          resolve()
        },
      }),
    )

    expect(events).toEqual(['error', 'onImageError'])
    expect(img.getAttribute('src')).toBe(TINY_PNG)
    expect(img.hasAttribute('data-error')).toBe(true)
  }, 2000)

  it('invokes onImageError and marks data-error when the visible image fails after the preload', async () => {
    const img = document.createElement('img')
    img.src = TINY_PNG
    img.dataset.src = createImageUrl({ failAfter: '1' })
    document.body.appendChild(img)

    const failure = new Promise<void>((resolve) =>
      triggerLoad(img, {
        onImageError: () => resolve(),
      }),
    )
    // The visible image now misses the preloaded response and fetches again.
    img.crossOrigin = 'anonymous'
    await failure

    expect(img.hasAttribute('data-error')).toBe(true)
  }, 2000)

  it('applies the resolved data-sizes="auto" width to the visible image', async () => {
    const img = document.createElement('img')
    img.style.width = '300px'
    img.src = TINY_PNG
    img.dataset.sizes = 'auto'
    img.dataset.srcset = `${createImageUrl()} 300w, ${createImageUrl()} 600w`
    document.body.appendChild(img)

    await new Promise<void>((resolve) =>
      triggerLoad(img, {
        onImageLoad: () => resolve(),
      }),
    )

    expect(img.sizes).toBe('300px')
  }, 2000)

  it('keeps a data-sizes="auto" width resolved while the preload runs', async () => {
    const img = document.createElement('img')
    img.style.width = '300px'
    img.src = TINY_PNG
    img.dataset.sizes = 'auto'
    img.dataset.srcset = `${createImageUrl({ delay: '100' })} 300w, ${createImageUrl({ delay: '100' })} 600w`
    document.body.appendChild(img)

    const loaded = new Promise<void>((resolve) =>
      triggerLoad(img, {
        onImageLoad: () => resolve(),
      }),
    )
    img.style.width = '600px'
    autoSizes(img)
    await loaded

    expect(img.sizes).toBe('600px')
  }, 2000)

  it('swaps data-srcset to srcset for picture element child', async () => {
    const srcset = `${createImageUrl()} 1x, ${createImageUrl()} 2x`
    const { picture, img } = makePictureImg()
    img.dataset.srcset = srcset

    await loadPicture(picture, img)

    expect(img.srcset).toBe(srcset)
    expect(img.dataset.srcset).toBeUndefined()
  }, 2000)

  it('updates all source elements inside picture', async () => {
    const [avifUrl, webpUrl, url] = [createImageUrl(), createImageUrl(), createImageUrl()]
    const { picture, img, sources } = makePictureImg({
      dataSrc: url,
      sources: [
        { dataSrcset: avifUrl, type: 'image/avif' },
        { dataSrcset: webpUrl, type: 'image/webp' },
      ],
    })
    const [avifSource, webpSource] = sources as [HTMLSourceElement, HTMLSourceElement]

    await loadPicture(picture, img)

    expect(webpSource.srcset).toBe(webpUrl)
    expect(avifSource.srcset).toBe(avifUrl)
    expect(img.src).toBe(url)
  }, 2000)

  it('populates numeric sizes on data-sizes="auto" sources after lazy swap', async () => {
    const webpUrl = createImageUrl()
    const { picture, img, sources } = makePictureImg({
      dataSrc: createImageUrl(),
      sources: [{ dataSrcset: webpUrl, type: 'image/webp', dataSizes: 'auto' }],
    })
    const [source] = sources as [HTMLSourceElement]
    Object.defineProperty(img, 'offsetWidth', { value: 800, configurable: true })

    await loadPicture(picture, img)

    expect(source.srcset).toBe(webpUrl)
    expect(source.sizes).toBe('800px')
  }, 2000)

  it('preserves explicit source-level sizes when data-sizes is not "auto"', async () => {
    const webpUrl = createImageUrl()
    const { picture, img, sources } = makePictureImg({
      dataSrc: createImageUrl(),
      sources: [{ dataSrcset: webpUrl, type: 'image/webp' }],
    })
    const [source] = sources as [HTMLSourceElement]
    source.sizes = '50vw'

    await loadPicture(picture, img)

    expect(source.srcset).toBe(webpUrl)
    expect(source.sizes).toBe('50vw')
  }, 2000)
})
