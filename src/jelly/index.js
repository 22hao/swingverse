// Jelly Games, the author's party games: the game tells of them once, with a
// card of their own. Built in only when the build sets JELLY=on (see
// vite.config.js). This is when it comes up; how it looks and what it does
// is panel.js's. The game loads this once play has begun, as it does the
// radio (main.js), and the card and its picture are fetched only as it is
// about to show.
//
// Never in play. It has two moments, and takes the first that comes:
//   arriving  someone who has played here on an earlier visit, once the
//             loading screen has gone and before their first move, while the
//             city's name is up;
//   paused    the pause menu, opened by itself, by someone who has played on
//             an earlier visit or for a minute of this one.
// Never while a run's clock counts, in a frame or out of sight. A player who
// presses anything as it is on its way has other things to do: it waits for
// the next pause.
//
// Once on a device, however it is answered: that is kept in this browser
// before it shows, and where it cannot be kept it stays away.
import { player } from '../game/signup.js'

const key = 'swing-jelly'

// Seconds of play on a first visit before a pause may bring it.
export const ENOUGH = 60
// A card longer on its way than this, in ms, is too late for its moment.
export const LATE = 2000

// Whether this browser has played on an earlier visit: it first moved at
// least half an hour ago. A reload, or the other city, is the same visit.
// The play counts' ID, made at that first move to last 90 days
// (game/stats.js), says when: it has less left than one made since.
const LASTS = 90*864e5
export const FIRST = 30*60e3
export const returning = (read, now = Date.now()) => !!player(read,now) && !player(read,now+LASTS-FIRST)

// Whether it may come up now: `returning`, as above, and what the game says
// (main.js). `played`: the seconds of play on this visit; `arriving`:
// whether the city's name is up before the first move; `menu`: whether the
// pause card itself is; `run`: whether a run's clock counts; `framed` and
// `hidden`: whether the page is in a frame or out of sight.
export function due({returning=false, played=0, arriving=false, menu=false, run=false, framed=false, hidden=false}) {
  if (run || framed || hidden) return false
  return menu ? returning || played >= ENOUGH : arriving && returning
}

// `facts()`: what the game says, asked as a moment comes and again as the
// card is ready; `show(card)`: up it comes, the menu's own way.
export function jelly({facts, show, load = () => import('./panel.js').then(m=>m.jellyPanel()), storage = () => localStorage,
  page = globalThis, now = Date.now}) {
  const read = key => storage().getItem(key)
  // Storage that cannot be read counts as if it had been shown.
  const seen = () => { try { return read(key) !== null } catch { return true } }
  function keep() {
    try { storage().setItem(key,'shown') } catch { /* Then it is not kept. */ }
    return seen()
  }
  const may = () => !seen() && due({...facts(),returning:returning(read,now())})
  let card = null, paused = false

  // `gone`: what it waits for besides the card, if anything.
  async function moment(gone) {
    const began = now()
    // What opened the menu may go on to one of its pages.
    await null
    if (!may()) return
    const pressed = new AbortController(), {signal} = pressed
    for (const type of ['pointerdown','keydown','focusin'])
      page.addEventListener(type,()=>pressed.abort(),{capture:true,signal})
    card ??= load().catch(()=>card = null)
    const [ready] = await Promise.all([card,gone])
    const free = !signal.aborted
    pressed.abort()
    if (ready && free && now()-began < LATE && may() && keep()) show(ready)
  }

  return {
    // The page has loaded, and its loading screen is going: `gone` settles
    // once it has.
    arrive: gone => { moment(gone) },
    // After each change in the game: a pause is a moment as it begins.
    sync(on) {
      if (on && !paused) moment()
      paused = on
    }
  }
}
