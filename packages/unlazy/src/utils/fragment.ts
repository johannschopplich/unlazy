let placeholderCount = 0

/**
 * Appends a fragment that no other generated placeholder carries. Browsers
 * serve a URL that already loaded in the document from memory and fire `load`
 * at once, even for an off-screen lazy image, which would start loading the
 * real image right away. A `prefix` sets apart the fragments of a script
 * bundled on its own, whose count starts over.
 */
export function withUniqueFragment(placeholder: string, prefix = ''): string {
  return `${placeholder}#${prefix}${++placeholderCount}`
}
