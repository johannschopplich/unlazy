# `autoSizes`

The `autoSizes` function resolves `data-sizes="auto"` to a numeric pixel width based on the rendered display size. It works on standalone `<img>` elements, on `<source>` siblings inside a `<picture>`, or both.

When called with an `<img>` inside a `<picture>`, `autoSizes` walks to every `<source data-sizes="auto">` sibling and resolves them in the same call. `<source>` elements have no layout box of their own, so the rendered `<img>` width is used instead.

To lazy load images, refer to the [`lazyLoad`](/api/lazy-load) method.

## Example

```html
<img srcset="image-320w.jpg 320w, image-640w.jpg 640w" data-sizes="auto" />
```

```ts
import { autoSizes } from 'unlazy'

// One-shot resolve
autoSizes()

// Or: resolve and keep tracking on resize
const cleanup = autoSizes(undefined, { updateOnResize: true })
```

For most users, calling [`lazyLoad`](/api/lazy-load) with `updateSizesOnResize: true` is the simpler path – it delegates to `autoSizes` internally and bundles the cleanup into the same callback.

## Type Declarations

<<< @/../packages/unlazy/src/types.ts#AutoSizesOptions{ts}

<<< @/../packages/unlazy/src/lazyLoad.ts#autoSizes{ts}

## Options

| Option           | Type      | Default | Description                                                                                                                                                          |
| ---------------- | --------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `updateOnResize` | `boolean` | `false` | Install a debounced `ResizeObserver` that re-resolves `data-sizes="auto"` when the rendered size of the image changes. The returned cleanup function disconnects it. |

## Return Value

`autoSizes` returns a cleanup function. When called with `updateOnResize: false` (or no options), the cleanup is a no-op. With `updateOnResize: true`, calling it disconnects every `ResizeObserver` created by that call:

```ts
import { autoSizes } from 'unlazy'

const cleanup = autoSizes('img[data-sizes="auto"]', { updateOnResize: true })

// Later, when cleaning up
cleanup()
```
