# Hash-Based Placeholders

unlazy supports client-side and server-side (SSR) decoding of hash-based placeholder formats. These compact string representations encode image placeholders, providing more detail than a solid color while remaining small enough to embed directly in HTML or JSON responses.

## Supported Formats

### BlurHash

[BlurHash](https://blurha.sh) is a compact string representation that encodes an image placeholder. It provides a blurry preview of the image before the full-quality version loads.

### ThumbHash

[ThumbHash](https://github.com/evanw/thumbhash) is a very compact representation of a placeholder for an image. Compared to BlurHash, it offers several advantages:

- Encodes more detail in the same space
- Automatically encodes the aspect ratio (no need to specify separately)
- Provides more accurate colors
- Supports images with alpha channels

## Decode in the Browser or on the Server?

Client-side decoding requires including the hash decoding library in your JavaScript bundle, which increases bundle size. Placeholders appear once `lazyLoad()` has run instead of on first paint.

Server-side decoding generates PNG data URIs on the server and embeds them in the HTML, so the placeholder is visible on first paint. The client bundle only gets smaller once you also [disable hash decoding](/advanced/build-flags#disable-hash-decoding). The BlurHash [`createPngDataUri`](/api/blurhash-create-png-data-uri) and ThumbHash [`createPngDataUri`](/api/thumbhash-create-png-data-uri) functions create the data URI from a hash string; for the markup to emit and a full recipe, see [Server-Side Rendering](/advanced/ssr).

As a data URI, a 4:3 placeholder adds about 4.3 KB to the HTML and a square one about 5.8 KB, where a ThumbHash takes about 30 characters. For markup that no framework hydrates, the [inline decoder](#decoding-while-the-html-parses) decodes the ThumbHash while the HTML parses, so the HTML carries only the hash and the placeholder still shows on first paint.

## Client-Side Decoding

### Using `data-` Attributes

By default, unlazy automatically decodes hash strings when a `data-blurhash` or `data-thumbhash` attribute is present on an `<img>` tag. If an image has both, `data-thumbhash` wins.

::: warning
Set explicit `width` and `height` attributes on BlurHash images. A BlurHash doesn't store its aspect ratio, so unlazy takes it from the rendered size of the image and decodes a square placeholder when the image has no size yet.
:::

::: code-group
```html [BlurHash]
<img
  loading="lazy"
  width="800"
  height="600"
  data-src="image.jpg"
  data-blurhash="LKO2:N%2Tw=w]~RBVZRi};RPxuwH"
/>
```

```html [ThumbHash]
<img
  loading="lazy"
  width="800"
  height="600"
  data-src="image.jpg"
  data-thumbhash="1QcSHQRnh493V4dIh4eXh1h4kJUI"
/>
```
:::

### Using `hash` Option

When initializing unlazy for single images (e.g., in a framework component), you can pass a custom `hash` string to the [`lazyLoad`](/api/lazy-load) function. It has higher priority than the `data-blurhash` or `data-thumbhash` attributes.

::: code-group
```ts [BlurHash]
import { lazyLoad } from 'unlazy'

const image = document.querySelector<HTMLImageElement>('#image')!

lazyLoad(image, {
  hash: 'LKO2:N%2Tw=w]~RBVZRi};RPxuwH',
  hashType: 'blurhash',
})
```

```ts [ThumbHash]
import { lazyLoad } from 'unlazy'

const image = document.querySelector<HTMLImageElement>('#image')!

lazyLoad(image, {
  hash: '1QcSHQRnh493V4dIh4eXh1h4kJUI',
  hashType: 'thumbhash',
})
```
:::

### Disabling Hash Decoding

To disable hash decoding altogether, pass `false` to the `hash` option. This disables both BlurHash and ThumbHash decoding.

```ts
import { lazyLoad } from 'unlazy'

lazyLoad(undefined, {
  hash: false,
})
```

## Decoding While the HTML Parses

`unlazy/inline-decoder` is a script of 1.6 KB (brotli) to inline in `<head>`. It decodes the `data-thumbhash` of each `<img>` without a `src` or `srcset` as the parser inserts it, before the image first paints, so the HTML carries only the hash.

::: code-group
```html [HTML]
<head>
  <meta charset="utf-8" />
  <script>
    /* Contents of `unlazy/inline-decoder` */
  </script>
  <link rel="stylesheet" href="/main.css" />
  <script src="https://unpkg.com/unlazy" defer init></script>
</head>
<body>
  <img
    loading="lazy"
    width="800"
    height="600"
    data-src="image.jpg"
    data-thumbhash="1QcSHQRnh493V4dIh4eXh1h4kJUI"
  />
</body>
```

```ts [Vite]
// `vite.config.ts`
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const inlineDecoder = readFileSync(
  fileURLToPath(import.meta.resolve('unlazy/inline-decoder')),
  'utf8',
)

export default defineConfig({
  plugins: [
    {
      name: 'unlazy-inline-decoder',
      transformIndexHtml: (html) =>
        html.replace(/<meta charset[^>]*>/i, (meta) => `${meta}<script>${inlineDecoder}</script>`),
    },
  ],
})
```

```astro [Astro]
---
import inlineDecoder from 'unlazy/inline-decoder?raw'
---

<head>
  <meta charset="utf-8" />
  <script set:html={inlineDecoder} />
  <!-- Stylesheets and other head elements -->
</head>
```

```php [PHP]
<?php // Copy `node_modules/unlazy/dist/unlazy.inline-decoder.iife.js` to the document root. ?>
<script><?= file_get_contents($_SERVER['DOCUMENT_ROOT'] . '/unlazy.inline-decoder.iife.js') ?></script>
```
:::

The decoder sets the placeholder as `src` and removes `data-thumbhash` and `data-blurhash`, so `lazyLoad` keeps the placeholder until the image nears the viewport. Once the HTML has parsed, before deferred scripts run, it decodes the images it missed and stops; an image inserted later keeps its `data-thumbhash` for `lazyLoad` to decode.

- **Placement** – put the script after `<meta charset>` and before the stylesheets. The HTML spec expects the charset declaration within the first 1024 bytes, and an inline script after a stylesheet halts the HTML parser until that stylesheet has loaded.
- **Build** – load the [standard CDN build](/guide/cdn) or set [`__UNLAZY_HASH_DECODING__`](/advanced/build-flags#disable-hash-decoding) to `false` to leave the hash decoders out of `lazyLoad`. Keep hash decoding only if BlurHash images or images inserted after parsing still need `lazyLoad` to decode their hash.
- **Hydration** – keep `data-thumbhash` off images a framework hydrates. The decoder adds a `src` and removes the hash attributes, which Vue and React report as a hydration mismatch.
- **Content Security Policy** – allow the script with a nonce or hash in `script-src`.

## Using Your Own Placeholder

Hash-based placeholders are convenient when you only have a compact string on hand, but they are not the only option. If your image pipeline already produces a tiny WebP, JPEG, or AVIF preview – as Sharp, imgix, Cloudinary, and most modern CDNs do – put that data URL, or an inline SVG dominant-color fill, directly into `src`:

```html
<img
  src="data:image/webp;base64,UklGRi..."
  data-src="real.jpg"
  alt="Article cover"
  width="1200"
  height="800"
  loading="lazy"
/>
```

When no `data-blurhash` or `data-thumbhash` attribute is present on the image, unlazy leaves `src` alone. The browser decodes the placeholder natively, and no library code runs on the placeholder path. To also drop the hash decoders from your bundle, set [`__UNLAZY_HASH_DECODING__`](/advanced/build-flags#disable-hash-decoding) to `false`.

### Give Every Image Its Own Placeholder URL

Once an image with a given placeholder URL has loaded, the browser serves that URL from memory and fires `load` at once on every image that gets it later – after a client-side navigation, in an infinite scroll, or in a component mounted later. unlazy reads that `load` as the image nearing the viewport, so an off-screen image loads its real source right away. Append a fragment that differs per image:

```html
<img
  src="data:image/webp;base64,UklGRi...#1"
  data-src="first.jpg"
  loading="lazy"
  alt=""
  width="1200"
  height="800"
/>
<img
  src="data:image/webp;base64,UklGRi...#2"
  data-src="second.jpg"
  loading="lazy"
  alt=""
  width="1200"
  height="800"
/>
```

Placeholders decoded from a hash – by `lazyLoad` or the [inline decoder](#decoding-while-the-html-parses) – and the default placeholder of `lazyLoad` already carry a unique fragment.
