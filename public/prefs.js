// Runs before the page is drawn, so a saved choice never flashes the wrong look.
// Every project on manel27.github.io shares this storage, so the keys start with "me-library-".
{
  const read = (key) => {
    try {
      return localStorage.getItem(`me-library-${key}`)
    } catch {
      return null // storage blocked
    }
  }
  const root = document.documentElement
  const saved = read('performance')
  // Animations are on by default. Someone whose device asks for less motion starts with them off.
  const still =
    saved === null ? matchMedia('(prefers-reduced-motion: reduce)').matches : saved === '1'
  root.classList.toggle('still', still)
  root.classList.toggle('moving', !still)
  root.classList.toggle('compact', read('compact') === '1')
}
