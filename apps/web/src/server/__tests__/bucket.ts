import type { PortraitStore } from '../portraits'

/** An R2 bucket in memory: each file and the account that uploaded it. */
export function memoryStore(files: Record<string, string> = {}) {
  const owners = new Map(Object.entries(files))
  const store: PortraitStore = {
    async put(key, _value, options) {
      owners.set(key, options.customMetadata.account ?? '')
    },
    async get() {
      return null
    },
    async head(key) {
      const account = owners.get(key)
      return account === undefined ? null : { customMetadata: { account } }
    },
    async delete(key) {
      owners.delete(key)
    },
  }
  return { store, has: (key: string) => owners.has(key) }
}
