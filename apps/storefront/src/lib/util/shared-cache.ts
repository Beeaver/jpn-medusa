type Entry = { value?: unknown; expires: number; loading?: Promise<unknown> }

// On globalThis, because pages and API routes are bundled separately and would
// each keep a cache of their own.
const store = globalThis as typeof globalThis & {
  __sharedCache?: Map<string, Entry>
}
const entries: Map<string, Entry> = (store.__sharedCache ??= new Map())

/**
 * One copy of a slow result for all visitors of this server. When it is too
 * old, visitors still get it at once, while a single request loads a new one.
 * Next's own cache has every open page wait for its own reload instead.
 *
 * Only for data that is the same for everyone.
 */
export async function shared<T>(
  key: string,
  { seconds, max }: { seconds: number; max: number },
  load: () => Promise<T>
): Promise<T> {
  const current: Entry = entries.get(key) ?? { expires: 0 }

  // Used most recently goes last, so that the one longest unused is dropped.
  entries.delete(key)
  entries.set(key, current)
  if (entries.size > max) {
    entries.delete(entries.keys().next().value!)
  }

  if (!current.loading && current.expires < Date.now()) {
    current.loading = load()
      .then((value) => {
        current.value = value
        current.expires = Date.now() + seconds * 1000
        return value
      })
      .finally(() => {
        current.loading = undefined
      })
    // A failed reload keeps the old result, and the next visitor tries again.
    current.loading.catch((error: unknown) =>
      console.error(`Could not load ${key}`, error)
    )
  }

  return (current.value ?? current.loading) as T | Promise<T>
}
