// The results card and the leaderboard. Both live in the pause dialog, on a
// still frame of the finish, and work by mouse, touch, keyboard and gamepad.
import './race.css'
import { icon, credit } from '../input/ink.js'
import { title, legs } from './course.js'
import { time, gap } from './hud.js'
import { check, reasons, suggest, tidy, longest, plain } from './names.js'
import { picture, blob, send, copy, save, post } from './share.js'
import { shown } from './board.js'

const glyph = path => '<svg aria-hidden="true" viewBox="0 0 24 24">'+path+'</svg>'
const marks = {
  trophy:glyph('<path d="M6 2.6 18.3 2l-.6 5.2c3.9-1.7 4.8 2.9-.9 5.3-1 1.6-2.2 2.7-3.6 3.2l.3 2.8 3.3.4.3 2.6-10.5.3.2-2.8 3.5-.4.1-2.8C8.9 15.1 7.7 14 6.8 12.3 1.3 10.1 1.9 5.3 5.8 7.2zm-.1 6.7C4.6 8.3 4 9.2 6 10.4zm12 .2-.1 1.2c1.8-1.1 1.5-2.1.1-1.2z"/>'),
  share:glyph('<path d="M11 3.2 13.4 3l.3 9.8-2.9.2zM7.2 7.7 12.3 1l4.9 6.3-2.2.2L12.2 4.4 9.4 8zM4 11l3.3-.2-.2 8 9.9-.3-.3-7.8 3.3.2.3 11L3.6 22z"/>'),
  link:glyph('<path class="line" d="M10 14.2c1.6 1.9 3.7 1.8 5.2.3l3.6-3.5c3-3.4-1.6-7.6-4.8-4.7l-1.3 1.2M14 9.8c-1.6-1.9-3.7-1.8-5.2-.3L5.2 13c-3 3.4 1.6 7.6 4.8 4.7l1.3-1.2"/>'),
  save:glyph('<path d="M10.7 2.2 13.4 2l.2 9.3 3.2-3.1 1.5 1.9-6.2 5.7L5.7 10l1.7-1.7 3.4 3.2zM3.4 16.3l2.5-.1.1 3 12-.3-.1-2.9 2.6.2.2 5.5L3.3 22z"/>'),
  post:glyph('<path d="M3 3.1 8.8 3l4 5.4L17.7 3h3L14.2 10.3 21.5 21h-5.7l-4.4-6-5.5 6H2.7l7.3-8zm3.2 1.7 10.4 14.4h1.5L7.9 4.8z"/>'),
  back:glyph('<path d="M10.4 4.3 12.6 6 8.3 10.6l12.6-.5.1 3.4-12.8.3 4.6 4.3-2 2.1L2.7 12z"/>')
}
const button = (cls,label,mark,more='')=>`<button type="button" class="${cls}" ${more}>${mark}<span>${label}</span></button>`
const date = iso=>{
  const d = new Date(iso+'T00:00:00Z')
  return isNaN(d) ? '' : d.toLocaleDateString('en',{day:'numeric',month:'short',timeZone:'UTC'})
}
const place = rank=>rank ? '#'+rank : '#1000+'
// What the letter wheel on a gamepad turns through. The last is "no letter".
const wheel = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 _-'

// Each board by name, and after a rank.
const boards = {day:['Today',' today'],all:['All time',' all time']}
// Tabs only when there is more than one board to show.
const switched = shown.length > 1
const tabs = cls=>switched ? `
    <div class="tabs ${cls}" role="tablist" aria-label="Board">
      ${shown.map((b,i)=>`<button type="button" role="tab" data-tab="${b}" aria-selected="${!i}">${boards[b][0]}</button>`).join('')}
    </div>` : ''
