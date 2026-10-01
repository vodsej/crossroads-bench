// Theoretical capacity of the signal plan
const PHASES = [
  {k:'NS', d:15.0}, {k:'NSL', d:6.5}, {k:'C1', d:2.6},
  {k:'EW', d:15.0}, {k:'EWL', d:6.5}, {k:'C2', d:2.6},
];
const C = PHASES.reduce((a,p)=>a+p.d,0);
console.log('cycle', C, 's');
const satFlow = 0.5;   // cars/s per lane (1.8s headway, realistic for a 3.5m lane)
// per direction:
const gNS = 15.0, gEW = 15.0, gNSL = 6.5, gEWL = 6.5;
const capacityPerLane = f => f * gNS / C;   // same for NS and EW by symmetry
console.log('\nper approach (2 lanes):');
console.log('  base through+right capacity :', (2 * satFlow * gNS / C).toFixed(2), 'cars/s');
console.log('  left protection extra       :', (1 * satFlow * gNSL / C).toFixed(2), 'cars/s');
console.log('  TOTAL per approach          :', (2 * satFlow * gNS / C + satFlow * gNSL / C).toFixed(2), 'cars/s');
const total = 4 * (2*satFlow*gNS/C + satFlow*gNSL/C);
console.log('\nnetwork total:', total.toFixed(2), 'cars/s =', (total*60).toFixed(0), 'cars/min');
console.log('green ratio NS:', (gNS/C*100).toFixed(0)+'%');
