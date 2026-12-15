// The courses the Worker keeps boards for, one for each city, by course key
// and by city name: the game's own course modules, so a new key there is a
// new key here. Each keeps its own rows under its key, in the same tables.
import * as loop from '../src/game/routes/course.js'
import * as island from '../src/game/routes/manhattan.js'

export {loop}
export const courses=new Map([[loop.version,loop],[island.version,island]])
export const cities=new Map([['sunset',loop],['manhattan',island]])
export const cityOf=course=>[...cities].find(([,c])=>c===course)?.[0]
// The key to answer a request for an unknown one with: the newer key of the
// same course when there is one (a page older than the Worker, which then
// offers a reload), else the summit loop's, as before there were two.
const family=route=>String(route).replace(/-\d.*$/,'')
export const kin=route=>[...courses.keys()].find(k=>family(k)===family(route))??loop.version
