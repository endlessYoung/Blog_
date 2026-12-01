// Browser check for the home page catalog: opening or closing a part must not
// move the row that was clicked.
//
// The case it guards: with a long part open (01 has 200+ articles), opening
// another part closes the long one at once. The page gets thousands of pixels
// shorter, the browser clamps the scroll position, and the page used to land
// at the very bottom with the clicked row far off screen.
//
// How to run: start `pnpm docs:dev`, open the home page, paste this file into
// the DevTools console. It resolves to { pass, steps } and prints a table.
// Run it at a desktop width and again at a phone width (390px).

(async () => {
  const TOLERANCE = 2
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const rows = () => [...document.querySelectorAll('.manual-home .part-row')]
  const top = (el) => el.getBoundingClientRect().top
  const maxScroll = () => document.documentElement.scrollHeight - innerHeight

  if (rows().length < 2) return { pass: false, error: 'no catalog on this page' }

  const open = document.querySelector('.manual-home .part.open .part-row')
  if (open) {
    open.click()
    await wait(900)
  }

  // Indexes into the part rows, clicked in order. A repeated index closes the part again.
  const sequence = [0, 1, rows().length - 1, rows().length - 1, 0]
  const steps = []
  for (const index of sequence) {
    const row = rows()[index]
    // Put the row about a third of the way down, as if the reader had scrolled to it.
    window.scrollTo({ top: top(row) + scrollY - Math.round(innerHeight / 3), behavior: 'instant' })
    await wait(200)
    const before = top(row)
    const opening = row.getAttribute('aria-expanded') !== 'true'
    row.click()
    await wait(900)
    const moved = Math.round(top(row) - before)
    steps.push({
      row: row.querySelector('.part-name')?.textContent ?? String(index),
      action: opening ? 'open' : 'close',
      movedPx: moved,
      atPageBottom: maxScroll() > 0 && Math.abs(scrollY - maxScroll()) < 2,
      ok: Math.abs(moved) <= TOLERANCE,
    })
  }

  const result = { pass: steps.every((step) => step.ok), width: innerWidth, steps }
  console.table(steps)
  console.log(result.pass ? 'home catalog scroll ok' : 'home catalog scroll FAILED')
  return result
})()
