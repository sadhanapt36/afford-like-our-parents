import * as d3 from 'https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm';

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------
const C = {
  home: '#2a78d6',
  rent: '#eb6834',
  income: '#1baf7a',
  overall: '#9a9993',
  city: '#2a78d6',
  highlight: '#eb6834',
  then: '#a3a8ad',
  now: '#2a78d6',
  band: '#e6e9e2',
  ink: '#1e2732',
  ink2: '#4e5966',
  surface: '#fbfbf8',
};
const REDUCE = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const dur = (ms) => (REDUCE ? 0 : ms);

const fmtX = (v) => `${d3.format('.1f')(v)}×`;
const fmtPct = (v) => `${d3.format('.1f')(v)}%`;
const fmtChg = (v) => `${v >= 0 ? '+' : ''}${d3.format('.0f')(v)}%`;
const fmtMoney = d3.format('$,.0f');
const fmtMoneyK = (v) => (v >= 1e6 ? `$${d3.format('.2f')(v / 1e6)}M` : `$${d3.format(',.0f')(v / 1e3)}K`);
const fmtYears = (v) => `${d3.format('.1f')(v)} years`;

const state = {
  parentYear: 1995,
  city: 'San Diego, CA',
  revealed: false,
  guess: 2.0,
  guessYear: null,
  region: 'All',
  zoom: d3.zoomIdentity,
  saveRate: 0.10,
  downPct: 0.20,
};

const [national, metros] = await Promise.all([
  d3.csv('data/national.csv', d3.autoType),
  d3.csv('data/metros.csv', d3.autoType),
]);

const NAT_FIRST = d3.min(national, (d) => d.year);
const NAT_LAST = d3.max(national, (d) => d.year);
const YEAR_MAX = Math.min(2005, NAT_LAST - 5);
const natByYear = new Map(national.map((d) => [d.year, d]));

const byMetro = d3.group(metros, (d) => d.metro);
for (const rows of byMetro.values()) rows.sort((a, b) => a.year - b.year);

const METRO_FIRST = d3.min(metros, (d) => d.year);
const METRO_LAST = d3.max(metros, (d) => d.year);
const allYears = d3.range(METRO_FIRST, METRO_LAST + 1);
const yearsWithData = new Set(metros.map((d) => d.year));

const yearStats = allYears.map((year) => {
  if (!yearsWithData.has(year)) return { year, q1: null, med: null, q3: null };
  const vals = metros.filter((d) => d.year === year).map((d) => d.rent_burden).sort(d3.ascending);
  return {
    year,
    q1: d3.quantileSorted(vals, 0.25),
    med: d3.quantileSorted(vals, 0.5),
    q3: d3.quantileSorted(vals, 0.75),
  };
});

const REGIONS = {
  Northeast: 'CT ME MA NH RI VT NJ NY PA',
  Midwest: 'IL IN MI OH WI IA KS MN MO NE ND SD',
  South: 'DE DC FL GA MD NC SC VA WV AL KY MS TN AR LA OK TX',
  West: 'AZ CO ID MT NV NM UT WY AK CA HI OR WA',
};
const regionOf = new Map();
for (const [region, list] of Object.entries(REGIONS)) {
  for (const st of list.split(' ')) regionOf.set(st, region);
}
const stateOf = (metro) => metro.split(', ')[1];

const scatterData = [];
for (const [metro, rows] of byMetro) {
  const a = rows.find((d) => d.year === METRO_FIRST);
  const b = rows.find((d) => d.year === METRO_LAST);
  if (!a || !b) continue;
  scatterData.push({
    metro,
    region: regionOf.get(stateOf(metro)),
    incomeChg: (b.income / a.income - 1) * 100,
    rentChg: (b.rent / a.rent - 1) * 100,
    population: b.population,
    burden: b.rent_burden,
  });
}
scatterData.sort((a, b) => b.population - a.population); // big dots drawn first

const STATE_NAMES = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado',
  CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia',
  HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas',
  KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts',
  MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana',
  NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico',
  NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma',
  OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota',
  TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington',
  WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
};

const latestMetros = [...byMetro.keys()]
  .filter((m) => byMetro.get(m).at(-1).year === METRO_LAST)
  .sort(d3.ascending);
if (!latestMetros.includes(state.city)) state.city = latestMetros[0];

// ---------------------------------------------------------------------------
// Controls: hero sentence, follow bar, chart slider all stay in sync
// ---------------------------------------------------------------------------
const $ = (sel) => document.querySelector(sel);
const yearSelects = [$('#hero-year'), $('#bar-year')];
const citySelects = [$('#hero-city'), $('#bar-city')];

const yearOptions = d3.range(NAT_FIRST, YEAR_MAX + 1).map((y) => `<option value="${y}">${y}</option>`).join('');
yearSelects.forEach((s) => { s.innerHTML = yearOptions; });

const cityOptions = d3.groups(latestMetros, stateOf)
  .map(([abbr, list]) => [STATE_NAMES[abbr] ?? abbr, list])
  .sort((a, b) => d3.ascending(a[0], b[0]))
  .map(([name, list]) => `<optgroup label="${name}">${list.map((m) => `<option value="${m}">${m}</option>`).join('')}</optgroup>`)
  .join('');
citySelects.forEach((s) => { s.innerHTML = cityOptions; });
$('#metro-list').innerHTML = latestMetros.map((m) => `<option value="${m}"></option>`).join('');

function syncControls() {
  yearSelects.forEach((s) => { s.value = state.parentYear; });
  citySelects.forEach((s) => { s.value = state.city; });
}

function setYear(y) {
  state.parentYear = +y;
  syncControls();
  drawSkyline();
  drawNational();
  drawCalc();
  drawClosing();
}
function setCity(metro) {
  state.city = metro;
  syncControls();
  drawCity();
  drawScatter();
  drawCalc();
}

yearSelects.forEach((s) => s.addEventListener('change', () => setYear(s.value)));
citySelects.forEach((s) => s.addEventListener('change', () => setCity(s.value)));

// Follow bar appears once the hero sentence scrolls away
new IntersectionObserver(([entry]) => {
  $('#followbar').classList.toggle('visible', !entry.isIntersecting);
}, { threshold: 0 }).observe($('.madlib'));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const tooltip = $('#tooltip');
function showTip(html, event) {
  tooltip.innerHTML = html;
  tooltip.hidden = false;
  const pad = 14;
  const { width, height } = tooltip.getBoundingClientRect();
  let x = event.clientX + pad;
  let y = event.clientY + pad;
  if (x + width > window.innerWidth - 8) x = event.clientX - width - pad;
  if (y + height > window.innerHeight - 8) y = event.clientY - height - pad;
  tooltip.style.left = `${x}px`;
  tooltip.style.top = `${y}px`;
}
const hideTip = () => { tooltip.hidden = true; };
const ttRow = (label, value, color) => `
  <div class="tt-row">
    <span class="tt-key">${color ? `<span class="swatch" style="background:${color}"></span>` : ''}${label}</span>
    <span class="tt-val">${value}</span>
  </div>`;

