/** A new character's or campaign's id, or one of something kept in it. */
export const newId = (): string => crypto.randomUUID().slice(0, 8)
