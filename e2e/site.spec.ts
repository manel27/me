import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test as base } from '@playwright/test'

// Every test fails on a console error, which includes anything the security policy blocks.
const test = base.extend<{ errors: string[] }>({
  errors: [
    async ({ page }, use) => {
      const errors: string[] = []
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
      page.on('pageerror', (e) => errors.push(String(e)))
      await use(errors)
      expect(errors).toEqual([])
    },
    { auto: true },
  ],
})
const PAGES = [
  '',
  'library/',
  'stats/',
  'about/',
  'items/the-last-timetable/',
  'items/moss-marrow-vol-1/',
  'items/tidewright/',
  'items/sergeant-soup/',
]
const moving = (page: Page) =>
  page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)

for (const path of PAGES) {
  test(`${path || 'home'} is accessible and fits every width`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(path)
    for (const compact of [false, true]) {
      if (compact) await page.getByRole('button', { name: 'Compact view' }).click()
      for (const width of [320, 360, 720, 1024, 1440]) {
        await page.setViewportSize({ width, height: 800 })
        const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
        expect(extra, `${width}px`).toBeLessThanOrEqual(0)
      }
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze()
      expect(violations.map((v) => `${v.id}: ${v.nodes[0].html}`)).toEqual([])
    }
  })
}
test('the policy is on every page and blocks inline code', async ({ page, errors }) => {
  await page.goto('')
  await page.evaluate(() => {
    const s = document.createElement('script')
    s.textContent = 'window.hacked = true'
    document.body.append(s)
  })
  expect(await page.evaluate(() => (window as any).hacked)).toBeUndefined()
  expect(errors.splice(0).join()).toContain('Content Security Policy')
})
for (const [device, width] of [
  ['phone', 360],
  ['desktop', 1440],
] as const) {
  test(`animations run by default on ${device}; Performance stops them and is remembered`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('')
    const button = page.getByRole('button', { name: 'Performance' })
    expect(await moving(page)).toBeGreaterThan(0)
    const box = (await button.boundingBox())!
    expect(box.x + box.width).toBeGreaterThan(width - 40)
    expect(box.y).toBeLessThan(40)
    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    expect(await moving(page)).toBe(0)
    await page.goto('library/')
    expect(await moving(page)).toBe(0)
    await button.click()
    expect(await moving(page)).toBeGreaterThan(0)
  })
}
test('a device that asks for less motion starts still, and the owner of it can choose otherwise', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('')
  expect(await moving(page)).toBe(0)
  await page.getByRole('button', { name: 'Performance' }).click()
  expect(await moving(page)).toBeGreaterThan(0)
})
test('all seven shapes are there on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.goto('')
  const seen = await page.locator('.falling span').evaluateAll((all) =>
    all
      .filter((s) => getComputedStyle(s).display !== 'none')
      .map((s) => s.className)
      .sort(),
  )
  expect(seen).toEqual(
    ['book', 'camera', 'circle', 'cross', 'square', 'triangle', 'tv'].map((s) => `shape-${s}`),
  )
})
test('home starts with what is in progress, longest-running first', async ({ page }) => {
  await page.goto('')
  await expect(page.locator('main h2').first()).toHaveText('In progress')
  await expect(page.locator('.progress h3')).toHaveText([
    'Salt for the Orchard',
    'Lantern Courier',
    /^A Complete and Largely/,
    'The Harbour Office',
    'Night Bus Almanac, Vol. 1',
  ])
})
test('library filters combine, live in the address, and clear', async ({ page }) => {
  await page.goto('library/?rating=perfect')
  await expect(page.locator('[data-count]')).toHaveText('4 items')
  await page.locator('.pills label', { hasText: 'Game' }).click()
  await expect(page.locator('[data-count]')).toHaveText('1 item')
  await expect(page).toHaveURL(/type=game&rating=perfect/)
  await page.goto('library/?type=film&status=retired&year=nonsense')
  await expect(page.getByText('No results')).toBeVisible()
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(page.locator('[data-count]')).toHaveText('26 items')
  await page.goto('library/?favourite=yes')
  await expect(page.locator('[data-count]')).toHaveText('7 items')
})
const titles = (page: Page) =>
  page.locator('[data-item]:visible h3').evaluateAll((all) => all.map((h) => h.textContent))
