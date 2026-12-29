// Window-light schedules (share of windows lit, by hour 0..23) per occupancy profile, and holiday dates.
// These are style choices (approximations), not measured data. The shader reads the same table.

// profile order = PROFILE in catalog.js
// hours:          0     1     2     3     4     5     6     7     8     9    10    11    12    13    14    15    16    17    18    19    20    21    22    23
export const SCHEDULES = [
  /* none        */ [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  /* residential */ [.12, .07, .05, .04, .04, .08, .25, .35, .22, .12, .1, .1, .12, .1, .1, .12, .2, .38, .52, .58, .56, .48, .34, .2],
  /* office      */ [.04, .04, .04, .04, .04, .05, .15, .45, .78, .85, .85, .84, .8, .84, .85, .84, .78, .6, .35, .2, .13, .09, .06, .05],
  /* retail      */ [.05, .05, .05, .05, .05, .05, .08, .15, .4, .85, .9, .9, .9, .9, .9, .9, .9, .9, .88, .82, .7, .4, .12, .06],
  /* industrial  */ [.12, .12, .12, .12, .12, .15, .3, .45, .5, .5, .5, .5, .5, .5, .5, .48, .4, .3, .2, .16, .14, .13, .12, .12],
  /* h24         */ [.5, .48, .46, .45, .45, .48, .55, .65, .7, .72, .72, .72, .72, .72, .72, .72, .72, .7, .68, .65, .62, .6, .56, .52],
  /* school      */ [.02, .02, .02, .02, .02, .02, .06, .4, .8, .85, .85, .85, .85, .85, .85, .6, .3, .18, .14, .12, .08, .04, .02, .02],
  /* worship     */ [.02, .02, .02, .02, .02, .02, .02, .05, .1, .3, .45, .4, .15, .08, .06, .06, .08, .12, .25, .3, .2, .08, .03, .02],
  /* hotel       */ [.25, .15, .1, .08, .08, .12, .3, .38, .3, .2, .15, .14, .15, .15, .16, .2, .3, .45, .6, .66, .66, .6, .5, .36],
  /* farm        */ [.02, .02, .02, .02, .03, .15, .2, .1, .05, .04, .04, .04, .04, .04, .04, .05, .08, .12, .15, .12, .08, .04, .02, .02],
  /* restaurant  */ [.05, .04, .03, .03, .03, .04, .15, .4, .6, .7, .75, .9, .92, .9, .8, .75, .8, .9, .92, .92, .88, .7, .35, .1],
];

/** Share of windows lit at a fractional hour for a profile (linear between hours). */
export function litShare(profile, hour) {
  const t = SCHEDULES[profile] || SCHEDULES[0];
  const h = ((hour % 24) + 24) % 24;
  const i = Math.floor(h), f = h - i;
  return t[i] * (1 - f) + t[(i + 1) % 24] * f;
}

/** Flattened for the shader (vec4 array, 6 vec4 per profile). */
export function scheduleUniform() {
  const out = [];
  for (const row of SCHEDULES) out.push(...row);
  return out;
}

/**
 * Night factor 0 (day) .. 1 (night) from the hour, with dusk/dawn ramps. Pass the sim's own sun-derived value to
 * setLighting({ night }) instead when you have one.
 */
export function nightFactor(hour, sunrise = 7, sunset = 17.5) {
  const h = ((hour % 24) + 24) % 24;
  const ramp = (x, a, b) => Math.min(1, Math.max(0, (x - a) / (b - a)));
  const dawn = 1 - ramp(h, sunrise - 0.6, sunrise + 0.6);
  const dusk = ramp(h, sunset - 0.6, sunset + 0.6);
  return Math.max(dawn, dusk);
}

/** US decorating windows: Halloween through October; Christmas from Thanksgiving week to Jan 6. */
export function holidayForDate(date) {
  const d = date instanceof Date ? date : new Date(date);
  const m = d.getMonth(), day = d.getDate();
  if (m === 9) return 'halloween';
  if (m === 11 || (m === 0 && day <= 6)) return 'christmas';
  if (m === 10) {
    // fourth Thursday of November
    const first = new Date(d.getFullYear(), 10, 1).getDay();
    const thanksgiving = 1 + ((4 - first + 7) % 7) + 21;
    if (day >= thanksgiving) return 'christmas';
  }
  return 'none';
}
