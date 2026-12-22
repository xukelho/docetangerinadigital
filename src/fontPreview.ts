/**
 * Development only: press 1, 2 or 3 to compare font pairs on the real page, or
 * open it with ?fonts=2. The pairs are defined in styles.css under data-fonts.
 * Once a pair is chosen, delete this file, its import in main.tsx, the unused
 * pairs in styles.css and their packages.
 */
import '@fontsource-variable/oxanium'
import '@fontsource-variable/exo-2'
import '@fontsource-variable/unbounded'
import '@fontsource-variable/outfit'

const use = (pair: string) => {
  if (/^[123]$/.test(pair)) document.documentElement.dataset.fonts = pair
}
use(new URLSearchParams(location.search).get('fonts') ?? '1')
addEventListener('keydown', (e) => {
  if (!(e.target instanceof HTMLTextAreaElement) && !e.altKey && !e.ctrlKey && !e.metaKey) use(e.key)
})
