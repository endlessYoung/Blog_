// "1. x", "1.1. x", "一、x". The lookahead stops the number from being split,
// so "1.1 x" is not read as "1." followed by "1 x".
const PUNCT = /^(?:\d+(?:\.\d+)*(?!\.?\d)|[一二三四五六七八九十百]+)[.、．]+\s*/
// "1.1 x": a multi-level number followed only by a space.
const SPACED = /^\d+(?:\.\d+)+\s+/

export function isManualNo(text: string) {
  return PUNCT.test(text) || SPACED.test(text)
}

// `numbered` says the article numbers its headings by hand. Without it,
// "2.0 版本的变化" is a title, not section 2.0.
// `more` says the title goes on after `text`, as in "1.1 `targetSdk` 35", where
// the number is a text node of its own. Otherwise a text that is nothing but a
// number is the whole title and stays.
export function stripManualNo(text: string, numbered: boolean, more = false) {
  let next = text.replace(PUNCT, '')
  if (next === text && numbered) next = text.replace(SPACED, '')
  return more || next.trim() ? next : text
}

function firstText(el: HTMLElement) {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  let node = walker.nextNode()
  while (node && !(node.textContent || '').trim()) node = walker.nextNode()
  return node
}

function stripManual(el: HTMLElement, numbered: boolean) {
  const node = firstText(el)
  if (!node?.textContent) return
  // What follows the first text: inline code, a link, more text. The anchor
  // link holds only a zero-width space or "#", which does not count.
  const tail = (el.textContent || '').replace(node.textContent, '').replace(/[\u200b#]/g, '').trim()
  const next = stripManualNo(node.textContent, numbered, tail !== '')
  if (next !== node.textContent) node.textContent = next
}

export interface HeadingMark {
  el: HTMLElement
  id: string
  title: string
  level: number
  no: string
}

// h2 is 1, h3 is 1.1, h4 is 1.1.1, h5 is 1.1.1.1.
// If an article never uses h2, the shallowest heading it does use is 1.
// A skipped level is filled so the number never contains 0.
export function markHeadings(root: ParentNode): HeadingMark[] {
  const heads = [...root.querySelectorAll<HTMLElement>('h2, h3, h4, h5')]
  const min = heads.reduce((n, el) => Math.min(n, Number(el.tagName.slice(1))), 5)
  const counts = [0, 0, 0, 0]
  // A later pass over already-stripped headings finds none, and has nothing left to strip.
  const numbered = heads.filter((el) => isManualNo((firstText(el)?.textContent || '').trimStart())).length >= 2
  return heads.map((el, i) => {
    const depth = Math.min(3, Number(el.tagName.slice(1)) - min)
    for (let d = 0; d < depth; d++) if (counts[d] === 0) counts[d] = 1
    counts[depth] += 1
    for (let d = depth + 1; d < counts.length; d++) counts[d] = 0
    const no = counts.slice(0, depth + 1).join('.')
    if (!el.id) el.id = `sec-${i}`
    el.dataset.no = no
    stripManual(el, numbered)
    return {
      el,
      id: el.id,
      title: (el.textContent || '').replace(/[\u200b#]/g, '').trim(),
      level: Number(el.tagName.slice(1)),
      no,
    }
  })
}
