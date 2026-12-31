import { ago } from '../../lib/item.ts'

const root = document.documentElement
const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)

// "Started 3 weeks ago" is written when the site is built; keep it true on the day it is read.
document.querySelectorAll<HTMLTimeElement>('time[data-ago]').forEach((time) => {
  time.textContent = ago(time.dateTime)
})

// Covers come from other sites. If one doesn't load, show our own tile.
document.querySelectorAll<HTMLImageElement>('img[data-cover]').forEach((img) => {
  const swap = () => {
    img.hidden = true
    ;(img.nextElementSibling as HTMLElement).hidden = false
  }
  if (img.complete && img.currentSrc && !img.naturalWidth) swap()
  else img.addEventListener('error', swap)
})

// The two switches. public/prefs.js applies saved choices before the page is drawn.
function wire(name: 'compact' | 'performance', isOn: () => boolean, set: (on: boolean) => void) {
  const button = $<HTMLButtonElement>(`[data-${name}]`)!
  const show = () => button.setAttribute('aria-pressed', String(isOn()))
  button.hidden = false
  show()
  button.addEventListener('click', () => {
    const on = !isOn()
    set(on)
    show()
    try {
      localStorage.setItem(`me-library-${name}`, on ? '1' : '0')
    } catch {
      // storage blocked: the choice lasts for this page
    }
  })
}
const has = (c: string) => root.classList.contains(c)
wire(
  'compact',
  () => has('compact'),
  (on) => root.classList.toggle('compact', on),
)
wire(
  'performance',
  () => has('still'),
  (on) => {
    root.classList.toggle('still', on)
    root.classList.toggle('moving', !on)
  },
)

// Turn the cover object. Without this script it stays a flat cover.
const object = $('[data-object]')
if (object) {
  const box = object.querySelector<HTMLElement>('.box')!
  const turns = object.querySelector<HTMLElement>('.turns')!
  object.classList.add('is-3d')
  turns.hidden = false
  turns.addEventListener('click', (event) => {
    const button = (event.target as Element).closest('button')
    if (!button) return
    box.dataset.view = button.value
    turns
      .querySelectorAll('button')
      .forEach((b) => b.setAttribute('aria-pressed', String(b === button)))
  })
}

// Library filters and order. Without this script the form stays hidden and every item shows by title.
const form = $<HTMLFormElement>('[data-filters]')
if (form) {
  const items = [...document.querySelectorAll<HTMLElement>('[data-item]')]
  const list = items[0]?.parentElement
  const count = $('[data-count]')!
  const empty = $('[data-empty]')!
  const order = form.elements.namedItem('sort') as HTMLSelectElement
  let sorted = ''

  const sort = () => {
    if (order.value === sorted) return
    sorted = order.value
    const up = sorted.startsWith('-')
    const key = `by-${sorted.replace('-', '')}`.replace(/-(.)/, (_, c) => c.toUpperCase())
    // The ones without a value come last both ways. Equal ones stay in title order.
    const value = (item: HTMLElement) => {
      const n = item.dataset[key]
      return n === undefined ? -Infinity : up ? -n : +n
    }
    list?.append(...(sorted ? items.toSorted((a, b) => value(b) - value(a) || 0) : items))
  }

  const apply = () => {
    const chosen = [...new FormData(form)].filter(([, v]) => v) as [string, string][]
    const filters = chosen.filter(([n]) => n !== 'sort')
    let shown = 0
    for (const item of items) {
      const match = filters.every(([n, v]) => item.dataset[n]!.split(' ').includes(v))
      item.hidden = !match
      if (match) shown++
    }
    sort()
    count.textContent = `${shown} ${shown === 1 ? 'item' : 'items'}`
    empty.hidden = shown > 0
    const query = new URLSearchParams(chosen).toString()
    history.replaceState(null, '', query ? `?${query}` : location.pathname)
  }

  // Browsers restore old form choices on reload; the address decides instead.
  form.reset()
  for (const [n, wanted] of new URLSearchParams(location.search)) {
    const field = form.elements.namedItem(n)
    if (field instanceof RadioNodeList) {
      field.value = wanted
    } else if (field instanceof HTMLSelectElement) {
      field.value = wanted
      if (field.selectedIndex < 0) field.value = ''
    } else continue
    const input = field instanceof RadioNodeList ? (field[0] as HTMLElement) : field
    const group = input.closest('details')
    if (group && field.value) group.open = true
  }
  form.hidden = false
  $('[data-sort]')!.hidden = false
  form.addEventListener('change', apply)
  // It sits outside the form, next to the results.
  order.addEventListener('change', apply)
  form.addEventListener('submit', (event) => event.preventDefault())
  $('[data-reset]')!.addEventListener('click', () => {
    // The order is not a filter, so it stays.
    const { value } = order
    form.reset()
    order.value = value
    apply()
    form.querySelector('input')!.focus()
  })
  apply()
}

// Home shows a different finding from the Stats page every day.
const facts = [...document.querySelectorAll<HTMLElement>('[data-fact]')]
const day = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60_000) / 86_400_000)
facts.forEach((fact, n) => (fact.hidden = n !== day % facts.length))

// A tile grows into its item page, and shrinks back, where the browser supports it.
const tileFor = (address?: string | null) =>
  address
    ? [...document.querySelectorAll<HTMLAnchorElement>('a.tile')].find(
        (a) => a.href === address.split(/[?#]/)[0] && a.getClientRects().length,
      )
    : undefined
const grow = (event: Event, address?: string | null) => {
  const { viewTransition } = event as Event & { viewTransition?: ViewTransition | null }
  if (!viewTransition) return
  if (has('still')) return viewTransition.skipTransition()
  const tile = tileFor(address)
  if (!tile) return
  tile.style.setProperty('view-transition-name', 'entry')
  void viewTransition.finished.finally(() => tile.style.removeProperty('view-transition-name'))
}
const navigationOf = () => (window as any).navigation?.activation
addEventListener('pageswap', (e) => grow(e, (e as any).activation?.entry?.url))
addEventListener('pagereveal', (e) => grow(e, navigationOf()?.from?.url))
