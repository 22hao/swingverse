// Leaderboard names: what a player may type and what the board will accept.
// This file has no imports. The game uses it to tidy the name field and the
// Worker runs the same checks again on every submission.
export const shortest = 3, longest = 12

// Letters, digits, space, underscore and hyphen. Accents fold to plain
// letters and full-width forms to their ASCII ones. Anything else is dropped
// while typing and refused by the server.
const fold = raw => String(raw ?? '').normalize('NFKD').replace(/\p{M}+/gu,'').replace(/\s+/g,' ')
export const tidy = raw => fold(raw).replace(/[^A-Za-z0-9 _-]+/g,'').replace(/^ /,'').slice(0,longest)

// The lists are stored turned by thirteen letters so the source does not
// read as a wall of slurs. `anywhere` blocks a name that contains the word,
// `whole` only a name or a separate word of it that is exactly the word.
const turn = s => s.replace(/[a-z]/g,c=>String.fromCharCode((c.charCodeAt(0)-84)%26+97))
const anywhere = turn('shpx shx spx cuhpx shd fuvg ovgpu ovngpu phag avtt arteb snt qvpx chffl fyhg juber ' +
  'onfgneq ergneq jrgonpx genaal wvmm qvyqb cravf intvan obbo anmv uvgyre cbea encvfg zbyrfg vaprfg uragnv ' +
  'oybjwbo unaqwbo jnax pbpxfhpx crqbcuvy gbjryurnq enturnq xxx furznyr obyybpx nefrubyr nffubyr qhzonff ' +
  'wnpxnff zbgures ahgfnpx onyyfnpx pyvg phzfubg ohxxnxr tnatonat tbngfr ybyvgn puvyqcbea').split(' ')
const whole = turn('nff nefr phz phzf gvg gvgf frk frkl ubr encr encrq pbpx pbpxf gjng fcvp puvax puvaxf xvxr ' +
  'pbba tbbx qlxr cnxv nany nahf crqb zvys gubg xlf vfvf ornare cvff chfl nmm snc ubzb wnc jbc cevpx fug fgsh kkk').split(' ')
// A stretched letter still spells the word: every letter may repeat.
const stretch = word => word.replace(/(.)(?=(.?))/g,(m,c,next)=>c === next ? c : c+'+')
const inside = new RegExp(anywhere.map(stretch).join('|'))
const exact = new RegExp('^(?:'+whole.map(stretch).join('|')+')$')
// Not a place for adverts, links or pretending to speak for the game.
const links = /https?|^www|dotcom|dotgg|dotnet|dotorg|discord|telegram|onlyfans|whatsapp/
const linkEnd = /^www[ _-]|[ _-](?:dot[ _-]?)?(?:com|net|org|gg|io|xyz|ly|tv)$/
const reserved = /^(?:admin|administrator|mod|moderator|official|owner|staff|system|support|earthtojake)$/

// Digits and symbols that stand in for letters, two ways for the ambiguous 1.
const leet = {0:'o',1:'i',2:'z',3:'e',4:'a',5:'s',6:'g',7:'t',8:'b',9:'g'}
const letters = (s,one) => s.toLowerCase().replace(/\d/g,d=>d === '1' ? one : leet[d])
const squash = s => s.replace(/[ _-]+/g,'')

// The form a ban is stored under: lower case with the separators removed.
export const plain = name => squash(String(name).toLowerCase())

function foul(name) {
  for (const one of ['i','l']) {
    const text = letters(name,one), joined = squash(text)
    if (inside.test(joined) || exact.test(joined) || text.split(/[ _-]+/).some(word=>exact.test(word))) return true
    // CamelCase hides a word boundary as well as a space does.
    if (letters(name.replace(/([a-z])([A-Z])/g,'$1 $2'),one).split(/[ _-]+/).some(word=>exact.test(word))) return true
  }
  return false
}

// Returns the accepted name, or the reason to ask for another.
export function check(raw) {
  const name = fold(raw).trim()
  if (/[^A-Za-z0-9 _-]/.test(name)) return {error:'letters'}
  if (name.length < shortest) return {error:'short'}
  if (name.length > longest) return {error:'long'}
  if ((name.match(/[A-Za-z0-9]/g) || []).length < 2) return {error:'letters'}
  const lower = name.toLowerCase(), joined = squash(lower)
  if (links.test(joined) || linkEnd.test(lower)) return {error:'link'}
  if (reserved.test(joined) || foul(name)) return {error:'blocked'}
  return {name}
}

export const reasons = {
  short:'Use at least '+shortest+' characters.',
  long:'Use at most '+longest+' characters.',
  letters:'Use letters, digits, spaces, _ and - only.',
  link:'No links or handles. Try another name.',
  blocked:'That name is not allowed. Try another.'
}

// A name to accept as it stands, for a player who would rather not type.
const first = ['Swift','Bold','Lucky','Neon','Amber','Jade','Inky','Dusk','Brisk','Zippy','Sunny','Rapid',
  'Brave','Vivid','Witty','Nimble','Gusty','Rusty','Misty','Jolly','Keen','Lofty','Mellow','Plucky']
const second = ['Heron','Rook','Wren','Kite','Finch','Comet','Spark','Brush','Sling','Glider','Swing','Robin',
  'Otter','Fox','Lynx','Moth','Raven','Pilot','Dash','Flare','Gull','Hawk','Lark','Owl']
export function suggest(random=Math.random) {
  for (;;) {
    const name = first[Math.floor(random()*first.length)]+second[Math.floor(random()*second.length)]
    if (name.length <= longest) return name
  }
}