function placeLabels(items, minGap, top, bottom) {
  items.sort((a, b) => a.y - b.y);
  for (let i = 1; i < items.length; i++) {
    if (items[i].y - items[i - 1].y < minGap) items[i].y = items[i - 1].y + minGap;
  }
  const overflow = items.at(-1).y - bottom;
  if (overflow > 0) items.forEach((d) => { d.y -= overflow; });
  if (items[0].y < top) {
    const shift = top - items[0].y;
    items.forEach((d) => { d.y += shift; });
  }
  return items;
}

function makeSvg(selector, height, margin) {
  const container = $(selector);
  container.querySelectorAll('svg, .legend').forEach((el) => el.remove());
  const width = Math.max(320, container.clientWidth - 8);
  const svg = d3.select(container).append('svg')
    .attr('viewBox', `0 0 ${width} ${height}`)
    .attr('width', width)
    .attr('height', height);
  return {
    svg,
    container,
    width,
    height,
    innerW: width - margin.left - margin.right,
    innerH: height - margin.top - margin.bottom,
    g: svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`),
  };
}

// End-of-line labels need ~178px on a laptop; on a phone, give the plot more room
const narrowRight = (sel) => ($(sel).clientWidth < 560 ? 128 : 178);

function addLegend(container, items) {
  const legend = d3.select(container).insert('div', 'svg').attr('class', 'legend');
  for (const it of items) {
    const span = legend.append('span');
    span.append('span').attr('class', `swatch ${it.style || ''}`).style('background', it.color).style('color', it.color);
    span.append('span').text(it.label);
  }
}

const entry = (label, value, sub) => `
  <div class="entry">
    <p class="entry-label">${label}</p>
    <p class="entry-value">${value}</p>
    ${sub ? `<p class="entry-sub">${sub}</p>` : ''}
  </div>`;

// A house drawn in a 100 x 100 box (roof, chimney, walls), used as a backdrop
const HOUSE_D = 'M0,50 L50,6 L100,50 L90,50 L90,100 L10,100 L10,50 Z M68,22 L68,8 L80,8 L80,32 Z';
const DOOR_D = 'M42,100 L42,72 L58,72 L58,100';

// Draw a path in from left to right
function drawIn(path, ms, delay = 0) {
  const node = path.node();
  if (!node || REDUCE) return;
  const L = node.getTotalLength();
  path.attr('stroke-dasharray', `${L} ${L}`).attr('stroke-dashoffset', L)
    .transition().delay(delay).duration(ms).ease(d3.easeCubicInOut)
    .attr('stroke-dashoffset', 0)
    .on('end', () => path.attr('stroke-dasharray', null));
}

// Scroll animations: each chart animates once, the first time it comes into view
const seen = {};
const pending = {};
const observer = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    const key = e.target.dataset.anim;
    seen[key] = true;
    pending[key]?.();
    delete pending[key];
    observer.unobserve(e.target);
  }
}, { threshold: 0.35 });
for (const [sel, key] of [['#chart-city', 'city'], ['#chart-scatter', 'scatter'], ['#chart-calc', 'calc']]) {
  $(sel).dataset.anim = key;
  observer.observe($(sel));
}
const waitingToAnimate = (key) => !REDUCE && !seen[key];

// ---------------------------------------------------------------------------
// Chart 1: national growth since the parents' year, with a guess first
// ---------------------------------------------------------------------------
const NAT_SERIES = [
  { key: 'home_price', label: 'Home prices', short: 'Homes', color: C.home },
  { key: 'cpi_rent', label: 'Rent', short: 'Rent', color: C.rent },
  { key: 'income', label: 'Household income', short: 'Income', color: C.income },
  { key: 'cpi_all', label: 'Overall prices', short: 'Prices', color: C.overall, dashed: true },
];
const guessInput = $('#guess-input');
const guessOut = $('#guess-out');

guessInput.addEventListener('input', () => {
  state.guess = +guessInput.value;
  guessOut.textContent = fmtX(state.guess);
  drawNational();
});
$('#guess-btn').addEventListener('click', () => {
  state.revealed = true;
  state.guessYear = state.parentYear;
  drawNational({ reveal: true });
});

function drawNational({ reveal = false } = {}) {
  const py = state.parentYear;
  const base = natByYear.get(py);
  const last = natByYear.get(NAT_LAST);
  const rows = national.filter((d) => d.year >= py);
  const growth = (d, key) => d[key] / base[key];
  const g = Object.fromEntries(NAT_SERIES.map((s) => [s.key, growth(last, s.key)]));
  const showGuess = !state.revealed || state.guessYear === py;
  const series = state.revealed ? NAT_SERIES : NAT_SERIES.filter((s) => s.key !== 'home_price');

  // ---- words ----
  $('#guess').hidden = state.revealed;
  $('#but-block').hidden = !state.revealed;
  $('#national-stats').hidden = !state.revealed;

  $('#national-title').textContent = `Since ${py}, household income has grown ${fmtX(g.income)}`;
  $('#national-readout').innerHTML =
    `That's a little ${g.income >= g.cpi_all ? 'faster' : 'slower'} than prices overall, which grew ${fmtX(g.cpi_all)}. `
    + 'So what happened to the price of a home?';
  $('#guess-q').innerHTML = `Since <strong>${py}</strong>, how many times more expensive has the typical home become?`;

  if (state.revealed) {
    const faster = [
      g.home_price > g.income ? 'home prices' : null,
      g.cpi_rent > g.income ? 'rent' : null,
    ].filter(Boolean);
    $('#but-title').textContent = faster.length
      ? `${faster.join(' and ').replace(/^./, (c) => c.toUpperCase())} ${faster.length > 1 ? 'have' : 'has'} grown faster than income`
      : 'Housing costs have kept pace with income';
    $('#but-readout').innerHTML =
      `Home prices grew <strong>${fmtX(g.home_price)}</strong> and rent <strong>${fmtX(g.cpi_rent)}</strong>, `
      + `while household income grew <strong>${fmtX(g.income)}</strong>.`;

    if (state.guessYear === py) {
      const actual = g.home_price;
      const diff = actual - state.guess;
      const verdict = Math.abs(diff) < 0.25
        ? 'Pretty close.'
        : diff > 0
          ? 'Homes got even pricier than you thought.'
          : `Less than you guessed, but still more than income, which grew ${fmtX(g.income)}.`;
      $('#guess-result').innerHTML =
        `You guessed <strong>${fmtX(state.guess)}</strong>. The typical home actually got <strong>${fmtX(actual)}</strong> `
        + `more expensive since ${py}. ${verdict}<button type="button" class="text-btn again" id="guess-again">Guess again</button>`;
    } else {
      $('#guess-result').innerHTML =
        `Your guess was for ${state.guessYear}. <button type="button" class="text-btn again" id="guess-again">Guess for ${py}</button>`;
    }
    $('#guess-again').addEventListener('click', () => {
      state.revealed = false;
      drawNational();
      $('#guess').scrollIntoView({ block: 'center', behavior: REDUCE ? 'auto' : 'smooth' });
    });

    const ratio0 = base.home_price / base.income;
    const ratio1 = last.home_price / last.income;
    const toToday = (d, key) => d[key] * (last.cpi_all / d.cpi_all);
    $('#national-stats').innerHTML =
      entry('Years of income to buy the median home',
        `${ratio0.toFixed(1)}<span class="arrow">→</span>${ratio1.toFixed(1)}`, `${py} → ${NAT_LAST}`)
      + entry(`Median home sale price, in ${NAT_LAST} dollars`,
        `${fmtMoneyK(toToday(base, 'home_price'))}<span class="arrow">→</span>${fmtMoneyK(last.home_price)}`,
        `${fmtChg((last.home_price / toToday(base, 'home_price') - 1) * 100)} after inflation`)
      + entry(`Median household income, in ${NAT_LAST} dollars`,
        `${fmtMoneyK(toToday(base, 'income'))}<span class="arrow">→</span>${fmtMoneyK(last.income)}`,
        `${fmtChg((last.income / toToday(base, 'income') - 1) * 100)} after inflation`);
  }

  // ---- chart ----
  const margin = { top: 24, right: narrowRight('#chart-national'), bottom: 36, left: 44 };
  const { container, innerW, innerH, g: plot } = makeSvg('#chart-national', 400, margin);
  addLegend(container, series.map((s) => ({ label: s.label, color: s.color, style: s.dashed ? 'dashed' : '' })));

  const x = d3.scaleLinear().domain([py, NAT_LAST]).range([0, innerW]);
  const visibleMax = d3.max(series, (s) => d3.max(rows, (d) => growth(d, s.key)));
  const yMax = Math.max(visibleMax, showGuess ? state.guess : 0) * 1.06;
  const yMin = Math.min(0.9, d3.min(series, (s) => d3.min(rows, (d) => growth(d, s.key))));
  const y = d3.scaleLinear().domain([yMin, yMax]).nice().range([innerH, 0]);

  plot.append('g').attr('class', 'gridline').call(d3.axisLeft(y).ticks(6).tickSize(-innerW).tickFormat(''));
  plot.append('g').attr('class', 'axis').call(d3.axisLeft(y).ticks(6).tickFormat((v) => `${d3.format('.1~f')(v)}×`));
  plot.append('g').attr('class', 'axis').attr('transform', `translate(0,${innerH})`)
    .call(d3.axisBottom(x).ticks(Math.max(2, Math.min(Math.floor(innerW / 70), NAT_LAST - py))).tickFormat(d3.format('d')));

  plot.append('line').attr('class', 'ref-line').attr('x1', 0).attr('x2', innerW).attr('y1', y(1)).attr('y2', y(1));
  plot.append('text').attr('class', 'annotation')
    .attr('x', innerW - 4).attr('y', y(1) - 6).attr('text-anchor', 'end')
    .text(`1× = ${py} level`);

  // Backdrop: a house whose AREA is proportional to home-price growth.
  // Dashed outline = the reader's guess; filled = the real number (after the reveal).
  const maxG = y.domain()[1];
  const maxH = innerH * 0.9;
  const houseH = (gv) => maxH * Math.sqrt(Math.max(gv, 0.05) / maxG);
  const houseX = innerW * 0.3;
  const placeHouse = (sel, gv) => {
    const h = houseH(gv);
    return sel.attr('transform', `translate(${houseX - h / 2},${innerH - h}) scale(${h / 100})`);
  };
  const houses = plot.append('g').attr('class', 'houses').attr('aria-hidden', 'true');
  let realHouse = null;
  if (state.revealed) {
    realHouse = houses.append('g');
    realHouse.append('path').attr('d', HOUSE_D).attr('fill', C.home).attr('fill-opacity', 0.08);
    realHouse.append('path').attr('d', DOOR_D).attr('fill', 'none').attr('stroke', C.home)
      .attr('stroke-opacity', 0.25).attr('vector-effect', 'non-scaling-stroke');
    placeHouse(realHouse, reveal && !REDUCE ? 1 : g.home_price);
    if (reveal && !REDUCE) {
      realHouse.transition().delay(150).duration(1600).ease(d3.easeCubicInOut)
        .attrTween('transform', () => {
          const interp = d3.interpolateNumber(1, g.home_price);
          return (t) => { const h = houseH(interp(t)); return `translate(${houseX - h / 2},${innerH - h}) scale(${h / 100})`; };
        });
    }
  }
  if (showGuess) {
    const guessHouse = houses.append('g');
    guessHouse.append('path').attr('d', HOUSE_D).attr('fill', 'none').attr('stroke', C.home)
      .attr('stroke-width', 1.5).attr('stroke-dasharray', '6 5').attr('stroke-opacity', 0.55)
      .attr('vector-effect', 'non-scaling-stroke');
    placeHouse(guessHouse, state.guess);
  }

  // the reader's guess
  if (showGuess) {
    plot.append('line').attr('class', 'guess-line').attr('x1', 0).attr('x2', innerW)
      .attr('y1', y(state.guess)).attr('y2', y(state.guess));
    plot.append('text').attr('class', 'guess-label').attr('x', 6).attr('y', y(state.guess) - 7)
      .text(`Your guess: ${fmtX(state.guess)}`);
  }

  const line = (key) => d3.line().x((d) => x(d.year)).y((d) => y(growth(d, key))).curve(d3.curveMonotoneX)(rows);
  for (const s of series) {
    const p = plot.append('path')
      .attr('d', line(s.key))
      .attr('fill', 'none')
      .attr('stroke', s.color)
      .attr('stroke-width', s.dashed ? 1.5 : s.key === 'home_price' ? 3 : 2.25)
      .attr('stroke-dasharray', s.dashed ? '5 4' : null)
      .attr('stroke-linecap', 'round');
    if (reveal && s.key === 'home_price') drawIn(p, 1600, 150);
  }

  if (state.revealed) {
    const inRange = (yr) => yr > py + 1 && yr <= NAT_LAST;
    const peakOf = (lo, hi) => d3.greatest(national.filter((d) => d.year >= lo && d.year <= hi), (d) => d.home_price)?.year;
    const events = [
      { year: peakOf(2004, 2009), text: (yr) => `${yr}: prices peak, then the housing crash`, anchor: 'middle' },
      { year: peakOf(2020, NAT_LAST), text: (yr) => `${yr}: pandemic-era spike`, anchor: 'end' },
    ].filter((e) => e.year && inRange(e.year));
    const notes = plot.append('g').attr('class', 'event-notes');
    for (const e of events) {
      const d = natByYear.get(e.year);
      const ex = x(e.year);
      const ey = y(growth(d, 'home_price'));
      notes.append('line').attr('x1', ex).attr('x2', ex).attr('y1', ey - 5).attr('y2', ey - 18)
        .attr('stroke', C.ink2).attr('stroke-width', 1);
      notes.append('circle').attr('cx', ex).attr('cy', ey).attr('r', 3.5)
        .attr('fill', C.surface).attr('stroke', C.home).attr('stroke-width', 2);
      notes.append('text').attr('class', 'annotation')
        .attr('x', e.anchor === 'end' ? ex + 4 : ex).attr('y', ey - 23)
        .attr('text-anchor', e.anchor).text(e.text(e.year));
    }
    if (reveal && !REDUCE) notes.attr('opacity', 0).transition().delay(1700).duration(400).attr('opacity', 1);
  }

  const labels = placeLabels(
    series.map((s) => ({ ...s, v: growth(last, s.key), y: y(growth(last, s.key)) })),
    17, 0, innerH,
  );
  const lab = plot.append('g').attr('transform', `translate(${innerW + 10},0)`);
  for (const l of labels) {
    const t = lab.append('text').attr('y', l.y).attr('dy', '0.35em');
    t.append('tspan').attr('class', 'series-label').text(`${margin.right < 178 ? l.short : l.label} `);
    t.append('tspan').attr('class', 'series-value').text(fmtX(l.v));
    if (reveal && l.key === 'home_price' && !REDUCE) {
      t.attr('opacity', 0).transition().delay(1650).duration(300).attr('opacity', 1);
    }
  }

  // hover
  const hover = plot.append('g').style('display', 'none');
  hover.append('line').attr('class', 'crosshair').attr('y1', 0).attr('y2', innerH);
  const hoverDots = series.map((s) => hover.append('circle')
    .attr('r', 4.5).attr('fill', s.color).attr('stroke', C.surface).attr('stroke-width', 2));
  plot.append('rect')
    .attr('width', innerW).attr('height', innerH).attr('fill', 'transparent')
    .on('pointermove', (event) => {
      const [mx] = d3.pointer(event);
      const d = natByYear.get(Math.max(py, Math.min(NAT_LAST, Math.round(x.invert(mx)))));
      hover.style('display', null);
      hover.select('line').attr('x1', x(d.year)).attr('x2', x(d.year));
      series.forEach((s, i) => hoverDots[i].attr('cx', x(d.year)).attr('cy', y(growth(d, s.key))));
      if (realHouse) placeHouse(realHouse.interrupt(), growth(d, 'home_price'));
      showTip(
        `<div class="tt-title">${d.year}</div>`
        + series.map((s) => ttRow(s.label, fmtX(growth(d, s.key)), s.color)).join('')
        + (state.revealed ? ttRow('Years of income for a home', (d.home_price / d.income).toFixed(1)) : ''),
        event,
      );
    })
    .on('pointerleave', () => {
      hover.style('display', 'none');
      hideTip();
      if (realHouse) placeHouse(realHouse, g.home_price);
    });
}

// ---------------------------------------------------------------------------
// Chart 2: rent burden in the chosen city vs all metros
// ---------------------------------------------------------------------------
function drawCity() {
  const rows = byMetro.get(state.city);
  const cityByYear = new Map(rows.map((d) => [d.year, d]));
  const first = rows[0];
  const last = rows.at(-1);
  const shortName = state.city.split(',')[0];
  const series = allYears.map((year) => ({ year, v: cityByYear.get(year)?.rent_burden ?? null }));
  const statLast = yearStats.find((d) => d.year === last.year);

  const delta = last.rent_burden - first.rent_burden;
  const rentChg = (last.rent / first.rent - 1) * 100;
  const incChg = (last.income / first.income - 1) * 100;
  const pct0 = Math.round(first.rent_burden);
  const pct1 = Math.round(last.rent_burden);
  $('#city-title').textContent = delta > 0.5
    ? `${shortName} renters now spend ${pct1}% of their income on rent, up from ${pct0}% in ${first.year}`
    : delta < -0.5
      ? `${shortName} renters spend less of their income on rent than in ${first.year}, even though rent rose ${fmtChg(rentChg)}`
      : `${shortName} renters spend about the same share of income on rent as in ${first.year} (${pct1}%)`;
  $('#city-readout').innerHTML =
    `Median rent rose <strong>${fmtChg(rentChg)}</strong> (${fmtMoney(first.rent)} → ${fmtMoney(last.rent)} a month), `
    + `while median household income rose <strong>${fmtChg(incChg)}</strong>.`;

  const allLatest = metros.filter((d) => d.year === last.year);
  const medRatio = d3.median(allLatest, (d) => d.home_value / d.income);
  const rank = allLatest.filter((d) => d.rent_burden > last.rent_burden).length + 1;
  $('#city-stats').innerHTML =
    entry(`Median rent, ${first.year} → ${last.year}`, fmtChg(rentChg), `vs. ${fmtChg(incChg)} for household income`)
    + entry(`Share of renters' income spent on rent, ${last.year}`, fmtPct(last.rent_burden), `#${rank} highest of ${allLatest.length} metros`)
    + entry(`Years of income to buy the median home, ${last.year}`, (last.home_value / last.income).toFixed(1), `Median metro: ${medRatio.toFixed(1)}`);

  const margin = { top: 24, right: narrowRight('#chart-city'), bottom: 36, left: 44 };
  const { container, innerW, innerH, g: plot } = makeSvg('#chart-city', 360, margin);
  addLegend(container, [
    { label: state.city, color: C.city },
    { label: 'Median metro', color: C.ink2, style: 'dashed' },
    { label: 'Middle half of metros', color: C.band, style: 'band' },
  ]);

  const x = d3.scaleLinear().domain([METRO_FIRST, METRO_LAST]).range([0, innerW]);
  const lo = d3.min([...yearStats.map((d) => d.q1), ...series.map((d) => d.v)].filter((v) => v != null));
  const hi = d3.max([...yearStats.map((d) => d.q3), ...series.map((d) => d.v), 30].filter((v) => v != null));
  const y = d3.scaleLinear().domain([Math.min(lo, 30) - 1.5, hi + 1.5]).nice().range([innerH, 0]);

  plot.append('g').attr('class', 'gridline').call(d3.axisLeft(y).ticks(6).tickSize(-innerW).tickFormat(''));
  plot.append('g').attr('class', 'axis').call(d3.axisLeft(y).ticks(6).tickFormat((v) => `${v}%`));
  plot.append('g').attr('class', 'axis').attr('transform', `translate(0,${innerH})`)
    .call(d3.axisBottom(x).ticks(Math.max(2, Math.floor(innerW / 70))).tickFormat(d3.format('d')));

  plot.append('path').datum(yearStats).attr('fill', C.band)
    .attr('d', d3.area().defined((d) => d.q1 != null).x((d) => x(d.year)).y0((d) => y(d.q1)).y1((d) => y(d.q3)));
  plot.append('line').attr('class', 'ref-line').attr('x1', 0).attr('x2', innerW).attr('y1', y(30)).attr('y2', y(30));
  plot.append('path').datum(yearStats)
    .attr('fill', 'none').attr('stroke', C.ink2).attr('stroke-width', 1.5).attr('stroke-dasharray', '5 4')
    .attr('d', d3.line().defined((d) => d.med != null).x((d) => x(d.year)).y((d) => y(d.med)));

  const cityLine = plot.append('path').datum(series).attr('class', 'city-line')
    .attr('fill', 'none').attr('stroke', C.city).attr('stroke-width', 2.75).attr('stroke-linecap', 'round')
    .attr('d', d3.line().defined((d) => d.v != null).x((d) => x(d.year)).y((d) => y(d.v)));
  const endDot = plot.append('circle').attr('class', 'city-end')
    .attr('cx', x(last.year)).attr('cy', y(last.rent_burden)).attr('r', 4.5)
    .attr('fill', C.city).attr('stroke', C.surface).attr('stroke-width', 2);

  const labels = placeLabels([
    { label: shortName, v: last.rent_burden, y: y(last.rent_burden) },
    { label: 'Median metro', v: statLast.med, y: y(statLast.med) },
    { label: 'Rent-burdened', v: 30, y: y(30), muted: true },
  ], 18, 0, innerH);
  const lab = plot.append('g').attr('class', 'city-labels').attr('transform', `translate(${innerW + 10},0)`);
  for (const l of labels) {
    const t = lab.append('text').attr('y', l.y).attr('dy', '0.35em');
    t.append('tspan').attr('class', l.muted ? 'series-value' : 'series-label').text(`${l.label} `);
    t.append('tspan').attr('class', 'series-value').text(l.muted ? 'line, 30%' : fmtPct(l.v));
  }

  if (!yearsWithData.has(2020) && 2020 > METRO_FIRST && 2020 < METRO_LAST) {
    plot.append('text').attr('class', 'annotation')
      .attr('x', x(2020)).attr('y', innerH - 8).attr('text-anchor', 'middle').text('no 2020 data');
  }

  // first time in view: draw the city line in
  if (waitingToAnimate('city')) {
    const L = cityLine.node().getTotalLength();
    cityLine.attr('stroke-dasharray', `${L} ${L}`).attr('stroke-dashoffset', L);
    endDot.attr('opacity', 0);
    lab.attr('opacity', 0);
    pending.city = () => {
      d3.select('#chart-city .city-line').transition().duration(1400).ease(d3.easeCubicInOut)
        .attr('stroke-dashoffset', 0)
        .on('end', function () { d3.select(this).attr('stroke-dasharray', null); });
      d3.select('#chart-city .city-end').transition().delay(1350).duration(250).attr('opacity', 1);
      d3.select('#chart-city .city-labels').transition().delay(1350).duration(300).attr('opacity', 1);
    };
  }

  const hover = plot.append('g').style('display', 'none');
  hover.append('line').attr('class', 'crosshair').attr('y1', 0).attr('y2', innerH);
  const dotCity = hover.append('circle').attr('r', 4.5).attr('fill', C.city).attr('stroke', C.surface).attr('stroke-width', 2);
  const dotMed = hover.append('circle').attr('r', 4).attr('fill', C.ink2).attr('stroke', C.surface).attr('stroke-width', 2);
  plot.append('rect')
    .attr('width', innerW).attr('height', innerH).attr('fill', 'transparent')
    .on('pointermove', (event) => {
      const [mx] = d3.pointer(event);
      const year = Math.max(METRO_FIRST, Math.min(METRO_LAST, Math.round(x.invert(mx))));
      const d = cityByYear.get(year);
      const s = yearStats.find((r) => r.year === year);
      hover.style('display', null);
      hover.select('line').attr('x1', x(year)).attr('x2', x(year));
      dotCity.style('display', d ? null : 'none').attr('cx', x(year)).attr('cy', d ? y(d.rent_burden) : 0);
      dotMed.style('display', s.med != null ? null : 'none').attr('cx', x(year)).attr('cy', s.med != null ? y(s.med) : 0);
      showTip(
        `<div class="tt-title">${year}</div>`
        + (d
          ? ttRow(`${shortName} rent burden`, fmtPct(d.rent_burden), C.city)
            + ttRow('Median rent', fmtMoney(d.rent))
            + ttRow('Median income', fmtMoney(d.income))
          : ttRow(shortName, 'no estimate'))
        + (s.med != null ? ttRow('Median metro', fmtPct(s.med), C.ink2) : ''),
        event,
      );
    })
    .on('pointerleave', () => { hover.style('display', 'none'); hideTip(); });
}

// ---------------------------------------------------------------------------
// Chart 3: every metro, with search, region filter and zoom
// ---------------------------------------------------------------------------
let scatterZoom = null;
let scatterSvg = null;
let scatterScales = null;

function drawScatter() {
  const inRegion = (d) => state.region === 'All' || d.region === state.region;
  const pool = scatterData.filter(inRegion);
  const n = pool.length;
  const above = pool.filter((d) => d.rentChg > d.incomeChg).length;
  const sel = scatterData.find((d) => d.metro === state.city);
  const shortName = state.city.split(',')[0];
  const where = state.region === 'All' ? 'metro areas' : `${state.region} metro areas`;

  $('#scatter-title').textContent =
    `From ${METRO_FIRST} to ${METRO_LAST}, rent grew faster than income in ${d3.format('.0%')(above / n)} of ${where}`;
  let cityLine;
  if (!sel) {
    cityLine = `${state.city} isn't shown because it doesn't have estimates for both ${METRO_FIRST} and ${METRO_LAST}.`;
  } else if (sel.rentChg > sel.incomeChg) {
    cityLine = `${shortName} is one of them: rent ${fmtChg(sel.rentChg)}, income ${fmtChg(sel.incomeChg)}.`;
  } else {
    cityLine = `${shortName} is an exception: income ${fmtChg(sel.incomeChg)}, rent ${fmtChg(sel.rentChg)}.`;
  }
  $('#scatter-readout').innerHTML = `That's <strong>${above} of ${n}</strong>. ${cityLine}`;

  const container = $('#chart-scatter');
  const w = Math.max(320, container.clientWidth - 8);
  const height = Math.min(580, Math.max(400, w * 0.6));
  const margin = { top: 20, right: 24, bottom: 48, left: 76 };
  const { svg, innerW, innerH, g: plot } = makeSvg('#chart-scatter', height, margin);
  scatterSvg = svg;

  const ext = d3.extent([...scatterData.map((d) => d.incomeChg), ...scatterData.map((d) => d.rentChg)]);
  const domain = [Math.floor((ext[0] - 5) / 10) * 10, Math.ceil((ext[1] + 5) / 10) * 10];
  const x = d3.scaleLinear().domain(domain).range([0, innerW]);
  const y = d3.scaleLinear().domain(domain).range([innerH, 0]);
  const r = d3.scaleSqrt().domain([0, d3.max(scatterData, (d) => d.population)]).range([2.5, 24]);
  scatterScales = { x, y, innerW, innerH };

  const fmtAxis = (v) => `${v >= 0 ? '+' : ''}${v}%`;
  const gridY = plot.append('g').attr('class', 'gridline');
  const gridX = plot.append('g').attr('class', 'gridline').attr('transform', `translate(0,${innerH})`);
  const axisY = plot.append('g').attr('class', 'axis');
  const axisX = plot.append('g').attr('class', 'axis').attr('transform', `translate(0,${innerH})`);
  plot.append('text').attr('class', 'axis-title')
    .attr('x', innerW / 2).attr('y', innerH + 40).attr('text-anchor', 'middle')
    .text(`Change in median household income, ${METRO_FIRST}–${METRO_LAST}`);
  plot.append('text').attr('class', 'axis-title')
    .attr('transform', 'rotate(-90)').attr('x', -innerH / 2).attr('y', -60).attr('text-anchor', 'middle')
    .text(`Change in median rent, ${METRO_FIRST}–${METRO_LAST}`);

  const clipId = 'scatter-clip';
  plot.append('clipPath').attr('id', clipId).append('rect').attr('width', innerW).attr('height', innerH);
  const inner = plot.append('g').attr('clip-path', `url(#${clipId})`);
  const refLine = inner.append('line').attr('class', 'ref-line');
  plot.append('text').attr('class', 'annotation-strong').attr('x', 10).attr('y', 16).text('↑ Rent grew faster than income');
  plot.append('text').attr('class', 'annotation')
    .attr('x', innerW - 10).attr('y', innerH - 12).attr('text-anchor', 'end').text('Income grew faster than rent ↓');

  const isSel = (d) => d.metro === state.city;
  const dots = inner.append('g').selectAll('circle')
    .data(scatterData, (d) => d.metro)
    .join('circle')
    .attr('class', 'dot')
    .attr('r', (d) => r(d.population))
    .attr('fill', (d) => (isSel(d) ? C.highlight : C.home))
    .attr('fill-opacity', (d) => (isSel(d) ? 1 : inRegion(d) ? 0.45 : 0.06))
    .attr('stroke', (d) => (isSel(d) ? C.ink : C.surface))
    .attr('stroke-width', (d) => (isSel(d) ? 2 : 1))
    .style('pointer-events', (d) => (inRegion(d) || isSel(d) ? null : 'none'))
    .on('pointerenter pointermove', (event, d) => {
      d3.select(event.currentTarget).attr('fill-opacity', 1);
      showTip(
        `<div class="tt-title">${d.metro}</div>`
        + ttRow('Rent change', fmtChg(d.rentChg))
        + ttRow('Income change', fmtChg(d.incomeChg))
        + ttRow(`Rent burden, ${METRO_LAST}`, fmtPct(d.burden))
        + ttRow('Population', d3.format('.3~s')(d.population)),
        event,
      );
    })
    .on('pointerleave', (event, d) => {
      d3.select(event.currentTarget).attr('fill-opacity', isSel(d) ? 1 : 0.45);
      hideTip();
    })
    .on('click', (event, d) => setCity(d.metro));
  dots.filter(isSel).raise();

  const selLabel = inner.append('text').attr('class', 'annotation-strong')
    .attr('paint-order', 'stroke').attr('stroke', C.surface).attr('stroke-width', 4)
    .text(sel ? shortName : '');

  // position everything for a given zoom transform
  function render(t) {
    const zx = t.rescaleX(x);
    const zy = t.rescaleY(y);
    const xt = Math.max(3, Math.min(6, Math.floor(innerW / 80)));
    gridY.call(d3.axisLeft(zy).ticks(6).tickSize(-innerW).tickFormat(''));
    gridX.call(d3.axisBottom(zx).ticks(xt).tickSize(-innerH).tickFormat(''));
    axisY.call(d3.axisLeft(zy).ticks(6).tickFormat(fmtAxis));
    axisX.call(d3.axisBottom(zx).ticks(xt).tickFormat(fmtAxis));
    const lo = Math.min(zx.domain()[0], zy.domain()[0]);
    const hi = Math.max(zx.domain()[1], zy.domain()[1]);
    refLine.attr('x1', zx(lo)).attr('y1', zy(lo)).attr('x2', zx(hi)).attr('y2', zy(hi));
    dots.attr('cx', (d) => zx(d.incomeChg)).attr('cy', (d) => zy(d.rentChg));
    if (sel) {
      const sx = zx(sel.incomeChg);
      const sy = zy(sel.rentChg);
      const right = sx < innerW - 140;
      selLabel.attr('x', sx + (right ? 1 : -1) * (r(sel.population) + 6)).attr('y', sy + 4)
        .attr('text-anchor', right ? 'start' : 'end');
    }
  }

  scatterZoom = d3.zoom()
    .scaleExtent([1, 8])
    .extent([[0, 0], [innerW, innerH]])
    .translateExtent([[0, 0], [innerW, innerH]])
    // trackpad pinch (ctrl+wheel) zooms; plain scrolling keeps scrolling the page
    .filter((event) => (event.type === 'wheel' ? event.ctrlKey : !event.button))
    .on('zoom', (event) => {
      state.zoom = event.transform;
      hideTip();
      render(event.transform);
    });
  // zoom acts on the plot area only
  plot.insert('rect', ':first-child').attr('width', innerW).attr('height', innerH).attr('fill', 'transparent');
  plot.call(scatterZoom).call(scatterZoom.transform, state.zoom);
  render(state.zoom);

  // first time in view: dots grow in
  if (waitingToAnimate('scatter')) {
    dots.attr('r', 0);
    pending.scatter = () => {
      d3.selectAll('#chart-scatter circle.dot')
        .transition().delay((d, i) => 200 + i * 2.5).duration(450).ease(d3.easeBackOut)
        .attr('r', (d) => r(d.population));
    };
  }
}

function zoomTo(metro, scale = 3) {
  const d = scatterData.find((m) => m.metro === metro);
  if (!d || !scatterScales) return;
  const { x, y, innerW, innerH } = scatterScales;
  const t = d3.zoomIdentity
    .translate(innerW / 2, innerH / 2)
    .scale(scale)
    .translate(-x(d.incomeChg), -y(d.rentChg));
  d3.select('#chart-scatter svg > g').transition().duration(dur(700)).call(scatterZoom.transform, t);
}

$('#zoom-in').addEventListener('click', () => d3.select('#chart-scatter svg > g').transition().duration(dur(300)).call(scatterZoom.scaleBy, 1.6));
$('#zoom-out').addEventListener('click', () => d3.select('#chart-scatter svg > g').transition().duration(dur(300)).call(scatterZoom.scaleBy, 1 / 1.6));
$('#zoom-reset').addEventListener('click', () => d3.select('#chart-scatter svg > g').transition().duration(dur(500)).call(scatterZoom.transform, d3.zoomIdentity));

const search = $('#scatter-search');
function runSearch() {
  const q = search.value.trim().toLowerCase();
  if (!q) return;
  const match = latestMetros.find((m) => m.toLowerCase() === q)
    ?? latestMetros.find((m) => m.toLowerCase().startsWith(q));
  if (!match) return;
  search.value = match;
  if (state.region !== 'All' && regionOf.get(stateOf(match)) !== state.region) setRegion('All');
  setCity(match);
  zoomTo(match);
}
search.addEventListener('change', runSearch);
search.addEventListener('keydown', (e) => { if (e.key === 'Enter') runSearch(); });

function setRegion(region) {
  state.region = region;
  document.querySelectorAll('#region-chips .chip').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.region === region));
  });
  drawScatter();
}
document.querySelectorAll('#region-chips .chip').forEach((b) => {
  b.addEventListener('click', () => setRegion(b.dataset.region));
});

