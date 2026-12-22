// Jelly Games' card as a page of the pause dialog (input/overlay.js offer(),
// at 'jelly'), reached as the menu's other pages are, but with no tile of
// its own: Escape, B and a click outside it leave it the way it came, to the
// game or to the pause card, and a gamepad walks its two buttons. It and its
// picture are fetched only as it is about to show (index.js).
import './panel.css'
import { card } from './card.js'

const picture = new URL('./cast.webp',import.meta.url).href

// How long it takes no answer as it comes up, in ms: a press already on its
// way to the game, or to the menu under it, is not one.
export const SETTLE = 600

// The card, once its picture is ready to draw.
export async function jellyPanel() {
  const image = new Image()
  image.src = picture
  await image.decode()
  const node = document.createElement('div')
  node.className = 'jelly'
  node.tabIndex = -1
  node.setAttribute('role','group')
  node.setAttribute('aria-labelledby','jelly-title')
  node.setAttribute('aria-describedby','jelly-line')
  node.style.setProperty('--cast',`url("${picture}")`)
  node.innerHTML = card()
  const go = node.querySelector('.go'), no = node.querySelector('.no'), stops = [go,no]
  let leave = () => {}
  no.addEventListener('click',()=>leave())
  // The site's tab opens first; the card is gone when the player comes back.
  for (const type of ['click','auxclick'])
    go.addEventListener(type,e=>{ if (e.button < 2) setTimeout(()=>leave()) })
  // Tab is the leaderboard's key elsewhere in the game. Here it goes round
  // the two buttons, and the first of them from the card itself.
  node.addEventListener('keydown',e=>{
    if (e.key !== 'Tab' || e.ctrlKey || e.metaKey || e.altKey) return
    e.preventDefault()
    e.stopPropagation()
    const at = stops.indexOf(document.activeElement)
    stops[e.shiftKey ? (at > 0 ? at : stops.length)-1 : (at+1)%stops.length].focus()
  })
  return {
    // Into the menu's panel. `close` leaves it the way it came.
    open(panel, back, from, close = back) {
      leave = close
      panel.append(node)
      // On the card, not on a button: Space and Enter are the game's keys too.
      node.focus({preventScroll:true})
      const dialog = panel.closest('dialog'), hold = e=>{ e.preventDefault(); e.stopPropagation() }
      dialog.addEventListener('click',hold,{capture:true})
      setTimeout(()=>dialog.removeEventListener('click',hold,{capture:true}),SETTLE)
    },
    // A gamepad's first press shows where it stands, before one is an answer.
    navigate(step) {
      if (stops.includes(document.activeElement)) return false
      go.focus()
    }}
}
