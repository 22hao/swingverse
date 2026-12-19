// What a device gives the game to hold: the bytes the streamed city may
// keep on the graphics card, and how many of the city's builders (the
// workers that make its tiles) the page keeps in play. It is made once, as
// the page starts, and everything that scales with the device reads it: the
// room the city lets its spare parts fill (island/spare.js), the distance it
// asks for parts within when that room is short (island/reach.js), and the
// number of builders (island/index.js).
//
// It is derived in this order:
//   1  what the browser says of the device: its tier (graphics.js, from the
//      pointer and navigator.deviceMemory), its cores, its card and its
//      screen;
//   2  a row of the table below, by class. Where the browser says no more
//      (an iPhone or iPad tells no memory) the class alone decides;
//   3  ?budget=N, which asks for N MB whatever the rest says.
// With nothing asked, a device holds exactly what its row says, on every
// visit: what earlier pages went through (one the browser ended, a
// graphics context it took away, a reload) never makes it hold less. A
// row a device cannot hold is made smaller for its whole class.

export const MB = 1048576
// What one builder holds of the page's own memory: its plan, the far data
// and its building heap.
export const BUILDER = 160*MB

// By class: MB of the streamed city on the card (what island/index.js
// counts of tiles, their layers and the far tier), and builders in play.
//   full    a computer on the full tier
//   light   a computer on the light tier (4 GB or less, or Low)
//   phone   a phone or tablet that tells more than 4 GB, or none
//   small   one that tells 4 GB or less
//   ipad, iphone  an Apple card behind a touch screen. Its browser ends a
//           page that holds much more than the city it has drawn, and did
//           within a second or two of a second builder starting.
// Asked for alone, standing still, the city is 185-205 MB at the median
// place on the light tier and 250 MB on the full one, 245-275 MB and
// 345 MB at one place in ten. A row leaves a phone about half of what it
// kept behind the player, and a computer nearly all of it.
export const CLASSES = {
  full:{city:700,builders:3},
  light:{city:400,builders:2},
  phone:{city:300,builders:2},
  small:{city:260,builders:2},
  ipad:{city:300,builders:1},
  iphone:{city:300,builders:1}
}

// The class of a device. gpu: the card's family (vitals.js); screen: its
// two sides in CSS pixels.
export function classOf({low = false,coarse = false,memory,gpu,screen} = {}) {
  if (!low) return 'full'
  if (!coarse) return 'light'
  if (gpu === 'apple') return Math.min(...(screen?.length ? screen : [0])) < 600 ? 'iphone' : 'ipad'
  return memory <= 4 ? 'small' : 'phone'
}

// The builders a tier may start: one fewer than the cores, and no more
// than its rows keep in play. The light tier loads with one. This is known
// before the card is, so the page can start them as it opens.
export function crew({low = false,cores} = {}) {
  const most = Math.max(1,Math.min(low ? CLASSES.light.builders : CLASSES.full.builders,(cores || 2)-1))
  return {most,first:low ? 1 : most}
}

