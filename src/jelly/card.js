// Jelly Games' card, as markup from plain strings, so it can be read and
// tested without a page: the wordmark with the characters sitting on it, a
// line, the way there and the way out. How it looks is panel.css's, and when
// it comes up is index.js's.
import { arrow } from '../card.js'
import { JELLY } from '../game/input/ink.js'
import { key } from '../game/input/menu.js'

// The card leads to the author's party games, in a tab of their own. The
// address is the stub's (input/ink.js), the one place the game has it.
export { JELLY }

export const words = {
  name:'Jelly Games',
  line:'Party games in your pocket',
  go:'Play Jelly Games',
  no:'No thanks'
}

// The characters in cast.webp, in its order, each in a square of its own.
// The last is the jelly, which sits on the wordmark's E as it does on the
// site; the others sit along the rest of it.
export const CAST = ['fish','banana','donut','hot sauce','jelly']

// The site's wordmark: its lettering, over the same in pink and in violet,
// each a step further down and to the right.
const letters = 'M119 324q-21 0-44-6-22-7-41-19-18-13-28-31-9-18-5-42 1-4 4-6 4-3 7-3h82q7 0 9 3 3 3 4 10 3 8 7 12 3 4 13 4 11 0 19-7 8-7 12-25l19-93h-118q-5 0-7-3-3-3-2-8l13-59q1-5 5-8 3-3 8-3h211q5 0 7 3 3 3 2 8l-35 166q-8 37-26 60-18 24-47 36-28 11-69 11zM280 320q-5 0-7-3-3-3-2-8l55-258q1-5 5-8 4-3 8-3h205q5 0 7 3 3 3 2 8l-12 56q-1 5-5 8-4 3-8 3h-120l-6 25h111q5 0 7 3 3 4 2 8l-11 52q-1 4-5 8-4 3-8 3h-111l-6 25h124q4 0 6 3 3 3 2 8l-12 56q-1 5-5 8-3 3-8 3zM534 320q-5 0-7-3-3-3-2-8l55-258q1-5 5-8 4-3 8-3h80q4 0 7 3 3 3 2 8l-40 187h111q4 0 6 3 3 3 2 8l-13 60q-1 5-4 8-4 3-9 3zM772 320q-5 0-7-3-3-3-2-8l55-258q1-5 5-8 4-3 8-3h80q4 0 7 3 3 3 2 8l-40 187h111q4 0 6 3 3 3 2 8l-13 60q-1 5-4 8-4 3-9 3zM1040 320q-5 0-7-3-3-3-2-8l17-79-52-178q-2-4 2-8 3-4 8-4h71q8 0 12 4 3 4 3 6l23 80 57-80q1-2 6-6 5-4 13-4h79q6 0 7 4 2 5-1 8l-128 178-17 79q-1 5-5 8-3 3-8 3zM1417 324q-40 0-67-12-27-12-39-36-11-25-5-62 3-16 7-36 4-19 8-36 9-36 31-59 23-23 55-35 32-12 72-12 31 0 55 7 24 7 39 19 15 13 21 29 7 16 3 34 0 4-4 6-3 3-6 3h-89q-4 0-7-1-2-1-4-3 0-2-3-6-2-4-7-7-5-3-15-3-15 0-24 7-9 8-13 23-4 16-8 34-3 17-6 34-4 18 3 26 7 8 22 8 10 0 18-3 8-3 14-9 6-6 8-16v-1h-19q-4 0-7-3-2-3-1-8l9-44q1-4 5-8 4-3 8-3h110q4 0 7 3 2 4 1 8l-10 52q-8 36-31 60-23 25-56 37-34 13-75 13zM1554 320q-4 0-6-4-2-4 0-8l143-255q3-4 8-9 5-4 13-4h89q8 0 11 4 4 5 4 9l35 255q1 6-2 9-4 3-8 3h-72q-8 0-11-3-2-4-3-7l-4-26h-86l-15 26q-2 3-6 7-4 3-12 3zM1702 206h45l-7-75zM1870 320q-5 0-7-3-3-3-2-8l55-258q1-5 5-8 4-3 8-3h63q8 0 11 4 4 5 4 7l38 96 78-96q2-2 7-7 5-4 13-4h63q4 0 7 3 2 3 2 8l-56 258q0 5-4 8-4 3-8 3h-73q-4 0-7-3-2-3-2-8l24-109-36 43q-2 3-7 6-4 4-10 4h-28q-6 0-8-4-3-3-4-6l-18-43-23 109q-1 5-5 8-3 3-8 3zM2200 320q-5 0-7-3-3-3-2-8l55-258q1-5 5-8 4-3 8-3h205q5 0 7 3 3 3 2 8l-12 56q-1 5-5 8-4 3-8 3h-120l-6 25h111q5 0 7 3 3 4 2 8l-11 52q-1 4-5 8-4 3-8 3h-111l-6 25h124q4 0 6 3 3 3 2 8l-12 56q-1 5-5 8-3 3-8 3zM2567 324q-44 0-73-12-28-12-40-32-13-19-9-41 1-4 4-6 3-3 7-3h76q6 0 9 2 3 2 7 5 3 3 7 5 4 2 9 3 5 1 11 1 14 0 23-3 9-3 10-8 1-5-3-8-4-3-15-6-11-3-30-5-31-4-51-16-21-12-30-32-8-19-2-46 8-40 43-63 35-23 89-23 27 0 49 8 23 8 38 20 16 13 24 27 7 15 5 28 0 3-4 6-3 3-6 3h-80q-6 0-9-2-3-2-6-5-1-2-6-4-5-3-13-3-10 0-16 3-5 3-6 8-1 4 2 7 3 3 12 6 9 2 27 4 39 5 61 17 22 12 29 31 7 19 1 45-9 44-45 66-37 23-99 23z'
export const wordmark = `<svg class="wordmark" role="img" aria-label="${words.name}" viewBox="0 36 2774 336">`+
  [['#8a6eff',48],['#ff4d7e',24],['#ffcb2f',0]].map(([ink,step])=>
    `<path fill="${ink}"${step ? ` transform="translate(${step} ${step})"` : ''} d="${letters}"/>`).join('')+'</svg>'

export const card = () => `<h2 id="jelly-title">${wordmark}`+
  `<span class="cast" aria-hidden="true">${CAST.map((who,i)=>`<i style="--i:${i}"></i>`).join('')}</span></h2>`+
  `<p id="jelly-line">${words.line}</p>`+
  `<div class="answer"><a class="go" href="${JELLY}" target="_blank" rel="noopener" aria-label="${words.go}, opens in a new tab" data-pad>`+
  `<span>${words.go}</span>${arrow}</a>`+
  `<button type="button" class="no"><span>${words.no}</span>${key('Esc')}</button></div>`
