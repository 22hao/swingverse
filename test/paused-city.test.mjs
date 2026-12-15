// The city's name stays in reach on the pause card: the menu's dialog keeps
// it above its backdrop while open (keep.js), and it shows in play and on
// the pause card alone, never over another card in the dialog.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { keeper } from '../src/game/input/keep.js'

const source = name => readFileSync(new URL('../src/'+name,import.meta.url),'utf8')
// Just enough of a page: nodes that hold one another, and a dialog that opens.
function node(name, buttons = []) {
  const n = {name, parentNode:null, children:[], buttons,
    append(child) {
      if (child.parentNode) child.parentNode.children.splice(child.parentNode.children.indexOf(child),1)
      child.parentNode = n
      n.children.push(child)
      n.moves = (n.moves||0)+1
    },
    contains(other) { for (let at = other; at; at = at.parentNode) if (at === n) return true; return false },
    querySelectorAll(query) { assert.equal(query,'button'); return n.buttons }}
  return n
}
function page() {
  const body = node('body'), dialog = node('dialog'), chip = node('chip',['toggle','manhattan','sunset'])
  dialog.open = false
  body.append(chip)
  let listOpen = false, closed = 0
  const back = () => { if (!listOpen) return false; listOpen = false; closed++; return true }
  return {body, dialog, chip, back, open(){ listOpen = true }, get listOpen(){ return listOpen }, get closed(){ return closed }}
}

test('keep: the piece is in the dialog while it is open, and back in the page after',()=>{
  const p = page(), kept = keeper(p.dialog,p.body)
  kept.keep(p.chip,p.back)
  assert.equal(p.chip.parentNode,p.body,'Shut: it stays in the page')
  p.dialog.open = true
  kept.place()
  assert.equal(p.chip.parentNode,p.dialog,'Open: in the dialog, above its backdrop')
  assert.equal(p.dialog.children.at(-1),p.chip,'After the card in the focus order')
  // Placing again moves nothing.
  const moves = p.dialog.moves
  kept.place()
  assert.equal(p.dialog.moves,moves)
  p.dialog.open = false
  kept.place()
  assert.equal(p.chip.parentNode,p.body)
  assert(!p.dialog.contains(p.chip))
})

test('keep: a move closes its list; Escape and B close the list before they resume',()=>{
  const p = page(), kept = keeper(p.dialog,p.body)
  kept.keep(p.chip,p.back)
  // A list open in play closes as the menu opens.
  p.open()
  p.dialog.open = true
  kept.place()
  assert.equal(p.listOpen,false)
  // In the menu: back() closes an open list and says so; with none open it lets the menu go on.
  p.open()
  assert.equal(kept.back(),true)
  assert.equal(p.listOpen,false)
  assert.equal(kept.back(),false)
  // A shut dialog has nothing to go back from.
  p.open()
  p.dialog.open = false
  assert.equal(kept.back(),false)
  assert.equal(p.listOpen,true)
})

test('keep: its buttons join the gamepad\'s way round the card only while in the dialog',()=>{
  const p = page(), kept = keeper(p.dialog,p.body)
  assert.deepEqual(kept.buttons(),[],'Nothing kept')
  kept.keep(p.chip,p.back)
  assert.deepEqual(kept.buttons(),[])
  p.dialog.open = true
  kept.place()
  assert.deepEqual(kept.buttons(),['toggle','manhattan','sunset'])
  kept.keep(null)
  assert.deepEqual(kept.buttons(),[])
})

test('the menu keeps the city\'s name, and shows it in play and on the pause card alone',()=>{
  const main = source('main.js'), overlay = source('game/input/overlay.js')
  // The switcher is kept, and its back() closes its list.
  assert.match(main,/const switcher=citySwitch\(\)\n\s*ui\.menu\.keep\(switcher\.node,\(\)=>\{\n\s*if\(!switcher\.node\.classList\.contains\('open'\)\)return false\n\s*switcher\.open\(false\)\n\s*return true\n\s*\}\)/)
  // Asked every frame, before a paused frame returns, and only there.
  const paint = main.slice(main.indexOf('function paint(now){'))
  const rule = 'switcher.show(!ui.hide&&(!state.paused||ui.menu.card))'
  assert(paint.indexOf(rule) > 0 && paint.indexOf(rule) < paint.indexOf('if((state.paused||!elapsed)&&!refresh&&!resize)return'))
  assert.equal(main.split('switcher.show(').length,2)
  // The pause card is up only while no other card is: whatever view() shows
  // instead (results, a board, a panel or any card added later) hides it.
  assert.match(overlay,/get card\(\)\{return menu\.open && !pauseCard\.hidden\}/)
  assert.match(overlay,/pauseCard\.hidden = name !== 'menu'/)
  // The dialog places it as it opens and closes, and asks it first on the way back.
  assert.match(overlay,/menu\.showModal\(\)\n\s*place\(\)/)
  assert.match(overlay,/view\('menu'\)\n\s*place\(\)/)
  assert.match(overlay,/if \(!menu\.open\) return false\n\s*if \(kept\.back\(\)\) return true\n\s*if \(panel\.hidden\) return false/)
  assert.match(overlay,/const more = card === pauseCard \? kept\.buttons\(\) : \[\]/)
  // Escape and B reach back() before they resume.
  assert.match(source('game/controls.js'),/if \(action === 'togglePause' && ui\.back\(\)\) return/)
})
