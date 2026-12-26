/** A request's JSON object, or null for anything else or a body longer than `most`. */
export async function readObject(
  request: Request,
  most: number = 4 * 1024
): Promise<Record<string, unknown> | null> {
  const text = await request.text()
  if (text.length > most) return null
  try {
    const x = JSON.parse(text)
    return x !== null && typeof x === 'object' && !Array.isArray(x) ? x : null
  } catch {
    return null
  }
}
