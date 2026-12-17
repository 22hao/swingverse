// The Username panel: offered to the pause menu (overlay.js offer), it
// takes the menu's place when its button is chosen, until Back. One field
// holds the player's name, the one the leaderboard keeps and the one the
// others in the city see above them, and Save asks the board for it. What
// a name may be is the board's to say (names.js, entry.js): the field is
// the board's own, tidied as it is typed, and a name the board will not
// take is refused in the board's words. A player with no name yet is given
// one to start from.
import './username.css'
import { check, reasons, suggest, longest } from './names.js'
import { typing, tidied, refusal, spun } from './entry.js'

const glyph = path=>'<svg aria-hidden="true" viewBox="0 0 24 24">'+path+'</svg>'
const arrow = glyph('<path d="M10.4 4.3 12.6 6 8.3 10.6l12.6-.5.1 3.4-12.8.3 4.6 4.3-2 2.1L2.7 12z"/>')
const tick = glyph('<path d="m2.6 12.6 2.3-2.2 4.6 4.5L19.4 4l2.2 2.3L9.6 19.8z"/>')
const pause = ms=>new Promise(resolve=>setTimeout(resolve,ms))

export const markup = ()=>'<header><h2 id="username-title">Username</h2>'+
  `<button type="button" class="back">${arrow}<span>Back</span></button></header>`+
  '<p id="username-about">Shown above you to others in the city, and beside your times on the leaderboard.</p>'+
  `<form novalidate><input name="name" ${typing} aria-label="Username" aria-describedby="username-about">`+
  `<button type="submit" class="keep">${tick}<span>Save</span></button></form>`+
  '<div class="say" role="status"></div>'

// What the panel says of the board's answer to a name (board.js rename).
export const said = reply=>reply.error ? refusal(reply) : 'Saved. You are '+reply.name+'.'

// `board`: the leaderboard, for the name it holds (`name`) and to change
// it (`rename`). `wait`: ms before asking again when the board asks for a
// moment, as it does of a name changed just after a run.
export function usernamePanel({board,wait = 3000}) {
  const node = document.createElement('div')
  node.className = 'username'
  node.setAttribute('role','group')
  node.setAttribute('aria-labelledby','username-title')
  node.innerHTML = markup()
  const form = node.querySelector('form'), field = node.querySelector('input'), keep = node.querySelector('.keep')
  const backButton = node.querySelector('.back'), say = node.querySelector('.say')
  // `typed`: whether the field's name has been touched since the panel
  // opened. `caret`: the letter a gamepad's wheel turns.
  let back = ()=>{}, saving = false, typed = false, caret = 0, opened = 0

  function tell(text,bad = false) {
    say.textContent = text
    say.classList.toggle('bad',bad)
  }
  async function save() {
    if (saving) return
    const picked = check(field.value)
    if (picked.error) {
      tell(reasons[picked.error],true)
      field.focus()
      return
    }
    field.value = picked.name
    if (picked.name === board.name) return tell(said({name:picked.name}))
    const turn = opened
    saving = true
    node.classList.add('busy')
    tell('Saving…')
    let reply
    for (let tries = 0; ; tries++) {
      reply = await board.rename(picked.name)
      if (reply.error !== 'busy' || tries === 3) break
      await pause(wait)
    }
    saving = false
    node.classList.remove('busy')
    // Left and opened again meanwhile: the answer is no longer for this field.
    if (turn !== opened) return
    tell(said(reply),!!reply.error)
    if (reply.error) return field.focus()
    field.value = reply.name
    if (node.contains(document.activeElement)) backButton.focus({preventScroll:true})
  }
  form.addEventListener('submit',e=>{ e.preventDefault(); save() })
  node.addEventListener('click',e=>{ if (e.target.closest('.back')) back() })
  tidied(field,()=>{ typed = true })
  // Keep the field in view above an on-screen keyboard without moving the card.
  field.addEventListener('focus',()=>setTimeout(()=>field.scrollIntoView({block:'nearest',behavior:'smooth'}),250))

  // Into the menu's panel, with the name ready to type over.
  function open(panel,done) {
    back = done
    opened++
    panel.append(node)
    field.value = board.name || suggest()
    typed = false
    caret = 0
    tell('')
    field.focus({preventScroll:true})
    field.select()
  }
  // A gamepad: 0 presses, +-1 moves left or right, +-2 up or down. In the
  // field, up and down turn the letter under the caret, left and right
  // move it, and a press goes on to Save, as on the board's own field.
  function navigate(step) {
    const stops = [backButton,field,keep], focus = document.activeElement
    if (focus === field) {
      if (Math.abs(step) === 2) {
        field.value = spun(field.value,caret,step < 0 ? 1 : -1,!typed)
        typed = true
        return field.setSelectionRange(caret,caret+1)
      }
      if (step === 1 && caret < Math.min(longest-1,field.value.length)) {
        caret++
        if (caret >= field.value.length) field.value += 'A'
        return field.setSelectionRange(caret,caret+1)
      }
      if (step === -1 && caret > 0) return field.setSelectionRange(--caret,caret+1)
      if (!step) {
        field.value = field.value.trimEnd()
        return keep.focus()
      }
    }
    const i = Math.max(0,stops.indexOf(focus))
    if (!step) return stops[i].click()
    const next = stops[(i+Math.sign(step)+stops.length)%stops.length]
    next.focus()
    if (next === field) {
      caret = 0
      field.setSelectionRange(0,1)
    }
  }
  return {node, open, navigate, label:'Username'}
}
