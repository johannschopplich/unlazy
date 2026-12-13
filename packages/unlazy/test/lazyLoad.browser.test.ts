import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPngDataUri } from '../src/blurhash'
import { autoSizes, lazyLoad } from '../src/lazyLoad'
import {
  BLURHASH,
  createImageUrl,
  fetchImageRequests,
  makeLazyImg,
  makePictureImg,
  recordSourceValues,
  TINY_PNG,
} from './fixtures'

vi.mock('../src/blurhash', { spy: true })

let consoleError: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  consoleError.mockRestore()
  document.body.innerHTML = ''
  window.scrollTo(0, 0)
})

describe('lazyLoad', () => {
  it('logs an error when image has neither data-src nor data-srcset', () => {
    const img = makeLazyImg()

    lazyLoad(img)

    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining('Missing `data-src` or `data-srcset`'),
      img,
    )
  })

  it('ignores a native lazy image without data attributes by default', () => {
    const img = makeLazyImg()
    document.body.append(img)

    lazyLoad()

    expect(consoleError).not.toHaveBeenCalled()
    expect(img.hasAttribute('src')).toBe(false)
  })

  it('sets BlurHash placeholder on src when data-blurhash is present', () => {
    const img = makeLazyImg({ dataSrc: 'real.jpg', dataBlurhash: BLURHASH })

    lazyLoad(img)

    expect(img.src).toMatch(/^data:image\/png;base64,/)
  })

  it('preserves author-supplied src when no hash is set', () => {
    const img = makeLazyImg({ dataSrc: 'real.jpg' })
    img.src = 'data:image/webp;base64,AAAA'

    lazyLoad(img)

    expect(img.src).toBe('data:image/webp;base64,AAAA')
  })

  it('assigns a distinct placeholder src to each lazy image without a hash', () => {
    const a = makeLazyImg({ dataSrc: 'a.jpg' })
    const b = makeLazyImg({ dataSrc: 'b.jpg' })
    const c = makeLazyImg({ dataSrc: 'c.jpg' })

    lazyLoad([a, b, c])

    expect(a.src).not.toBe(b.src)
    expect(b.src).not.toBe(c.src)
    expect(a.src).not.toBe(c.src)
  })

  it('keeps a picture-wrapped image lazy while loading it', async () => {
    const { picture, img } = makePictureImg({
      dataSrc: createImageUrl(),
      sources: [
        {
          dataSrcset: createImageUrl(),
        },
      ],
    })
    document.body.append(picture)

    await new Promise<void>((resolve) =>
      lazyLoad(img, {
        onImageLoad: () => resolve(),
      }),
    )

    expect(img.loading).toBe('lazy')
  }, 2000)

  it('cleanup detaches the callbacks of a lazy image before they fire', async () => {
    const img = document.createElement('img')
    img.loading = 'lazy'
    img.dataset.src = TINY_PNG
    document.body.appendChild(img)
    const onLoad = vi.fn()

    const cleanup = lazyLoad(img, { onImageLoad: onLoad })
    cleanup()

    await new Promise((resolve) => setTimeout(resolve, 200))

    expect(onLoad).not.toHaveBeenCalled()
  })

  it('cleanup cancels the in-flight preload of a lazy image', async () => {
    const img = document.createElement('img')
    img.loading = 'lazy'
    img.dataset.src = TINY_PNG
    document.body.appendChild(img)
    const onLoad = vi.fn()

    const cleanup = lazyLoad(img, { onImageLoad: onLoad })

    // unlazy's load listener, registered first, starts the preload during the same dispatch.
    await new Promise<void>((resolve) =>
      img.addEventListener('load', () => resolve(), { once: true }),
    )

    cleanup()

    await new Promise((resolve) => setTimeout(resolve, 200))

    expect(onLoad).not.toHaveBeenCalled()
  })

  describe('eager priority path', () => {
    it('swaps data-src immediately on eager images', () => {
      const img = makeLazyImg({ loading: 'eager', dataSrc: 'hero.jpg' })

      lazyLoad(img)

      expect(img.src).toContain('hero.jpg')
      expect(img.dataset.src).toBeUndefined()
    })

    it('swaps data-src immediately on an image without a loading attribute', () => {
      const img = document.createElement('img')
      img.dataset.src = 'hero.jpg'

      lazyLoad(img)

      expect([img.getAttribute('src'), img.getAttribute('fetchpriority')]).toEqual([
        'hero.jpg',
        'high',
      ])
    })

    it('sets fetchpriority="high" on eager images when absent', () => {
      const img = makeLazyImg({ loading: 'eager', dataSrc: 'hero.jpg' })

      lazyLoad(img)

      expect(img.getAttribute('fetchpriority')).toBe('high')
    })

    it('respects an explicit fetchpriority value on eager images', () => {
      const img = makeLazyImg({ loading: 'eager', dataSrc: 'hero.jpg', fetchpriority: 'low' })

      lazyLoad(img)

      expect(img.getAttribute('fetchpriority')).toBe('low')
    })

    it('leaves fetchpriority untouched on lazy images', () => {
      const img = makeLazyImg({ loading: 'lazy', dataSrc: 'image.jpg' })

      lazyLoad(img)

      expect(img.hasAttribute('fetchpriority')).toBe(false)
    })

    it('selects eager images with data-src by default and skips those without', () => {
      const eager = makeLazyImg({ loading: 'eager', dataSrc: 'eager.jpg' })
      const eagerNoData = makeLazyImg({ loading: 'eager' })
      document.body.append(eager, eagerNoData)

      lazyLoad()

      expect(eager.getAttribute('fetchpriority')).toBe('high')
      expect(eager.src).toContain('eager.jpg')
      // Image without `data-src` is not in the selector, left untouched.
      expect(eagerNoData.hasAttribute('fetchpriority')).toBe(false)
    })

    it('skips the hash decode for eager images', () => {
      vi.mocked(createPngDataUri).mockClear()

      const img = makeLazyImg({ loading: 'eager', dataSrc: 'hero.jpg', dataBlurhash: BLURHASH })
      lazyLoad(img)

      expect(createPngDataUri).not.toHaveBeenCalled()
      expect(img.src).toContain('hero.jpg')
    })

    it('keeps the real sources of an eager image without data attributes and logs nothing', () => {
      const img = makeLazyImg({ loading: 'eager' })
      img.src = TINY_PNG
      img.srcset = `${TINY_PNG} 1x`
      img.sizes = '50vw'

      lazyLoad(img)

      expect(consoleError).not.toHaveBeenCalled()
      expect(img.getAttribute('fetchpriority')).toBe('high')
      expect([img.src, img.srcset, img.sizes]).toEqual([TINY_PNG, `${TINY_PNG} 1x`, '50vw'])
    })

    it('populates numeric sizes on data-sizes="auto" sources for eager picture-wrapped images', () => {
      const { img, sources } = makePictureImg({
        loading: 'eager',
        dataSrc: 'hero.jpg',
        sources: [{ dataSrcset: 'hero.webp', type: 'image/webp', dataSizes: 'auto' }],
      })
      const [source] = sources as [HTMLSourceElement]
      Object.defineProperty(img, 'offsetWidth', { value: 1200, configurable: true })

      lazyLoad(img)

      expect(source.srcset).toBe('hero.webp')
      expect(source.sizes).toBe('1200px')
    })

    it('reads every image width before the first sizes write', () => {
      const accesses: string[] = []
      const sizes = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'sizes')!
      const images = [1, 2].map(() => {
        const img = makeLazyImg({ dataSrc: TINY_PNG, dataSizes: 'auto', loading: 'eager' })
        Object.defineProperty(img, 'offsetWidth', {
          get() {
            accesses.push('read')
            return 800
          },
        })
        Object.defineProperty(img, 'sizes', {
          get: () => sizes.get!.call(img),
          set(value: string) {
            accesses.push('write')
            sizes.set!.call(img, value)
          },
        })
        return img
      })

      lazyLoad(images)

      expect(accesses).toEqual(['read', 'read', 'write', 'write'])
    })

    it('invokes onImageLoad for eager images', async () => {
      const img = document.createElement('img')
      img.loading = 'eager'
      img.dataset.src = TINY_PNG
      document.body.appendChild(img)

      await new Promise<void>((resolve) =>
        lazyLoad(img, {
          onImageLoad: () => resolve(),
        }),
      )

      expect(img.src).toBe(TINY_PNG)
      expect(img.dataset.src).toBeUndefined()
    }, 2000)

    it('marks an eager image with data-error when it fails to load', async () => {
      const img = document.createElement('img')
      img.loading = 'eager'
      img.dataset.src = createImageUrl({ status: '404' })
      document.body.appendChild(img)

      await new Promise<void>((resolve) =>
        lazyLoad(img, {
          onImageError: () => resolve(),
        }),
      )

      expect(img.hasAttribute('data-error')).toBe(true)
    }, 2000)

    it('ignores an error of a later source once an eager image has loaded', async () => {
      const img = document.createElement('img')
      img.loading = 'eager'
      img.dataset.src = TINY_PNG
      document.body.appendChild(img)
      const onImageError = vi.fn()

      await new Promise<void>((resolve) =>
        lazyLoad(img, {
          onImageLoad: () => resolve(),
          onImageError,
        }),
      )
      await new Promise((resolve) => {
        img.addEventListener('error', resolve, { once: true })
        img.src = createImageUrl({ status: '404' })
      })

      expect(onImageError).not.toHaveBeenCalled()
    }, 2000)

    it('cleanup detaches eager-priority callbacks before they fire', async () => {
      const img = document.createElement('img')
      img.loading = 'eager'
      img.dataset.src = TINY_PNG
      document.body.appendChild(img)

      const onLoad = vi.fn()
      const cleanup = lazyLoad(img, { onImageLoad: onLoad })
      cleanup()

      await new Promise((resolve) => setTimeout(resolve, 200))

      expect(onLoad).not.toHaveBeenCalled()
    })
  })

  it('keeps off-screen images unfetched beside a loaded image with the same hash and box until they scroll into view', async () => {
    const loadedImage = makeLazyImg({
      dataSrc: createImageUrl(),
      dataBlurhash: BLURHASH,
      width: 30,
      height: 20,
    })
    document.body.append(loadedImage)
    await new Promise<void>((resolve) =>
      lazyLoad(loadedImage, {
        onImageLoad: () => resolve(),
      }),
    )

    const spacer = document.createElement('div')
    spacer.style.height = '10000px'
    const urls = [createImageUrl(), createImageUrl(), createImageUrl()]
    const images = urls.map((url) =>
      makeLazyImg({
        dataSrc: url,
        dataBlurhash: BLURHASH,
        width: 30,
        height: 20,
      }),
    )
    document.body.append(spacer, ...images)
    const loads = images.map(
      (image) =>
        new Promise<void>((resolve) =>
          lazyLoad(image, {
            onImageLoad: () => resolve(),
          }),
        ),
    )
    await new Promise((resolve) => setTimeout(resolve, 300))
    const requestCounts = await Promise.all(
      urls.map(async (url) => (await fetchImageRequests(url)).length),
    )

    expect(requestCounts).toEqual([0, 0, 0])

    images[0]!.scrollIntoView()
    await Promise.all(loads)
  }, 5000)

  it('keeps the source of an off-screen picture whose image shows only a placeholder unfetched until it scrolls into view', async () => {
    const spacer = document.createElement('div')
    spacer.style.height = '10000px'
    const url = createImageUrl()
    const { picture, img } = makePictureImg({
      sources: [
        {
          dataSrcset: url,
        },
      ],
    })
    // A fragment of its own keeps the placeholder from loading at once, as an
    // image already loaded in the document would.
    img.src = `${TINY_PNG}#${crypto.randomUUID()}`
    document.body.append(spacer, picture)

    const loaded = new Promise<void>((resolve) =>
      lazyLoad(img, {
        onImageLoad: () => resolve(),
      }),
    )
    await new Promise((resolve) => setTimeout(resolve, 300))

    expect(await fetchImageRequests(url)).toHaveLength(0)

    img.scrollIntoView()
    await loaded
  }, 5000)

  describe('preload', () => {
    it('shows the hash placeholder while loading an off-screen image', async () => {
      const spacer = document.createElement('div')
      spacer.style.height = '10000px'
      const url = createImageUrl()
      const img = makeLazyImg({ dataSrc: url, dataBlurhash: BLURHASH })
      document.body.append(spacer, img)

      const loadedImage = new Promise<HTMLImageElement>((resolve) =>
        lazyLoad(img, {
          preload: true,
          onImageLoad: resolve,
        }),
      )
      const placeholderSource = img.src

      expect(placeholderSource).toMatch(/^data:image\/png;base64,/)
      expect((await loadedImage).currentSrc).toBe(url)
    }, 2000)

    it('shows the hash placeholder when called again after cleanup', () => {
      const img = makeLazyImg({
        dataSrc: createImageUrl({ delay: '200' }),
        dataBlurhash: BLURHASH,
      })
      document.body.append(img)

      lazyLoad(img, { preload: true })()
      lazyLoad(img, { preload: true })

      expect(img.getAttribute('src')).toMatch(/^data:image\/png;base64,/)
    })
  })

  it('decodes the hash placeholder of an image with hold and loads nothing', async () => {
    const src = createImageUrl()
    const img = makeLazyImg({ loading: 'eager', dataSrc: src, dataBlurhash: BLURHASH })
    document.body.append(img)

    lazyLoad(img, { hold: true })
    await new Promise((resolve) => setTimeout(resolve, 100))

    expect(img.getAttribute('src')).toMatch(/^data:image\/png/)
    expect(await fetchImageRequests(src)).toEqual([])
  })

  it('decodes the hash placeholder of an image without sources with hold', () => {
    const img = makeLazyImg({ loading: 'eager', dataBlurhash: BLURHASH })

    lazyLoad(img, { hold: true })

    expect(img.getAttribute('src')).toMatch(/^data:image\/png/)
  })

  it('keeps the loaded source of an image called again with hold', async () => {
    const url = createImageUrl()
    const img = makeLazyImg({ loading: 'eager', dataSrc: url })
    document.body.append(img)

    let cleanup!: () => void
    await new Promise<void>((resolve) => {
      cleanup = lazyLoad(img, {
        onImageLoad: () => resolve(),
      })
    })
    cleanup()
    lazyLoad(img, { hold: true, hash: BLURHASH })

    expect(img.src).toBe(url)
  }, 2000)

  describe('real sources', () => {
    it('invokes onImageLoad for an image that loaded its src before the call', async () => {
      const img = makeLazyImg({ loading: 'eager' })
      await settleSource(img, createImageUrl())
      const onImageLoad = vi.fn()

      lazyLoad(img, { onImageLoad })

      await expect.poll(() => onImageLoad).toHaveBeenCalledWith(img)
    })

    it('marks an image whose src failed before the call with data-error and invokes onImageError', async () => {
      const img = makeLazyImg({ loading: 'eager' })
      await settleSource(img, createImageUrl({ status: '404' }))
      const onImageError = vi.fn()

      lazyLoad(img, { onImageError })

      await expect.poll(() => onImageError).toHaveBeenCalledOnce()
      expect(img.hasAttribute('data-error')).toBe(true)
    })

    it('invokes onImageLoad for an image whose src is still loading', async () => {
      const img = makeLazyImg({ loading: 'eager' })
      img.src = createImageUrl({ delay: '100' })
      document.body.append(img)

      await new Promise<void>((resolve) =>
        lazyLoad(img, {
          onImageLoad: () => resolve(),
        }),
      )
    }, 2000)

    it('leaves an image silent when called again after reporting its outcome', async () => {
      const img = makeLazyImg({ loading: 'eager' })
      await settleSource(img, createImageUrl())
      const onImageLoad = vi.fn()

      let cleanup!: () => void
      await new Promise<void>((resolve) => {
        cleanup = lazyLoad(img, {
          onImageLoad: () => resolve(),
        })
      })
      cleanup()
      lazyLoad(img, { onImageLoad })
      await new Promise((resolve) => setTimeout(resolve, 100))

      expect(onImageLoad).not.toHaveBeenCalled()
    }, 2000)

    it('cleanup stops the report of an image that loaded its src before the call', async () => {
      const img = makeLazyImg({ loading: 'eager' })
      await settleSource(img, createImageUrl())
      const onImageLoad = vi.fn()

      lazyLoad(img, { onImageLoad })()
      await new Promise((resolve) => setTimeout(resolve, 100))

      expect(onImageLoad).not.toHaveBeenCalled()
    })

    it('leaves an image silent when called again after a sizes change selects another srcset candidate', async () => {
      const smallUrl = createImageUrl()
      const largeUrl = createImageUrl()
      const img = makeLazyImg({ loading: 'eager' })
      img.sizes = '100px'
      img.srcset = `${smallUrl} 100w, ${largeUrl} 1000w`
      await settleSource(img, smallUrl)
      const onImageLoad = vi.fn()

      let cleanup!: () => void
      await new Promise<void>((resolve) => {
        cleanup = lazyLoad(img, {
          onImageLoad: () => resolve(),
        })
      })
      cleanup()
      expect(img.currentSrc).toBe(smallUrl)
      await new Promise((resolve) => {
        img.addEventListener('load', resolve, { once: true })
        img.sizes = '1000px'
      })
      lazyLoad(img, { onImageLoad })
      await new Promise((resolve) => setTimeout(resolve, 100))

      expect(img.currentSrc).toBe(largeUrl)
      expect(onImageLoad).not.toHaveBeenCalled()
    }, 2000)

    it('invokes onImageLoad for an eager image beside a picture source with an empty data-srcset', async () => {
      const picture = document.createElement('picture')
      const source = document.createElement('source')
      source.dataset.srcset = ''
      const img = makeLazyImg({ loading: 'eager' })
      picture.append(source, img)
      document.body.append(picture)
      img.src = createImageUrl({ delay: '100' })

      await new Promise<void>((resolve) =>
        lazyLoad(img, {
          onImageLoad: () => resolve(),
        }),
      )
    }, 2000)
  })

  describe('re-run', () => {
    it('loads the image when called again after cleanup', async () => {
      const img = makeLazyImg({ dataSrc: TINY_PNG })
      document.body.append(img)

      lazyLoad(img)()
      await new Promise<void>((resolve) =>
        lazyLoad(img, {
          onImageLoad: () => resolve(),
        }),
      )

      expect(img.src).toBe(TINY_PNG)
    }, 2000)

    it('removes data-error once a new source loads after a failure', async () => {
      const img = makeLazyImg({
        dataSrc: createImageUrl({ status: '404' }),
      })
      document.body.append(img)

      let cleanup!: () => void
      await new Promise<void>((resolve) => {
        cleanup = lazyLoad(img, {
          onImageError: () => resolve(),
        })
      })
      cleanup()
      img.dataset.src = createImageUrl()
      await new Promise<void>((resolve) =>
        lazyLoad(img, {
          onImageLoad: () => resolve(),
        }),
      )

      expect(img.hasAttribute('data-error')).toBe(false)
    }, 2000)

    it('leaves a loaded image untouched and silent when called again after cleanup', async () => {
      const img = makeLazyImg({ dataSrc: TINY_PNG, dataBlurhash: BLURHASH })
      document.body.append(img)

      let cleanup!: () => void
      await new Promise<void>((resolve) => {
        cleanup = lazyLoad(img, {
          onImageLoad: () => resolve(),
        })
      })
      cleanup()
      lazyLoad(img)

      expect(img.src).toBe(TINY_PNG)
      expect(consoleError).not.toHaveBeenCalled()
    }, 2000)

    it('keeps the fallback of a loaded image free of the hash placeholder while loading a changed picture source', async () => {
      const {
        picture,
        img,
        sources: [source],
      } = makePictureImg({
        dataSrc: createImageUrl(),
        sources: [
          {
            dataSrcset: createImageUrl(),
          },
        ],
      })
      document.body.append(picture)
      const changedSourceUrl = createImageUrl()

      let cleanup!: () => void
      await new Promise<void>((resolve) => {
        cleanup = lazyLoad(img, {
          hash: BLURHASH,
          onImageLoad: () => resolve(),
        })
      })
      cleanup()
      const readSourceValues = recordSourceValues(img)
      source!.dataset.srcset = changedSourceUrl
      await new Promise<void>((resolve) =>
        lazyLoad(img, {
          hash: BLURHASH,
          onImageLoad: () => resolve(),
        }),
      )

      expect(img.currentSrc).toBe(changedSourceUrl)
      expect(readSourceValues().filter((value) => value?.startsWith('data:'))).toEqual([])
    }, 2000)

    it('keeps the fallback of a loaded image and invokes onImageLoad when a changed picture source does not match', async () => {
      const fallbackUrl = createImageUrl()
      const {
        picture,
        img,
        sources: [source],
      } = makePictureImg({
        dataSrc: fallbackUrl,
        sources: [
          {
            dataSrcset: createImageUrl(),
          },
        ],
      })
      source!.media = '(max-width: 1px)'
      document.body.append(picture)
      const changedSourceUrl = createImageUrl()

      let cleanup!: () => void
      await new Promise<void>((resolve) => {
        cleanup = lazyLoad(img, {
          onImageLoad: () => resolve(),
        })
      })
      cleanup()
      const readSourceValues = recordSourceValues(img)
      source!.dataset.srcset = changedSourceUrl
      await new Promise<void>((resolve) =>
        lazyLoad(img, {
          onImageLoad: () => resolve(),
        }),
      )

      expect(img.currentSrc).toBe(fallbackUrl)
      expect(source!.srcset).toBe(changedSourceUrl)
      expect(readSourceValues()).toEqual([fallbackUrl])
    }, 2000)

    it('invokes onImageLoad for a loading eager image when called again after cleanup', async () => {
      const url = createImageUrl({ delay: '100' })
      const img = makeLazyImg({ loading: 'eager', dataSrc: url })
      document.body.append(img)

      lazyLoad(img)()
      await new Promise<void>((resolve) =>
        lazyLoad(img, {
          onImageLoad: () => resolve(),
        }),
      )

      expect(img.currentSrc).toBe(url)
    }, 2000)

    it('invokes onImageLoad for a lazy image called again after cleanup between its swap and its load', async () => {
      const url = createImageUrl({ delay: '100' })
      const img = makeLazyImg({ dataSrc: url })
      document.body.append(img)

      await new Promise<void>((resolve) => {
        const cleanup = lazyLoad(img)
        new MutationObserver((_, observer) => {
          observer.disconnect()
          cleanup()
          lazyLoad(img, {
            onImageLoad: () => resolve(),
          })
        }).observe(img, {
          attributeFilter: ['data-src'],
        })
      })

      expect(img.currentSrc).toBe(url)
    }, 2000)

    it('invokes onImageLoad for an eager image with a cached data-src when called again after cleanup in the same task', async () => {
      const url = createImageUrl()
      const loadedImage = new Image()
      loadedImage.src = url
      await loadedImage.decode()
      const img = makeLazyImg({ loading: 'eager', dataSrc: url })
      document.body.append(img)

      lazyLoad(img)()
      await new Promise<void>((resolve) =>
        lazyLoad(img, {
          onImageLoad: () => resolve(),
        }),
      )

      expect(img.currentSrc).toBe(url)
    }, 2000)

    it('leaves a loaded eager image silent when called again after cleanup', async () => {
      const img = makeLazyImg({
        loading: 'eager',
        dataSrc: createImageUrl(),
      })
      document.body.append(img)
      const onImageLoad = vi.fn()

      let cleanup!: () => void
      await new Promise<void>((resolve) => {
        cleanup = lazyLoad(img, {
          onImageLoad: () => resolve(),
        })
      })
      await new Promise((resolve) => setTimeout(resolve))
      cleanup()
      lazyLoad(img, { onImageLoad })
      await new Promise((resolve) => {
        img.addEventListener('load', resolve, { once: true })
        img.src = createImageUrl()
      })

      expect(onImageLoad).not.toHaveBeenCalled()
    }, 2000)

    it('skips onImageLoad for an eager image called again after cleanup in the microtask after its load', async () => {
      const img = makeLazyImg({
        loading: 'eager',
        dataSrc: createImageUrl(),
      })
      document.body.append(img)
      const onImageLoad = vi.fn()

      let cleanup!: () => void
      await new Promise<void>((resolve) => {
        cleanup = lazyLoad(img, {
          onImageLoad: () => resolve(),
        })
      })
      cleanup()
      lazyLoad(img, { onImageLoad })
      await new Promise((resolve) => {
        img.addEventListener('load', resolve, { once: true })
        img.src = createImageUrl()
      })

      expect(onImageLoad).not.toHaveBeenCalled()
    }, 2000)

    it('cleanup of a later default-selector call keeps the images of an earlier call', async () => {
      const img = makeLazyImg({ dataSrc: TINY_PNG })
      document.body.append(img)
      const onLaterImageLoad = vi.fn()

      const firstLoad = new Promise<void>((resolve) =>
        lazyLoad(undefined, {
          onImageLoad: () => resolve(),
        }),
      )
      lazyLoad()()
      lazyLoad(undefined, { onImageLoad: onLaterImageLoad })
      await firstLoad
      await new Promise((resolve) => setTimeout(resolve, 100))

      expect(onLaterImageLoad).not.toHaveBeenCalled()
    }, 2000)
  })
})

