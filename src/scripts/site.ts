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

// Library filters. Without this script the form stays hidden and every item shows.
const form = $<HTMLFormElement>('[data-filters]')
if (form) {
  const items = [...document.querySelectorAll<HTMLElement>('[data-item]')]
  const count = $('[data-count]')!
  const empty = $('[data-empty]')!
  const names = ['type', 'status', 'rating', 'favourite', 'year']

  const apply = () => {
    const chosen = [...new FormData(form)].filter(([, v]) => v) as [string, string][]
    let shown = 0
    for (const item of items) {
      const match = chosen.every(([n, v]) => item.dataset[n]!.split(' ').includes(v))
      item.hidden = !match
      if (match) shown++
    }
    count.textContent = `${shown} ${shown === 1 ? 'item' : 'items'}`
    empty.hidden = shown > 0
    const query = new URLSearchParams(chosen).toString()
    history.replaceState(null, '', query ? `?${query}` : location.pathname)
  }

  const params = new URLSearchParams(location.search)
  for (const n of names) {
    const wanted = params.get(n)
    const radio = [...form.querySelectorAll<HTMLInputElement>(`input[name="${n}"]`)].find(
      (r) => r.value === wanted,
    )
    // Browsers restore old form choices on reload; the address decides instead.
    if (!radio) {
      form.querySelector<HTMLInputElement>(`input[name="${n}"][value=""]`)!.checked = true
      continue
    }
    radio.checked = true
    const group = radio.closest('details')
    if (group && radio.value) group.open = true
  }
  form.hidden = false
  form.addEventListener('change', apply)
  form.addEventListener('submit', (event) => event.preventDefault())
  $('[data-reset]')!.addEventListener('click', () => {
    form.reset()
    apply()
    form.querySelector('input')!.focus()
  })
  apply()
}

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