// ---------------------------------------------------------------------------
// Chart 4: down-payment calculator
// ---------------------------------------------------------------------------
const saveInput = $('#save-rate');
saveInput.addEventListener('input', () => {
  state.saveRate = +saveInput.value / 100;
  $('#save-out').textContent = `${saveInput.value}%`;
  drawCalc({ animate: true });
});
document.querySelectorAll('#dp-group button').forEach((b) => {
  b.addEventListener('click', () => {
    state.downPct = +b.dataset.dp;
    document.querySelectorAll('#dp-group button').forEach((o) => o.setAttribute('aria-checked', String(o === b)));
    drawCalc({ animate: true });
  });
});

function drawCalc({ animate = false } = {}) {
  const py = state.parentYear;
  const s = state.saveRate;
  const dp = state.downPct;
  const years = (price, income) => (dp * price) / (s * income);
  const nThen = natByYear.get(py);
  const nNow = natByYear.get(NAT_LAST);
  const rows = byMetro.get(state.city);
  const cFirst = rows[0];
  const cLast = rows.at(-1);
  const shortName = state.city.split(',')[0];

  const bars = [
    { id: 'us-then', label: `United States, ${py}`, sub: 'when your parents were 22', v: years(nThen.home_price, nThen.income), era: 'then' },
    { id: 'us-now', label: `United States, ${NAT_LAST}`, sub: 'today', v: years(nNow.home_price, nNow.income), era: 'now' },
    { id: 'city-then', label: `${shortName}, ${cFirst.year}`, sub: 'earliest city data', v: years(cFirst.home_value, cFirst.income), era: 'then' },
    { id: 'city-now', label: `${shortName}, ${cLast.year}`, sub: 'today', v: years(cLast.home_value, cLast.income), era: 'now' },
  ];
  const [usThen, usNow, cityThen, cityNow] = bars;
  const pctS = d3.format('.0%')(s);
  const pctDp = dp === 0.035 ? '3.5%' : d3.format('.0%')(dp);

  const harder = usNow.v > usThen.v;
  $('#calc-title').textContent = harder
    ? '"Just save more" doesn\'t work the way it used to'
    : `Compared with ${py}, saving up is a little easier today`;
  $('#calc-answer').innerHTML =
    `Saving <strong>${pctS}</strong> of income, a <strong>${pctDp}</strong> down payment on the typical U.S. home takes `
    + `<strong>${fmtYears(usNow.v)}</strong> today. In ${py}, when your parents were 22, it took <strong>${fmtYears(usThen.v)}</strong>. `
    + `In ${shortName}, it takes <strong>${fmtYears(cityNow.v)}</strong>.`;

  const needNat = s * (usNow.v / usThen.v) * 100;
  const needCity = s * (cityNow.v / cityThen.v) * 100;
  const citySentence = cityNow.v > cityThen.v
    ? `In ${shortName}, keeping pace with ${cFirst.year} would take <strong>${d3.format('.0f')(needCity)}%</strong>. `
    : `In ${shortName}, homes cost a little less relative to income than at the ${cFirst.year} housing peak, but saving up still takes ${fmtYears(cityNow.v)}. `;
  $('#takeaway').innerHTML = harder
    ? `To save up as fast as your parents could in ${py}, you'd have to set aside <strong>${d3.format('.0f')(needNat)}%</strong> of your income instead of ${pctS}. `
      + citySentence
      + 'The gap comes from what homes cost compared with what people earn, not from how much anyone saves.'
    : `${py} was near the peak of the housing bubble, when homes cost an unusually large share of income, so saving up is a bit faster today. `
      + 'Try an earlier year to see how much the math has changed since then.';

  // ---- chart ----
  const container = $('#chart-calc');
  const narrow = container.clientWidth < 560;
  const margin = { top: 16, right: 84, bottom: 16, left: narrow ? 172 : 210 };
  const rowH = 46;
  const gapH = 22;
  const height = margin.top + margin.bottom + rowH * 4 + gapH;
  const { innerW, g: plot } = makeSvg('#chart-calc', height, margin);

  const yPos = (i) => i * rowH + (i >= 2 ? gapH : 0);


  const row = plot.selectAll('g.bar-row').data(bars).join('g')
    .attr('class', 'bar-row').attr('transform', (d, i) => `translate(0,${yPos(i)})`);
  row.append('text').attr('class', 'bar-label').attr('x', -12).attr('y', rowH / 2 - 4).attr('text-anchor', 'end').text((d) => d.label);
  row.append('text').attr('class', 'bar-sub').attr('x', -12).attr('y', rowH / 2 + 12).attr('text-anchor', 'end').text((d) => d.sub);

  // One house per year of saving; the last house is cut off for the fraction
  const maxV = d3.max(bars, (d) => d.v);
  const unit = Math.min(28, innerW / Math.ceil(maxV + 1));
  const iconW = unit * 0.82;
  const iconH = Math.min(26, iconW * 1.05);
  const icon = `M0,${iconH} L0,${iconH * 0.45} L${iconW / 2},0 L${iconW},${iconH * 0.45} L${iconW},${iconH} Z`;
  const defs = plot.append('defs');
  row.each(function (d, i) {
    const r = d3.select(this);
    const full = Math.floor(d.v);
    const frac = d.v - full;
    const count = Math.ceil(d.v);
    const color = d.era === 'now' ? C.now : C.then;
    for (let k = 0; k < count; k++) {
      const isPart = k === full && frac > 0;
      const gx = r.append('g').attr('class', 'house').attr('transform', `translate(${k * unit},${(rowH - iconH) / 2})`);
      if (isPart) {
        const id = `clip-${d.id}`;
        defs.append('clipPath').attr('id', id).append('rect').attr('width', iconW * frac).attr('height', iconH);
        gx.append('path').attr('d', icon).attr('fill', color).attr('fill-opacity', 0.18);
        gx.append('path').attr('d', icon).attr('fill', color).attr('clip-path', `url(#${id})`);
      } else {
        gx.append('path').attr('d', icon).attr('fill', color);
      }
      gx.append('rect').attr('x', iconW * 0.4).attr('width', iconW * 0.2)
        .attr('y', iconH * 0.62).attr('height', iconH * 0.38).attr('fill', C.surface).attr('opacity', 0.85);
    }
    r.append('text').attr('class', 'bar-value')
      .attr('x', count * unit + 6).attr('y', rowH / 2).attr('dy', '0.35em')
      .text(fmtYears(d.v));
  });

  // first time in view: houses appear one by one along each row
  if (waitingToAnimate('calc')) {
    plot.selectAll('.house, .bar-value').attr('opacity', 0);
    pending.calc = () => {
      d3.selectAll('#chart-calc .bar-row').each(function () {
        d3.select(this).selectAll('.house')
          .transition().delay((d, i) => 150 + i * 45).duration(220).attr('opacity', 1);
        d3.select(this).select('.bar-value')
          .transition().delay(() => 150 + d3.select(this).selectAll('.house').size() * 45).duration(250).attr('opacity', 1);
      });
    };
  }
}

