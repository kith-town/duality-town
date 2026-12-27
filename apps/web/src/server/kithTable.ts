/** Whom Kith.town can have a name for here. */

import { isKithPerson } from 'kithtown/kith/worker'

/** Whether Kith can have a name such as `PERSON` gives an account (`./kithSeats.ts`): not one made ahead of its first sign-in. */
export const nameable = (person: string | null): person is string => isKithPerson(person)