const panel = switched ? 'tabpanel' : 'region'
const markup = `
  <section class="results" aria-labelledby="race-title">
    <header>
      <h2 id="race-title">Finish</h2>
      ${button('trophy','Board',marks.trophy,'data-go="board" aria-label="Leaderboard"')}
    </header>
    <div class="top">
    <div class="clock"><time></time><span class="versus"></span></div>
    <form class="entry" novalidate hidden>
      <label for="race-name">Your name for the board</label>
      <div class="field">
        <input id="race-name" name="name" type="text" maxlength="${longest}" autocomplete="off" autocapitalize="words"
               autocorrect="off" spellcheck="false" enterkeyhint="send" aria-describedby="race-say">
        <button type="submit" class="send">${icon('flag')}<span>Submit</span></button>
      </div>
      <div class="pad-tip">D-pad: pick letters, A when done</div>
    </form>
    <div class="say" id="race-say" role="status"></div>
    </div>
    <div class="standings" hidden>
      ${tabs('mini')}
      <div class="ranks" tabindex="0" role="${panel}" aria-label="${title} times">
        <ol></ol>
        <div class="state" role="status"></div>
      </div>
    </div>
    <div class="side">
    <ol class="legs"></ol>
    <div class="ticks" aria-hidden="true"></div>
    </div>
    <div class="foot">
    <footer>
      <button type="button" class="again" data-do="reset">${icon('reset')}<span>Retry</span><kbd>R</kbd></button>
      ${button('share','Share',marks.share)}
      <button type="button" class="roam" data-do="resume">${icon('play')}<span>Free roam</span></button>
    </footer>
    <div class="sheet" hidden>
      ${button('copy','Copy link',marks.link)}
      ${button('save','Save image',marks.save)}
      ${button('post','Post on X',marks.post)}
    </div>
    </div>
  </section>
  <section class="board" aria-labelledby="board-title" hidden>
    <header>
      <h2 id="board-title">Leaderboard</h2>
      ${button('back','Back',marks.back)}
    </header>
    ${tabs('full')}
    <div class="list" tabindex="0" role="${panel}" aria-label="${title} times">
      <ol></ol>
      <div class="state" role="status"></div>
    </div>
    <div class="mine" hidden></div>
    <div class="unsent" hidden><span></span><button type="button" class="offer">Submit it</button></div>
    <form class="rename" novalidate hidden>
      <span class="as">Racing as <b></b></span>
      <input name="name" type="text" maxlength="${longest}" autocomplete="off" autocapitalize="words"
             autocorrect="off" spellcheck="false" enterkeyhint="done" aria-label="Leaderboard name" hidden>
      <button type="button" class="change">Change</button>
      <button type="submit" class="keep" hidden>Save</button>
    </form>
  </section>
  ${credit}`

const stale = 'The game has been updated. Reload the page to race for the board. This time is saved on this device.'
const unreachable = 'Couldn’t reach the leaderboard. Try again'
// How many rows the results card shows before the player's own.
const top = 10
const today = ()=>new Date().toISOString().slice(0,10)

