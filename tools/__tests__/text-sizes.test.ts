import { expect, test } from 'bun:test'
import { strays } from '../text-sizes'

test('the eight tokens pass, in font-size and in the shorthand', () => {
  expect(
    strays(`a { font-size: var(--fs-note); }
b { font: 700 var(--fs-text) / 1.2 var(--font-body); }
c { font: inherit; font-size: inherit }`)
  ).toEqual([])
})

test('a size of its own is named with its line', () => {
  expect(
    strays(`/* font-size: 9px; */
a { color: red;
  font-size: 0.8rem; }
@media (max-width: 40rem) { b { font: 700 13px / 1 x; } }
c { font-size: clamp(1rem, 2vw, 2rem) }`).map(s => s.line)
  ).toEqual([3, 4, 5])
})

test("print and the seal's drawing have their own", () => {
  expect(
    strays(`@media print { a { font-size: 7pt; } }
.seal text { font-size: 15px; }`)
  ).toEqual([])
})