// ---------------------------------------------------------------------------
// Hero street: one house per year, as tall as the years of income a home cost
// ---------------------------------------------------------------------------
function drawSkyline() {
  const container = $('#skyline');
  container.querySelectorAll('svg').forEach((el) => el.remove());
  const width = Math.max(320, container.clientWidth);
  const height = width < 560 ? 52 : 78;
  const labelH = 20;
  const svg = d3.select(container).append('svg')
    .attr('viewBox', `0 0 ${width} ${height + labelH}`)
    .attr('width', width).attr('height', height + labelH);

  const ratio = (d) => d.home_price / d.income;
  const n = national.length;
  const step = width / n;
  const w = step * 0.86;
  const h = d3.scaleLinear().domain([0, d3.max(national, ratio)]).range([0, height - 4]);
  const py = state.parentYear;
  const hi = (d) => d.year === py || d.year === NAT_LAST;

  const house = (d) => {
    const top = height - h(ratio(d));
    const eave = top + Math.min(w * 0.5, (height - top) * 0.45);
    return `M0,${height} L0,${eave} L${w / 2},${top} L${w},${eave} L${w},${height} Z`;
  };

  const g = svg.selectAll('g.yr').data(national).join('g')
    .attr('class', 'yr')
    .attr('transform', (d, i) => `translate(${i * step + (step - w) / 2},0)`);
  g.append('path')
    .attr('d', house)
    .attr('fill', (d) => (hi(d) ? C.home : C.ink))
    .attr('fill-opacity', (d) => (hi(d) ? 0.85 : 0.13));
  g.append('rect') // a door on each house
    .attr('x', w * 0.38).attr('width', w * 0.24)
    .attr('y', height - Math.min(w * 0.45, 11)).attr('height', Math.min(w * 0.45, 11))
    .attr('fill', C.surface).attr('fill-opacity', (d) => (hi(d) ? 0.9 : 0.5));
  g.filter(hi).append('text')
    .attr('class', 'annotation-strong')
    .attr('x', w / 2).attr('y', height + 15)
    .attr('text-anchor', (d) => (d.year === NAT_LAST ? 'end' : 'middle'))
    .attr('dx', (d) => (d.year === NAT_LAST ? w / 2 : 0))
    .text((d) => d.year);
  g.append('rect') // larger hover target
    .attr('x', -(step - w) / 2).attr('width', step).attr('y', 0).attr('height', height)
    .attr('fill', 'transparent')
    .on('pointermove', (event, d) => showTip(
      `<div class="tt-title">${d.year}</div>`
      + ttRow('Years of income for a home', ratio(d).toFixed(1))
      + ttRow('Median home sale price', fmtMoney(d.home_price))
      + ttRow('Median household income', fmtMoney(d.income)),
      event,
    ))
    .on('pointerleave', hideTip);

  const r0 = ratio(natByYear.get(py));
  const r1 = ratio(natByYear.get(NAT_LAST));
  const mast = $('#mast-price');
  if (mast) mast.textContent = `${r1.toFixed(1)} years of income`;
  $('#skyline-caption').innerHTML =
    `Each house is a year from ${NAT_FIRST} to ${NAT_LAST}, as tall as the number of years of household income the typical home cost. `
    + `In ${py} it was <strong>${r0.toFixed(1)}</strong>; in ${NAT_LAST}, <strong>${r1.toFixed(1)}</strong>.`;
}

