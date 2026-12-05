import { describe, expect, test } from 'bun:test'
import baseline from '../../tools/baselines/api-v1-contract.json'
import {
  COLLECTION_NAMES,
  collectionFile,
  contract,
  EDITION_PATHS,
  editionsIndex,
  manifest,
  schemaFile,
} from '../api'
import { contractBreaks } from '../apiContract'
import { EDITION, LICENSE } from '../edition'
import { all } from '../index'

describe('dataset API v1', () => {
  test('the API path is the SRD version', () => {
    expect(EDITION_PATHS).toEqual([EDITION.version, 'latest'])
    expect(editionsIndex().latest).toBe(EDITION.version)
    expect(manifest(EDITION.version).collections[0]?.data).toBe(
      `/api/v1/${EDITION.version}/${COLLECTION_NAMES[0]}.json`,
    )
  })

  test('every entity cites the edition it is served under', () => {
    for (const c of COLLECTION_NAMES)
      for (const e of all(c)) expect(e.source.book).toBe(EDITION.book)
  })

  test('every file carries the DPCGL attribution', () => {
    expect(manifest('latest').license).toEqual(LICENSE)
    expect(editionsIndex().license).toEqual(LICENSE)
    for (const c of COLLECTION_NAMES) {
      expect(collectionFile(c).license).toEqual(LICENSE)
      expect(schemaFile('latest', c).description).toContain(LICENSE.attribution)
    }
  })

  test('the manifest lists every collection with a stable hash', () => {
    const m = manifest(EDITION.version)
    expect(m.collections.map((c) => c.name)).toEqual(COLLECTION_NAMES)
    for (const c of m.collections) {
      expect(c.count).toBe(all(c.name).length)
      expect(c.sha256).toMatch(/^[0-9a-f]{64}$/)
    }
    expect(manifest(EDITION.version).collections).toEqual(m.collections)
  })

  test('each schema is an object schema with its URL as $id', () => {
    for (const c of COLLECTION_NAMES) {
      const s = schemaFile(EDITION.version, c)
      expect(s.$id).toBe(`https://duality.town/api/v1/${EDITION.version}/${c}.schema.json`)
      expect(s.type).toBe('object')
    }
  })

  test('nothing breaks the published v1 contract', () => {
    expect(contractBreaks(baseline, contract())).toEqual([])
  })

  test('the contract check catches a removal, a type change and a new requirement', () => {
    const was = { x: { required: ['a'], properties: { a: 'string', b: 'integer' } } }
    expect(
      contractBreaks(was, { x: { required: ['a', 'b'], properties: { b: 'string' } } }),
    ).toEqual(['x.b became required', 'x.a was removed', 'x.b changed type'])
    expect(
      contractBreaks(was, {
        x: { required: ['a'], properties: { ...was.x.properties, c: 'string' } },
      }),
    ).toEqual([])
  })
})