export function racePanel({host,board,view,device,frame,shared}) {
  host.innerHTML = markup
  const get = q=>host.querySelector(q)
  const results = get('.results'), table = get('.board')
  const heading = get('#race-title'), clock = get('.clock time'), versus = get('.versus')
  const entry = get('.entry'), field = get('#race-name'), sendButton = get('.send'), sendLabel = get('.send span')
  const say = get('.say')
  const standings = get('.standings'), ranks = get('.ranks ol'), ranksState = get('.ranks .state'), ranksBox = get('.ranks')
  const legList = get('.legs'), ticks = get('.ticks')
  const sheet = get('.sheet'), trophy = get('.trophy')
  const list = get('.list ol'), state = get('.list .state'), pinned = get('.mine'), scroller = get('.list')
  const unsent = get('.unsent')
  const rename = get('.rename'), renameField = rename.elements.name
  let result, data, loading, tab = shown[0], cardTab = shown[0], origin = 'menu', counted = false
  let file, making, opened = 0, caret = 0, typed = false

  // Every name on screen is set as text, never as markup.
  const cell = (cls,value)=>{
    const e = document.createElement('span')
    e.className = cls
    e.textContent = value
    return e
  }
  function row(rank,entry,own) {
    const li = document.createElement('li')
    if (own) li.className = entry.would ? 'own would' : 'own'
    li.append(cell('rank',rank),cell('name',entry.name),cell('time',time(entry.time)),
      cell('date',entry.would ? 'this run' : date(entry.date)))
    return li
  }

  // The list as it stands with the player in it: at their best on the
  // board, or, before this run is sent, at this run's time if it is better.
  // This browser's entry may also be newer than the shared, briefly cached
  // list. Returns the rows, where the player's row is, and its rank (null
  // beyond a full list when the server has not said).
  function placed(name,forRun=result) {
    const given = data?.boards[name]
    const rows = (given?.rows || []).slice()
    const full = rows.length >= 50
    const own = board.own[name], mine = board.name
    let time = own && mine ? own.time : undefined, when = own?.date, would = false, spelled = mine
    // The list holds each name once, as plain() reads it. The player's row
    // is their name's row: another browser under the same name may hold it
    // with a better time, and then it stays as it is, marked as theirs.
    if (own && mine) {
      const i = rows.findIndex(r=>plain(r.name) === plain(mine))
      if (i >= 0) {
        const [r] = rows.splice(i,1)
        if (r.time < time) { time = r.time; when = r.date; spelled = r.name }
      }
    }
    if (forRun && !forRun.sent && board.available && board.status !== 'stale' && !(time <= forRun.time)) {
      time = forRun.time
      when = today()
      would = true
    }
    if (time === undefined) return {rows,at:-1,rank:null}
    let at = rows.findIndex(r=>r.time > time)
    if (at < 0) at = rows.length
    let rank = at+1
    if (full && at >= rows.length) rank = would ? null : given?.rank ?? own?.rank ?? null
    const typedName = check(field.value).name
    rows.splice(at,0,{name:would ? typedName || mine || 'You' : spelled,time,date:when,would})
    return {rows,at,rank}
  }

  // Rows into a list: the first `count`, then a gap and the player's own
  // row with its rank when it falls further down.
  function fill(ol,name,count,forRun) {
    const {rows,at,rank} = placed(name,forRun)
    ol.replaceChildren()
    rows.slice(0,count).forEach((r,i)=>ol.append(row(i+1,r,i === at)))
    if (at >= count) {
      const gap = document.createElement('li')
      gap.className = 'gap'
      gap.setAttribute('aria-hidden','true')
      gap.textContent = '⋮'
      ol.append(gap,row(rank ? rank : '50+',rows[at],true))
    }
    return {rows,at,rank}
  }

  function fetchBoard() {
    loading ??= board.load().then(d=>{
      loading = null
      if (d) data = d
      return d
    })
    return loading
  }

  function tell(text,tone='') {
    say.textContent = text
    say.className = 'say '+tone
  }

  // What the board says of this run: where it would stand before it is
  // sent, where it stands after.
  function standing() {
    if (!result) return
    const parts = []
    if (result.sent) {
      // The ranks the board gave when it took the run.
      for (const b of shown) if (board.own[b]) parts.push(place(board.own[b].rank)+boards[b][1])
      if (parts.length) tell(parts.join('  ·  '),'rank')
      return
    }
    // A run waiting to be sent keeps saying so until it is.
    if (!data || board.status !== 'on' || result.failed) return
    const at = shown.map(b=>placed(b))
    const would = at[0].rows[at[0].at]?.would
    shown.forEach((b,i)=>{
      const {at:where,rank} = at[i]
      if (where >= 0) parts.push((rank ? '#'+rank : 'outside the top 50')+boards[b][1])
    })
    tell((would ? 'Would be ' : 'Your best stays ')+parts.join('  ·  '),'would')
  }

  function paintCard() {
    if (!result) return
    const on = board.available
    standings.hidden = !on
    trophy.hidden = !on
    for (const t of standings.querySelectorAll('[role="tab"]')) t.setAttribute('aria-selected',String(t.dataset.tab === cardTab))
    if (!on) return
    if (!data) {
      ranks.replaceChildren()
      empty(ranksState)
      return
    }
    const {rows} = fill(ranks,cardTab,top,result)
    ranksState.textContent = rows.length ? '' : cardTab === 'day' ? 'No times yet today. Be the first.' : 'No times yet.'
    standing()
  }

  // The words for a board with nothing to show: loading, out of reach, or
  // older than the game on the server.
  function empty(node) {
    const old = board.status === 'stale'
    node.textContent = loading && !old ? 'Loading…' : old ? 'The game has been updated.' : 'Can’t reach the leaderboard right now.'
    if (loading && !old) return
    const again = document.createElement('button')
    again.type = 'button'
    again.className = old ? 'refresh' : 'reload'
    again.textContent = old ? 'Reload the page' : 'Try again'
    node.append(' ',again)
  }

  // Draw the share picture ahead of the tap: a share sheet only opens
  // straight from a press, with no waiting in between.
  function prepare() {
    file = null
    const current = result
    const own = board.own[shown[0]]
    making = picture({frame:frame(),result,name:result.sent ? board.name : '',
      rank:result.sent && own?.rank ? '#'+own.rank+boards[shown[0]][1] : ''})
      .then(blob).then(b=>{
        if (b && current === result) file = new File([b],title.toLowerCase().replace(/\W+/g,'-')+'-'+time(result.time).replace(/\D/g,'-')+'.jpg',{type:'image/jpeg'})
        return file
      }).catch(()=>null)
  }

  // The form, by the state of the board and of this run.
  function form() {
    if (!result) return
    const old = board.status === 'stale'
    entry.hidden = !board.available || old || !!result.sent || !!result.refused
    if (old) tell(stale,'bad')
  }

  function openResults(next) {
    result = next
    board.keep(result)
    counted = false
    typed = false
    opened = performance.now()
    origin = 'results'
    cardTab = shown[0]
    heading.textContent = result.record && result.previous ? 'New best' : 'Finish'
    clock.textContent = time(result.time)
    const {previous} = result
    versus.textContent = !previous ? 'First finish' :
      result.record ? gap(result.time-previous.at(-1))+' on your best' : 'Best  '+time(previous.at(-1))
    versus.className = 'versus'+(previous && result.record ? ' ahead' : '')
    legList.replaceChildren()
    legs.forEach(({name,end})=>{
      const i = end
      const li = document.createElement('li')
      li.append(cell('leg',name),cell('time',time(result.splits[i])))
      if (previous) {
        const delta = result.splits[i]-previous[i]
        li.append(cell(delta < 0 ? 'ahead' : delta > 0 ? 'behind' : 'even',gap(delta)))
      }
      legList.append(li)
    })
    ticks.replaceChildren(...result.splits.map((t,i)=>{
      const mark = document.createElement('i')
      const lap = t-(result.splits[i-1] || 0), old = previous ? previous[i]-(previous[i-1] || 0) : lap
      mark.className = lap < old ? 'ahead' : lap > old ? 'behind' : 'even'
      return mark
    }))
    sheet.hidden = true
    tell('')
    entry.classList.remove('busy')
    sendLabel.textContent = 'Submit'
    // After every finished run: the name, prefilled after the first time,
    // and Submit. Only a site with no board, or a page older than the
    // board, goes without.
    if (!field.value || !typed) field.value = board.name || field.value || suggest()
    caret = 0
    form()
    if (result.sent) standing()
    // The board straight away, from the last read while a new one loads.
    paintCard()
    if (board.available || board.status === undefined) refresh()
    results.hidden = false
    table.hidden = true
    view('race')
    prepare()
    // Leave the keys a player is still holding from the run without effect.
    const first = device() === 'gamepad' ? entry.hidden ? get('.again') : sendButton : host
    queueMicrotask(()=>first.focus({preventScroll:true}))
  }

  // Read the board again for the card. A busy phone or a slow network gets a
  // second try; after that the board's own retries take over.
  function refresh() {
    const current = result
    fetchBoard().then(d=>d || new Promise(go=>setTimeout(go,2000)).then(fetchBoard))
      .then(()=>{ if (current === result && !results.hidden) { form(); paintCard() } })
    paintCard()
  }

  async function submit() {
    if (entry.classList.contains('busy') || performance.now()-opened < 450) return
    const named = check(field.value)
    if (named.error) {
      tell(reasons[named.error],'bad')
      field.focus()
      return
    }
    field.value = named.name
    entry.classList.add('busy')
    sendLabel.textContent = 'Saving…'
    tell('Saving…')
    const current = result
    const reply = await board.submit(named.name,current,device())
    if (current === result) answer(reply)
  }

  // The board's answer to this run, from a press or from a retry by itself.
  function answer(reply) {
    result.failed = false
    entry.classList.remove('busy')
    sendLabel.textContent = 'Submit'
    if (reply.error) {
      if (reply.error === 'name') {
        tell(reasons[reply.reason] || reasons.blocked,'bad')
        field.focus()
        field.select()
      } else if (reply.error === 'sent') {
        tell('This run is already on the board.')
        form()
        data = null
        refresh()
      } else if (reply.error === 'run') {
        result.refused = true
        form()
        tell('The board can’t take this run: the times don’t fit the course. It is saved on this device.','bad')
      } else if (reply.error === 'version') {
        form()
      } else {
        // Out of reach: the run and the name stay, and go by themselves when the board is back.
        result.failed = true
        sendLabel.textContent = 'Try again'
        tell(unreachable+'. Your time is kept and goes on the board when it’s back.','bad')
        paintCard()
      }
      return
    }
    form()
    data = null
    standing()
    refresh()
    prepare()
    if (host.contains(document.activeElement) && document.activeElement !== host || device() === 'gamepad')
      get('.again').focus({preventScroll:true})
  }

  // A run the player asked to send, sent by itself once the board came back.
  board.on(event=>{
    if (event.type === 'sent' && event.result === result && result.failed) answer(event.reply)
    else if (event.type === 'status') {
      // Only a card or a board on screen reads the board again.
      if (!host.closest('[hidden]') && host.offsetParent) {
        const card = result && !results.hidden, list = !table.hidden
        if (event.status === 'on' && !data && !loading && (card || list)) {
          if (card) refresh()
          else fetchBoard().then(paint)
        } else if (card) { form(); paintCard() }
      }
    }
  })

  function count() {
    if (!counted) shared?.()
    counted = true
  }
  async function share() {
    await making
    const outcome = await send(file,result)
    if (outcome === 'shared') return count()
    if (outcome === 'cancelled') return
    sheet.hidden = false
    get('.save').hidden = !file
    get('.copy').focus({preventScroll:true})
  }

  function paint() {
    for (const t of table.querySelectorAll('[role="tab"]')) t.setAttribute('aria-selected',String(t.dataset.tab === tab))
    list.replaceChildren()
    pinned.replaceChildren()
    pinned.hidden = true
    const named = board.name
    rename.hidden = !named
    rename.querySelector('b').textContent = named
    // A finished run of this visit that is not on the board yet.
    const held = origin === 'menu' ? board.held : null
    unsent.hidden = !held || board.status === 'stale'
    if (held) unsent.firstChild.textContent = 'Your '+time(held.result.time)+' isn’t on the board yet.'
    if (!data) {
      empty(state)
      return
    }
    const forRun = origin === 'results' ? result : null
    const {rows,at,rank} = placed(tab,forRun)
    rows.slice(0,50).forEach((r,i)=>list.append(row(i+1,r,i === at)))
    state.textContent = rows.length ? '' : tab === 'day' ? 'No times yet today. Set the first.' : 'No times yet.'
    if (at >= 0 && named && !rows[at].would) {
      const ol = document.createElement('ol')
      ol.append(row(rank ?? '50+',rows[at],true))
      pinned.append(cell('label','Your best'),ol)
      pinned.hidden = false
    }
    scroller.scrollTop = 0
  }

  function openBoard(from=origin) {
    origin = from
    results.hidden = true
    table.hidden = false
    view('race')
    editing(false)
    data = null
    fetchBoard().then(paint)
    paint()
    queueMicrotask(()=>(table.querySelector('[aria-selected="true"]') || scroller).focus({preventScroll:true}))
  }

  function editing(on) {
    renameField.hidden = rename.querySelector('.keep').hidden = !on
    rename.querySelector('.as').hidden = rename.querySelector('.change').hidden = on
    if (on) {
      renameField.value = board.name
      renameField.focus()
      renameField.select()
    }
  }

  function back() {
    if (origin === 'results' && result) {
      table.hidden = true
      results.hidden = false
      form()
      paintCard()
      trophy.focus({preventScroll:true})
    } else view('menu')
  }

  host.addEventListener('click',e=>{
    const hit = e.target.closest('button')
    if (!hit) return
    if (hit.dataset.go === 'board') openBoard('results')
    else if (hit.classList.contains('back')) back()
    else if (hit.dataset.tab && hit.closest('.mini')) { cardTab = hit.dataset.tab; paintCard() }
    else if (hit.dataset.tab) { tab = hit.dataset.tab; paint() }
    else if (hit.classList.contains('reload')) {
      board.retry()
      if (!results.hidden) refresh()
      else { fetchBoard().then(paint); paint() }
    }
    else if (hit.classList.contains('refresh')) location.reload()
    else if (hit.classList.contains('offer') && board.held) openResults(board.held.result)
    else if (hit.classList.contains('share')) share()
    else if (hit.classList.contains('copy')) copy(result).then(done=>{ tell(done ? 'Link copied.' : 'Copy this link: '+location.host); if (done) count() })
    else if (hit.classList.contains('save')) { if (file) { save(file); count() } }
    else if (hit.classList.contains('post')) { post(result); count() }
    else if (hit.classList.contains('change')) editing(true)
  })
  entry.addEventListener('submit',e=>{ e.preventDefault(); submit() })
  rename.addEventListener('submit',async e=>{
    e.preventDefault()
    const named = check(renameField.value)
    if (named.error) { state.textContent = reasons[named.error]; return }
    const reply = await board.rename(named.name)
    if (reply.error) {
      state.textContent = reply.error === 'name' ? reasons[reply.reason] || reasons.blocked :
        reply.error === 'busy' ? 'Just a moment. Try again in a few seconds.' : unreachable+'.'
      return
    }
    editing(false)
    if (!typed) field.value = board.name
    data = null
    fetchBoard().then(paint)
    paint()
  })
  for (const input of [field,renameField]) input.addEventListener('input',()=>{
    const clean = tidy(input.value)
    if (clean !== input.value) input.value = clean
    if (input === field) {
      typed = true
      // The row that would be the player's follows the name as it is typed.
      const own = ranks.querySelector('.would .name')
      if (own) own.textContent = check(clean).name || board.name || 'You'
    }
  })
  // Keep the field in view above an on-screen keyboard without moving the card.
  field.addEventListener('focus',()=>setTimeout(()=>field.scrollIntoView({block:'nearest',behavior:'smooth'}),250))

  // Gamepad: 0 presses, +-1 moves left or right, +-2 up or down.
  function spin(input,step) {
    const text = input.value.padEnd(caret+1,' ').split('')
    const at = Math.max(0,wheel.indexOf(text[caret].toUpperCase()))
    text[caret] = wheel[(at+step+wheel.length)%wheel.length]
    // The first turn of the wheel replaces a suggested name, not just its first letter.
    if (!typed) for (let i=caret+1;i<text.length;i++) text[i] = ''
    typed = true
    input.value = tidy(text.join('')).replace(/^ +/,'') || 'A'
    input.setSelectionRange(caret,caret+1)
  }
  function navigate(step) {
    if (performance.now()-opened < 450) return
    const focus = document.activeElement
    const visible = [...host.querySelectorAll('button,input,.list,.ranks')].filter(b=>b.offsetParent && !b.disabled)
    if (focus === field || focus === renameField) {
      if (Math.abs(step) === 2) return spin(focus,step < 0 ? 1 : -1)
      if (step === 1 && caret < Math.min(longest-1,focus.value.length)) {
        caret++
        if (caret >= focus.value.length) focus.value += 'A'
        return focus.setSelectionRange(caret,caret+1)
      }
      if (step === -1 && caret > 0) return focus.setSelectionRange(--caret,caret+1)
      if (!step) {
        focus.value = focus.value.trimEnd()
        return (focus === field ? sendButton : rename.querySelector('.keep')).focus()
      }
    }
    const scrolls = focus === scroller || focus === ranksBox
    if (scrolls && Math.abs(step) === 2) {
      const before = focus.scrollTop
      focus.scrollTop += Math.sign(step)*96
      if (focus.scrollTop !== before) return
    }
    const i = Math.max(0,visible.indexOf(focus))
    if (!step) {
      if (focus === field || scrolls || !visible.includes(focus)) return
      return focus.click()
    }
    let next
    if (Math.abs(step) === 1) next = visible[(i+step+visible.length)%visible.length]
    else {
      // Move to the nearest control on the row above or below.
      const y = visible[i].getBoundingClientRect(), dir = Math.sign(step)
      const rowsOf = visible.filter(b=>(b.getBoundingClientRect().top-y.top)*dir > 6)
      const edge = rowsOf.length ? (dir > 0 ? Math.min : Math.max)(...rowsOf.map(b=>b.getBoundingClientRect().top)) : null
      next = rowsOf.filter(b=>Math.abs(b.getBoundingClientRect().top-edge) < 6)
        .sort((a,b)=>Math.abs(a.getBoundingClientRect().left-y.left)-Math.abs(b.getBoundingClientRect().left-y.left))[0] ||
        visible[(i+dir+visible.length)%visible.length]
    }
    next.focus()
    if (next === field || next === renameField) {
      caret = 0
      next.setSelectionRange(0,1)
    }
  }

  return {results:openResults,board:openBoard,back,navigate,
    get open(){return !results.hidden || !table.hidden},
    get showing(){return !host.hidden && !table.hidden}}
}
