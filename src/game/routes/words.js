// Words a leaderboard name may not use, read by the checks in names.js.
// The core comes from the List of Dirty, Naughty, Obscene, and Otherwise Bad
// Words (github.com/LDNOOBW, CC BY 4.0), cut to the obvious English ones,
// with a few hate terms and spellings added.
//
// The lists are stored turned by thirteen letters so the source does not
// read as a wall of slurs. Every letter of an entry may repeat in a name.
const turn = s => s.replace(/[a-z]/g,c=>String.fromCharCode((c.charCodeAt(0)-84)%26+97))
const list = s => turn(s.trim()).split(/\s+/)

// Slurs, hate terms and words no ordinary name contains: refused anywhere
// in a name, even across spaces. Keep these long enough that a real name
// never holds one by chance.
export const anywhere = list(`
shpx cuhpx avtt snttbg jrgonpx gbjryurnq enturnq wvtnobb genaal furznyr ergneq fcnfgvp fynagrlr
arbanmv uvgyre xxx fjnfgvxn juvgrcbjre fvrturvy ovgpu ovngpu juber onfgneq nffubyr nefrubyr fuvgurnq
qvpxurnq ohyyfuvg qhzonff wnpxnff jnaxre pbpxfhpx chffl phzfubg oybjwbo unaqwbo evzwbo ohxxnxr
tnatonat tbngfr qvyqb wvmm intvan crqbcuvy cnrqbcuvy zbyrfg vaprfg ahgfnpx onyyfnpx obyybpx uragnv
puvyqcbea`)

// Ordinary swear words and short slurs: refused only as a whole name or a
// word of one, so Scunthorpe, Dickens, Cassandra and Sussex stay fine.
export const whole = list(`
nff nffrf nefr nany nahf ohgg phz phzf pbpx pbpxf qvpx qvpxf phag phagf fuvg fuvgf fuvggl fug gvg
gvgf gvggl gvggvrf obbo obbof frk frkl cvff cravf gjng jnax fyhg fyhgf cbea cbeab encr encrq encvfg
pyvg ubr ubrf snt sntf ubzb qlxr fcvp puvax xvxr pbba tbbx cnxv arteb anmv anmvf wnc jbc ornare
qnexvr zvys cevpx fgsh shx spx shd gubg xlf vfvf nmm chfl snc gbffre cbbs cvxrl fzhg crqb puvaxf`)
