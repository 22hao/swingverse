// Whether Manhattan starts its workers with the page and asks them for the
// first jobs before its own stages (on), or makes them after the materials
// and asks once the landmarks are done (off). A phone or tablet: off; in the
// first counts fewer Android phones reached their first frame with it on.
// A computer: half at random each way, to be counted (drawn) and compared
// (vitals.js, worker/vitals.js). ?early=on|off asks for one, uncounted; a
// capture build takes off unless asked. To end the comparison, return the
// arm that won here and drop the tally.
export const arms = ['on','off']
export function earlyMode(asked,coarse,proof = false,chance = Math.random()) {
  if (arms.includes(asked)) return {on:asked === 'on',drawn:false}
  if (proof) return {on:false,drawn:false}
  if (coarse) return {on:false,drawn:false}
  return {on:chance < .5,drawn:true}
}
