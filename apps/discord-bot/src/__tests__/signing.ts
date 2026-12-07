/** An Ed25519 key pair standing in for the Discord application's, to sign test requests. */
export type Keys = { privateKey: CryptoKey; publicHex: string }

const hex = (b: ArrayBuffer) => Buffer.from(b).toString('hex')

export async function keyPair(): Promise<Keys> {
  const pair = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ])) as unknown as CryptoKeyPair
  return {
    privateKey: pair.privateKey,
    publicHex: hex((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer),
  }
}

export async function sign(keys: Keys, timestamp: string, body: string): Promise<string> {
  return hex(
    await crypto.subtle.sign(
      { name: 'Ed25519' },
      keys.privateKey,
      new TextEncoder().encode(timestamp + body),
    ),
  )
}