describe('autoSizes', () => {
  it('sets sizes to rendered width for img with data-sizes="auto"', () => {
    const img = document.createElement('img')
    img.dataset.sizes = 'auto'
    Object.defineProperty(img, 'offsetWidth', { value: 800, configurable: true })

    autoSizes(img)

    expect(img.sizes).toBe('800px')
  })

  it('resolves source element sizes via parent picture img', () => {
    const picture = document.createElement('picture')
    const source = document.createElement('source')
    source.dataset.sizes = 'auto'
    const img = document.createElement('img')
    Object.defineProperty(img, 'offsetWidth', { value: 600, configurable: true })
    picture.append(source, img)

    autoSizes(source)

    expect(source.sizes).toBe('600px')
  })
})

describe('autoSizes resize tracking', () => {
  let observers: Array<{ cb: ResizeObserverCallback; target: Element | null }>

  beforeEach(() => {
    vi.useFakeTimers()
    observers = []
    vi.stubGlobal(
      'ResizeObserver',
      class FakeRO {
        record: { cb: ResizeObserverCallback; target: Element | null }
        constructor(cb: ResizeObserverCallback) {
          this.record = { cb, target: null }
          observers.push(this.record)
        }

        observe(target: Element) {
          this.record.target = target
        }
        unobserve() {
          this.record.target = null
        }
        disconnect() {
          this.record.target = null
        }
      },
    )
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  function fireResize(target: Element) {
    for (const o of observers) {
      if (o.target === target) o.cb([] as unknown as ResizeObserverEntry[], {} as ResizeObserver)
    }
  }

  it('observes an image listed twice in one lazyLoad call only once', () => {
    const img = makeLazyImg({ dataSrc: TINY_PNG, dataSizes: 'auto' })
    Object.defineProperty(img, 'offsetWidth', { value: 800, configurable: true })
    document.body.append(img)

    lazyLoad([img, img], { updateSizesOnResize: true })

    expect(observers.filter((observer) => observer.target === img)).toHaveLength(1)
  })

  it('retracks picture source sizes on viewport resize when updateOnResize is enabled', () => {
    const { picture, img, sources } = makePictureImg({
      dataSrc: 'image.jpg',
      sources: [{ dataSrcset: 'image.webp', type: 'image/webp', dataSizes: 'auto' }],
    })
    document.body.append(picture)
    const [source] = sources as [HTMLSourceElement]
    Object.defineProperty(img, 'offsetWidth', { value: 800, configurable: true })

    autoSizes(img, { updateOnResize: true })
    expect(source.sizes).toBe('800px')

    Object.defineProperty(img, 'offsetWidth', { value: 1200, configurable: true })
    fireResize(img)
    vi.advanceTimersByTime(500)

    expect(source.sizes).toBe('1200px')
  })

  it('stops retracking source sizes after the autoSizes cleanup runs', () => {
    const { picture, img, sources } = makePictureImg({
      dataSrc: 'image.jpg',
      sources: [{ dataSrcset: 'image.webp', type: 'image/webp', dataSizes: 'auto' }],
    })
    document.body.append(picture)
    const [source] = sources as [HTMLSourceElement]
    Object.defineProperty(img, 'offsetWidth', { value: 800, configurable: true })

    const cleanup = autoSizes(img, { updateOnResize: true })
    cleanup()

    Object.defineProperty(img, 'offsetWidth', { value: 1200, configurable: true })
    fireResize(img)
    vi.advanceTimersByTime(500)

    expect(source.sizes).toBe('800px')
  })

  it('cleanup drops a resize update still waiting for its debounce', () => {
    const img = makeLazyImg({ dataSrcset: 'image.jpg 1x, image@2x.jpg 2x', dataSizes: 'auto' })
    document.body.append(img)
    Object.defineProperty(img, 'offsetWidth', { value: 600, configurable: true })

    const cleanup = autoSizes(img, { updateOnResize: true })
    Object.defineProperty(img, 'offsetWidth', { value: 900, configurable: true })
    fireResize(img)
    cleanup()
    vi.advanceTimersByTime(500)

    expect(img.sizes).toBe('600px')
  })

  it('retracks source sizes on resize for eager picture-wrapped images via lazyLoad', () => {
    const { picture, img, sources } = makePictureImg({
      loading: 'eager',
      dataSrc: 'image.jpg',
      sources: [{ dataSrcset: 'image.webp', type: 'image/webp', dataSizes: 'auto' }],
    })
    document.body.append(picture)
    const [source] = sources as [HTMLSourceElement]
    Object.defineProperty(img, 'offsetWidth', { value: 800, configurable: true })

    lazyLoad(img, { updateSizesOnResize: true })
    expect(source.sizes).toBe('800px')

    Object.defineProperty(img, 'offsetWidth', { value: 1200, configurable: true })
    fireResize(img)
    vi.advanceTimersByTime(500)

    expect(source.sizes).toBe('1200px')
  })

  it('observes a picture once when the default selector matches its img and sources', () => {
    const { picture, img } = makePictureImg({
      dataSrc: 'image.jpg',
      sources: [
        { dataSrcset: 'image.avif', type: 'image/avif', dataSizes: 'auto' },
        { dataSrcset: 'image.webp', type: 'image/webp', dataSizes: 'auto' },
      ],
    })
    img.dataset.sizes = 'auto'
    document.body.append(picture)

    autoSizes(undefined, { updateOnResize: true })

    expect(observers.filter((observer) => observer.target === img)).toHaveLength(1)
  })

  it('retracks standalone img sizes on resize when data-sizes="auto" is set', () => {
    const img = makeLazyImg({ dataSrcset: 'image.jpg 1x, image@2x.jpg 2x', dataSizes: 'auto' })
    document.body.append(img)
    Object.defineProperty(img, 'offsetWidth', { value: 600, configurable: true })

    autoSizes(img, { updateOnResize: true })
    expect(img.sizes).toBe('600px')

    Object.defineProperty(img, 'offsetWidth', { value: 900, configurable: true })
    fireResize(img)
    vi.advanceTimersByTime(500)

    expect(img.sizes).toBe('900px')
  })
})

async function settleSource(image: HTMLImageElement, src: string): Promise<void> {
  document.body.append(image)
  await new Promise((resolve) => {
    image.addEventListener('load', resolve, { once: true })
    image.addEventListener('error', resolve, { once: true })
    image.src = src
  })
}