// ---------------------------------------------------------------------------
// Closing takeaway
// ---------------------------------------------------------------------------
function drawClosing() {
  const py = state.parentYear;
  const base = natByYear.get(py);
  const last = natByYear.get(NAT_LAST);
  const r0 = base.home_price / base.income;
  const r1 = last.home_price / last.income;
  const share = d3.format('.0%')(scatterData.filter((d) => d.rentChg > d.incomeChg).length / scatterData.length);
  $('#closing-text').innerHTML = r1 > r0
    ? `When your parents were 22, in ${py}, the typical home cost <strong>${r0.toFixed(1)} years</strong> of household income. `
      + `Today it costs <strong>${r1.toFixed(1)}</strong>, and rent grew faster than income in <strong>${share}</strong> of metro areas. `
      + 'Saving a bigger slice of each paycheck can only do so much, because the gap is in the price of housing, not in how people spend.'
    : `In ${py}, near the height of the housing bubble, the typical home cost ${r0.toFixed(1)} years of household income, a bit more than the ${r1.toFixed(1)} it costs today. `
      + `But rent grew faster than income in <strong>${share}</strong> of metro areas since ${METRO_FIRST}, so renters are still falling behind. `
      + 'Pick an earlier year to see how far the price of a home has pulled away from income.';
}

// ---------------------------------------------------------------------------
// Draw + redraw on resize
// ---------------------------------------------------------------------------
syncControls();
function drawAll() {
  drawSkyline();
  drawNational();
  drawCity();
  drawScatter();
  drawCalc();
  drawClosing();
}
drawAll();

let resizeTimer;
let lastWidth = window.innerWidth;
window.addEventListener('resize', () => {
  if (window.innerWidth === lastWidth) return; // ignore mobile toolbar height changes
  lastWidth = window.innerWidth;
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(drawAll, 150);
});
