import { type Campaign, newCampaign, newEncounter } from '../campaign'

/** A campaign with a party of two (one linked to a character with id `here`, one to `gone`) and an encounter. */
export function campaignFixture(): Campaign {
  return {
    ...newCampaign('camp0001'),
    name: 'The Long Road',
    fear: 3,
    party: [
      { id: 'm1', name: 'Wren', level: 2, characterId: 'here' },
      { id: 'm2', name: 'Gone', level: 3, characterId: 'gone' },
    ],
    encounters: [newEncounter(2, 1, 1)],
  }
}