test('library sorts, keeps the order with filters, and puts what has no value last', async ({
  page,
}) => {
  await page.goto('library/')
  const byTitle = await titles(page)
  const sort = page.getByLabel('Sort by')
  const numbers = (key: string) =>
    page
      .locator('[data-item]')
      .evaluateAll((all, k) => all.map((e) => (e as HTMLElement).dataset[k]), key)
  for (const [value, key, up] of [
    ['rating', 'byRating', false],
    ['-rating', 'byRating', true],
    ['finished', 'byFinished', false],
    ['released', 'byReleased', false],
    ['-released', 'byReleased', true],
    ['times', 'byTimes', false],
  ] as const) {
    await sort.selectOption(value)
    const got = await numbers(key)
    const known = got.filter((n) => n !== undefined).map(Number)
    expect(known, value).toEqual([...known].sort((a, b) => (up ? a - b : b - a)))
    expect(
      got.slice(known.length).every((n) => n === undefined),
      value,
    ).toBe(true)
  }
  await page.goto('library/?type=film&sort=-released')
  await expect(sort).toHaveValue('-released')
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(page).toHaveURL(/\?sort=-released$/)
  await sort.selectOption('')
  expect(await titles(page)).toEqual(byTitle)
  await expect(page).toHaveURL(/library\/$/)
})
test('every number on the stats page opens as many entries', async ({ page }) => {
  await page.goto('stats/')
  await expect(page.locator('.stat')).toHaveCount(6)
  const cells = await page
    .locator('.heat td a')
    .evaluateAll((all) =>
      all.map((a) => [(a as HTMLAnchorElement).href, parseInt((a as HTMLElement).title)] as const),
    )
  const pills = await page
    .locator('#average .links a, #years .links a')
    .evaluateAll((all) =>
      all.map((a) => [(a as HTMLAnchorElement).href, +a.textContent!.split(':')[1]] as const),
    )
  expect(pills.length).toBeGreaterThan(3)
  for (const [href, count] of [...cells.slice(0, 6), ...pills.slice(0, 6)]) {
    await page.goto(href)
    await expect(page.locator('[data-count]'), href).toHaveText(new RegExp(`^${count} item`))
  }
  await page.goto('library/?world=the-sea')
  await expect(page.locator('[data-count]')).toHaveText('4 items')
  await expect(page.getByLabel('World')).toBeVisible()
})
test('home shows one finding, another one the next day', async ({ page }) => {
  const seen = new Set<string>()
  for (const day of ['2027-01-01T12:00:00', '2027-01-02T12:00:00']) {
    await page.clock.setFixedTime(new Date(day))
    await page.goto('')
    await expect(page.locator('[data-fact]:visible')).toHaveCount(1)
    seen.add(await page.locator('[data-fact]:visible p').innerText())
  }
  expect(seen.size).toBe(2)
})
test('a cover that fails to load becomes our own tile', async ({ page, errors }) => {
  await page.route('**/sample-covers/the-tinsel-heist.svg', (r) => r.abort())
  await page.goto('items/the-tinsel-heist/')
  await expect(page.locator('.front .nocover')).toBeVisible()
  await expect(page.locator('.front img[data-cover]')).toBeHidden()
  errors.length = 0
})
test('the cover turns, and the history on its back is also in the page', async ({ page }) => {
  await page.goto('items/the-tinsel-heist/')
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.locator('.box')).toHaveAttribute('data-view', 'back')
  await expect(page.locator('.facts')).toContainText('Rewatch 4: 24 December 2026')
  await expect(page.locator('.facts')).toContainText('Times finished5')
})
test('a game shows its scores, their average and the platform', async ({ page }) => {
  await page.goto('items/tidewright/')
  await expect(page.locator('.scores dd')).toHaveText(['9', '9.5', '10', '10'])
  await expect(page.locator('.scores')).toContainText('Average 9.63')
  await expect(page.locator('.facts')).toContainText('Played on')
})
test('a review with spoilers stays closed until asked', async ({ page }) => {
  await page.goto('items/orbit-of-regret/')
  const text = page.locator('.prose details p').first()
  await expect(text).toBeHidden()
  const words = (await text.textContent())!.slice(0, 20)
  expect(await page.locator('meta[name=description]').getAttribute('content')).not.toContain(words)
  await page.getByText('This review has spoilers').click()
  await expect(text).toBeVisible()
})
test('a series shows its issues, their ratings and average', async ({ page }) => {
  await page.goto('items/sergeant-soup/')
  await expect(page.locator('.issues li')).toHaveCount(12)
  await expect(page.locator('.issues')).toContainText('Average 7.55, from 11 rated issues')
  await expect(page.locator('.facts')).toContainText('12 issues read')
  await expect(page.locator('.facts')).not.toContainText('Times finished')
})
test('each issue shows its cover, and its own review when it has one', async ({ page }) => {
  await page.goto('items/sergeant-soup/')
  await expect(page.locator('.issue-cover img[data-cover]')).toHaveCount(11)
  await expect(page.locator('.issue-cover .nocover:visible')).toHaveText('#5')
  const seven = page.locator('.issues li', { has: page.getByRole('heading', { name: '#7' }) })
  await expect(seven).toContainText('Perfect · 10')
  await expect(seven).toContainText('The one with the ladle')
  const spoiler = page.getByText('The soup was the narrator')
  await expect(spoiler).toBeHidden()
  await page.getByText('This review has spoilers').click()
  await expect(spoiler).toBeVisible()
})
test('a finished game that is still played shows both', async ({ page }) => {
  await page.goto('items/pebble-parish/')
  await expect(page.locator('.facts')).toContainText('Ongoing · finished')
  await expect(page.locator('.facts')).toContainText('Ongoing from: September 2024')
})
test('without JavaScript everything can be read and no dead buttons show', async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false })
  await page.goto('http://localhost:4392/me/library/')
  await expect(page.locator('[data-item]')).toHaveCount(26)
  await expect(page.locator('button:visible')).toHaveCount(0)
  await page.close()
})
test('links stay inside the site and work', async ({ page, request }) => {
  await page.goto('')
  const links = await page
    .locator('a[href^="/"]')
    .evaluateAll((a) => [...new Set(a.map((x) => (x as HTMLAnchorElement).href))])
  expect(links.length).toBeGreaterThan(15)
  for (const link of links) expect((await request.get(link)).status(), link).toBe(200)
})

for (const path of PAGES) {
  test(`${path || 'home'}: the Performance switch covers nothing`, async ({ page }) => {
    await page.goto(path)
    for (const width of [320, 360, 700, 900, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      const covered = await page.evaluate(() => {
        const box = (e: Element) => e.getBoundingClientRect()
        const p = box(document.querySelector('.performance')!)
        return [...document.querySelectorAll('.masthead > *, .dock')]
          .filter((e) => {
            const range = document.createRange()
            range.selectNodeContents(e)
            const b = e.matches('h1, p') ? range.getBoundingClientRect() : box(e)
            return b.left < p.right && b.right > p.left && b.top < p.bottom && b.bottom > p.top
          })
          .map((e) => e.className || e.tagName)
      })
      expect(covered, `${width}px`).toEqual([])
    }
  })
}
