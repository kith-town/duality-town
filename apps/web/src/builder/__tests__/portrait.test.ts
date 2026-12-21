import { describe, expect, test } from 'bun:test'
import { blobOf } from '../portrait'

describe('blobOf', () => {
  test('decodes a base64 data URL to its bytes and type, with no fetch', async () => {
    const blob = blobOf('data:image/webp;base64,AAEC/w==')
    expect(blob.type).toBe('image/webp')
    expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual([0, 1, 2, 255])
  })

  test('decodes a percent-encoded one', async () => {
    const blob = blobOf('data:text/plain,a%20b')
    expect(blob.type).toStartWith('text/plain')
    expect(await blob.text()).toBe('a b')
  })
})
