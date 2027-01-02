/** What the sheet says beside a hit, in the book's own sentences (`__tests__/bookWords.test.ts`). */

/** What takes damage off before the player compares it with the thresholds. */
export const BEFORE: Record<string, string> = {
  'Increased Fortitude': 'Spend 3 Hope to halve incoming physical damage.',
  'Damage Sink': 'Once per rest, you can spend a Favor to halve incoming damage.',
  'Rune Ward': 'The ward’s holder can spend a Hope to reduce incoming damage by 1d8.',
  'Thorn Skin':
    'When you take damage, you can spend any number of tokens to roll that number of d6s. Add the results together and reduce the incoming damage by that amount.',
  'Dark Army':
    'Additionally, when you take damage, you can spend any number of tokens to reduce the damage by 1d8 for each token spent.',
  'Zone of Protection':
    'When an ally in this zone takes damage, they reduce it by the die’s value.',
  'Arcane Reflection':
    'When you would take magic damage, you can spend any number of Hope to roll that many d6s. If any roll a 6, the attack is reflected back to the caster, dealing the damage to them instead.',
  'Prayer Dice': 'You can use a spent die’s value to reduce incoming damage.'
}
/** What a hit sets off after. */
export const AFTER: Record<string, string> = {
  Revenge:
    'When an adversary within Melee range succeeds on an attack against you, you can mark 2 Stress to force the attacker to mark a Hit Point.',
  'Deadly Vengeance':
    'When you mark any number of Hit Points from an attack, you can spend a Favor to roll an equal number of Patron Dice. For each result of 4 or higher, the attacker marks a Hit Point.',
  'Otherworldly Ire':
    'Once per rest when you take damage, you can spend any number of Favor to roll that many Patron Dice and target a number of creatures within Close range equal to the highest result. Each target must mark a Hit Point.',
  'Never Upstaged':
    'When you mark 1 or more Hit Points from an attack, you can mark a Stress to place a number of tokens equal to the number of Hit Points you marked on this card.',
  Spellcharge:
    'When you take magic damage, place tokens equal to the number of Hit Points you marked on this card.',
  'Arcane Charge': 'When you take magic damage, you become Charged.',
  'Wolf Form': 'When you mark 1 or more Hit Points, you can mark a Stress to enter your Wolf Form.',
  'Power Through Pain': 'When you mark a Hit Point, place a token on this card.',
  'Scabrous Adamance': 'When you mark 2 or more Hit Points from an attack, clear an Armor Slot.'
}
export const ARMOR_AFTER: Record<string, string> = {
  Burning: 'When an adversary attacks you within Melee range, they mark a Stress.',
  Accursed:
    'When you mark any number of Hit Points from an attack, roll a d4. On a result of 4, the attacker must mark an equal number of Stress.'
}