// A comparison on iPhones and iPads, whose browser ends most of the pages
// they open in Manhattan, and ends them in play: in a burst that peaks five
// to ten seconds after the first movement and is all but over a minute
// later, moving or not. A page that gets through that minute goes on at
// full quality. A page there draws one of these arms at random and keeps
// it in the browser, so that a device is the same on every visit:
//   0  bare start: the plainest level and the lowest render scale of the
//      tier from the first frame, with the governor (quality.js) moving
//      neither, for the 60 seconds after it; from then on the governor is
//      the class's own, and climbs to what the device draws at its rate, a
//      step at a time and as ever in a quiet moment of the city's arrival
//   1  least: the least the game holds in play. 100 MB of the streamed city,
//      which is the far tier and the tiles round the player with none of
//      their richer layers (island/reach.js: a tile within the near ring
//      always comes, and its colliders with it); every painted sheet at
//      half its size (render/budget.js); and no more than 12 MB of the
//      builder's answers waiting on the page at once (island/index.js,
//      WAITING), where the class has 32. Some 300 MB on the card where the
//      class's own holds 520, and plainer to look at
//   2  bare: as the bare start, for the whole visit
//   3  bare and least
//   4  bare, and no sound: the audio clock is never started and nothing of
//      the sound is fetched or decoded, whatever the player's switch says
//      (sound.js, silence)
// The table before this one had the class's own, least, the governor kept
// from moving the render scale and the level (still), least and still, and
// bare. Of the pages that reached a first frame the browser ended 22 of 30
// of the class's own and 14 of 21 still, and 4 of 16 least, 4 of 14 least
// and still, and 3 of 11 bare. So the steps of the governor are not what
// ends a page, and neither is what it holds alone: a bare page holds what
// the class's own does and is ended a third as often. It is what the card
// is asked to do in the first half minute of play, the full picture drawn
// while tiles, their layers and the light's bakes arrive and the sound
// starts. The table before that showed nothing: 200 MB of the city, 12 MB
// of answers waiting, and the load's builder kept in play (keep, which no
// arm asks for now). Every arm here does less in that half minute, and
// they are compared with each other: none is the class's own.
// Each page counts its arm with its budget and with a page the browser
// ended (vitals.js, alive.js), so the arms can be compared by how often
// the browser ends them. ?arm=N asks for one on any phone or tablet. To end
// the comparison, give the classes what won and drop ARMS and TRIAL.
const LEAST = {city:100,tight:12,sheets:.5}
export const ARMS = [{bare:true,frees:60},LEAST,{bare:true},{...LEAST,bare:true},{bare:true,silent:true}]
export const TRIAL = ['iphone','ipad']
export const armKey = 'swing-arm'
// The arm this browser drew: kept if it has one, drawn and kept if not.
export function armOf(store,chance = Math.random()) {
  try {
    const kept = store?.getItem(armKey)
    if (/^\d$/.test(kept ?? '') && Number(kept) < ARMS.length) return Number(kept)
  } catch { /* Storage can be refused. */ }
  const arm = Math.min(ARMS.length-1,Math.floor(chance*ARMS.length))
  try { store?.setItem(armKey,String(arm)) } catch { /* Storage can be refused. */ }
  return arm
}

// The budget. ask: ?budget's value; arm: the arm of the comparison drawn,
// or a function that draws it; pick: ?arm's value.
//   arm      the page's arm of the comparison, or null
//   keep     whether the load's builder stays in play
//   tight    the bytes of answers that may wait on the page, where the arm says
//   sheets   the most of its painted size a sheet is sent to the card at,
//            where the arm says
//   still    whether the governor leaves the render scale and the level alone
//   bare     whether the page starts at the plainest level and lowest scale
//   frees    the seconds after its first frame a still governor is let go,
//            or null where it stays still
//   silent   whether the page makes no sound and fetches none
//   kind     the class
//   bytes    the streamed city on the card
//   workers  builders in play
//   own      the class's own bytes and builders, before the ask
//   scale    bytes over the class's own: 1 with nothing asked
//   asked    whether ?budget chose the bytes
export function budget({low = false,coarse = false,memory,cores,gpu,screen,ask,arm,pick} = {}) {
  const kind = classOf({low,coarse,memory,gpu,screen}), row = CLASSES[kind]
  const most = Math.min(row.builders,crew({low,cores}).most)
  const asked = ask != null && ask !== '' && Number(ask) > 0 ? Number(ask) : null
  // An arm is drawn only on a class that is compared, and asked for by
  // hand on any phone or tablet. ?budget chooses the bytes over either.
  const picked = pick != null && /^\d$/.test(String(pick)) && Number(pick) < ARMS.length && low && coarse ? Number(pick) : null
  const drawn = picked ?? (TRIAL.includes(kind) ? typeof arm === 'function' ? arm() : arm : null)
  const tried = Number.isInteger(drawn) && drawn >= 0 && drawn < ARMS.length ? drawn : null
  const way = tried === null ? {} : ARMS[tried]
  const bytes = Math.round((asked ?? way.city ?? row.city)*MB)
  const scale = bytes/(row.city*MB)
  // Fewer bytes keep fewer builders, and more bytes no more than the
  // class's own. The full tier starts all of its with the page and keeps
  // them: only the light tier starts them again in play (island/index.js).
  const workers = low ? Math.max(1,Math.min(most,Math.floor(row.builders*scale+1e-9))) : most
  return Object.freeze({kind,bytes,workers,scale,asked:asked !== null,arm:tried,keep:!!way.keep,tight:way.tight ? way.tight*MB : null,sheets:way.sheets ?? null,
    still:!!(way.still || way.bare),bare:!!way.bare,frees:way.frees ?? null,silent:!!way.silent,
    own:Object.freeze({bytes:row.city*MB,workers:most})})
}
