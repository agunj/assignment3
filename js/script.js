// ============================================================
// SETTINGS
// ============================================================

const width = 900;
const height = 900;
const margin = { top: 40, right: 40, bottom: 40, left: 60 };

const BASE_RADIUS = 50;
const OUTER_RADIUS = 350;
const STEP = 0.1;
const Y_AXIS_MAX = 50;

const ANIMATION_DURATION = 1400;

// Fixed date ranges for the first two charts.
// These are automatically limited to the available dataset years.

const STATIC_START_YEAR = 2008;
const STATIC_END_YEAR = 2018;

// ============================================================
// COLORS
// ============================================================

const DEM_LINE_COLOR = '#104d8e';
const DEM_FILL_COLOR = '#743ddb';

const REP_LINE_COLOR = '#7c0707';
const REP_FILL_COLOR = '#d62c2c';

const DEM_PRESIDENT_COLOR = '#47a0ff';
const REP_PRESIDENT_COLOR = '#ff4343';
const TIE_COLOR = '#c6c6c6';

const SPIRAL_LINE_COLOR = '#000000';
const YEAR_LINE_COLOR = '#000000';
const YEAR_LABEL_COLOR = '#222222';
const YEAR_LABEL_HALO_COLOR = '#ffffff';

const TITLE_COLOR = '#444444';
const SUBTITLE_COLOR = '#777777';
const SCALE_COLOR = '#666666';
const LEGEND_TEXT_COLOR = '#444444';

const TOOLTIP_DEM_BACKGROUND = '#7ea7dd';
const TOOLTIP_REP_BACKGROUND = '#ba5252';
const TOOLTIP_TIE_BACKGROUND = '#ffffff';
const TOOLTIP_BORDER_COLOR = '#555555';
const TOOLTIP_TEXT_COLOR = '#222222';
const HOVER_LINE_COLOR = '#222222';

// ============================================================
// DATA FILES
// ============================================================

const DATA_FILES = [
  'data/search_results_2026-12-11_0515pm.csv'
];

const CONTROL_FILE = 'data/HSall_parties.csv';

// ============================================================
// PRESIDENTS
// ============================================================

const PRESIDENTS = [
  { name: 'Bush', party: 'R', start: new Date(2001, 0, 20) },
  { name: 'Obama', party: 'D', start: new Date(2009, 0, 20) },
  { name: 'Trump', party: 'R', start: new Date(2017, 0, 20) },
  { name: 'Biden', party: 'D', start: new Date(2021, 0, 20) },
  { name: 'Trump', party: 'R', start: new Date(2025, 0, 20) }
];

// ============================================================
// GLOBAL DATA
// ============================================================

let allData = [];
let controlData = [];

let dataMinYear;
let dataMaxYear;

let interactiveMode = 'house';
let interactiveStartYear;
let interactiveEndYear;

const dateFormat = d3.timeFormat('%B %Y');

const tooltip = d3.select('body')
  .append('div')
  .style('position', 'absolute')
  .style('pointer-events', 'none')
  .style('opacity', 0)
  .style('border', `1px solid ${TOOLTIP_BORDER_COLOR}`)
  .style('border-radius', '4px')
  .style('padding', '7px 9px')
  .style('font', '12px sans-serif')
  .style('color', TOOLTIP_TEXT_COLOR)
  .style('z-index', 1000);

// ============================================================
// GEOMETRY
// ============================================================

const polar = (r, a) => [
  r * Math.sin(a),
  -r * Math.cos(a)
];

// ============================================================
// SMOOTH CURVE
// ============================================================

function monotone(xs, ys) {

  const n = xs.length;

  if (n < 2) {
    return () => ys[0] || 0;
  }

  const dx = [];
  const slopes = [];
  const tangents = new Array(n).fill(0);

  for (let i = 0; i < n - 1; i++) {
    dx[i] = xs[i + 1] - xs[i];
    slopes[i] = (ys[i + 1] - ys[i]) / dx[i];
  }

  tangents[0] = slopes[0];
  tangents[n - 1] = slopes[n - 2];

  for (let i = 1; i < n - 1; i++) {
    tangents[i] = slopes[i - 1] * slopes[i] <= 0
      ? 0
      : (slopes[i - 1] + slopes[i]) / 2;
  }

  for (let i = 0; i < n - 1; i++) {

    if (slopes[i] === 0) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
      continue;
    }

    const a = tangents[i] / slopes[i];
    const b = tangents[i + 1] / slopes[i];
    const sum = a * a + b * b;

    if (sum > 9) {
      const k = 3 / Math.sqrt(sum);
      tangents[i] = k * a * slopes[i];
      tangents[i + 1] = k * b * slopes[i];
    }
  }

  return x => {

    x = Math.max(xs[0], Math.min(xs[n - 1], x));

    const i = Math.min(
      n - 2,
      Math.max(0, d3.bisectRight(xs, x) - 1)
    );

    const h = dx[i];
    const u = (x - xs[i]) / h;
    const u2 = u * u;
    const u3 = u2 * u;

    return (2 * u3 - 3 * u2 + 1) * ys[i]
      + (u3 - 2 * u2 + u) * h * tangents[i]
      + (-2 * u3 + 3 * u2) * ys[i + 1]
      + (u3 - u2) * h * tangents[i + 1];
  };
}

// ============================================================
// CONGRESSIONAL CONTROL
// ============================================================

function buildControlPeriods(rows, chamber) {

  const congresses = d3.group(
    rows.filter(d =>
      d.chamber === chamber &&
      +d.congress >= 109
    ),
    d => +d.congress
  );

  return [...congresses.entries()]
    .map(([congress, members]) => {

      let dem = 0;
      let rep = 0;
      let independent = 0;

      members.forEach(d => {

        const count = +d.n_members;

        if (d.party_name === 'Democrat') {
          dem += count;
        } else if (d.party_name === 'Republican') {
          rep += count;
        } else if (d.party_name === 'Independent') {
          independent += count;
        }

      });

      if (chamber === 'Senate') {
        dem += independent;
      }

      let party;

      if (dem > rep) {
        party = 'D';
      } else if (rep > dem) {
        party = 'R';
      } else if (chamber === 'Senate' && congress === 117) {
        party = 'D';
      } else {
        party = 'T';
      }

      const startYear = 2019 + (congress - 116) * 2;

      return {
        congress,
        start: new Date(startYear, 0, 3),
        end: new Date(startYear + 2, 0, 3),
        party,
        dem,
        rep,
        independent,
        chamber
      };

    })
    .sort((a, b) => a.start - b.start);
}

// ============================================================
// CONTROL PERIODS FOR EACH VISUALIZATION
// ============================================================

function getControlPeriods(mode) {

  if (mode === 'executive') {

    return PRESIDENTS.map((p, i) => ({

      start: p.start,

      end: i < PRESIDENTS.length - 1
        ? PRESIDENTS[i + 1].start
        : new Date(2100, 0, 1),

      party: p.party,
      name: p.name

    }));

  }

  if (mode === 'senate') {
    return buildControlPeriods(controlData, 'Senate');
  }

  if (mode === 'house') {
    return buildControlPeriods(controlData, 'House');
  }

  return [];
}

// ============================================================
// DATE PARSING
// ============================================================

const parseUSDate = d3.timeParse('%m/%d/%Y');
const monthKey = d3.timeFormat('%Y-%m');

function parseCongressCsv(text) {

  const lines = text.replace(/^\uFEFF/, '').split('\n');

  const headerIndex = lines.findIndex(line =>
    /^"?Legislation Number"?,/.test(line)
  );

  if (headerIndex < 0) {
    throw new Error('Could not find Legislation Number header.');
  }

  return d3.csvParse(lines.slice(headerIndex).join('\n'));
}

// ============================================================
// MONTHLY AGGREGATION
// ============================================================

function lawsToMonthly(rows) {

  const monthly = new Map();

  rows.forEach(row => {

    const date = parseUSDate(row['Latest Action Date']);

    if (!date) return;

    const party = row['Party of Sponsor'];

    const bucket = party === 'Democratic'
      ? 'dem'
      : party === 'Republican'
        ? 'rep'
        : 'other';

    const key = monthKey(date);

    if (!monthly.has(key)) {

      monthly.set(key, {
        date: new Date(date.getFullYear(), date.getMonth(), 1),
        dem: 0,
        rep: 0,
        other: 0
      });

    }

    monthly.get(key)[bucket]++;

  });

  const months = [...monthly.values()];

  if (!months.length) {
    throw new Error('No valid enactment dates found.');
  }

  const startYear = d3.min(months, d => d.date.getFullYear());
  const lastMonth = d3.max(months, d => d.date);

  return d3.timeMonths(
    new Date(startYear, 0, 1),
    d3.timeMonth.offset(lastMonth, 1)
  ).map(date =>
    monthly.get(monthKey(date)) || {
      date,
      dem: 0,
      rep: 0,
      other: 0
    }
  );
}

// ============================================================
// VISUALIZATION CONFIGURATION
// ============================================================

const VISUALIZATIONS = [

  {
    id: 'executive',
    title: 'Executive Control',
    subtitle: 'Presidential party'
  },

  {
    id: 'senate',
    title: 'Senate Control',
    subtitle: 'Senate majority'
  },

  {
    id: 'house',
    title: 'House Control',
    subtitle: 'House majority'
  }

];

// ============================================================
// HELPER: FILTER DATA BY YEAR
// ============================================================

function filterDataByYear(fromYear, untilYear) {

  return allData.filter(d => {

    const year = d.date.getFullYear();

    return year >= fromYear && year <= untilYear;

  });

}

// ============================================================
// CREATE ALL PAGE LAYOUTS
// ============================================================

function createLayouts() {

  const root = d3.select('#vis');

  root.selectAll('*').remove();

  root.style('width', '100%')
    .style('font-family', 'sans-serif');

  // ----------------------------------------------------------
  // EXECUTIVE CHART
  // ----------------------------------------------------------

  createStaticSection(
    root,
    'executive',
    2008,
    2018
  );

  root.append('p')
  .text('Notice how the amount of bills passed per month is not necessarily correlated with which party is in control of the executive branch? It looks like out of the 10 years shown, only 2010 and 2011 have a President agreeing with the bills being passed. Now lets take a look at the same years but from the point of view of Senate control. Below, the highlight along the spiral represents which party has the Senate majority')



  // ----------------------------------------------------------
  // SENATE CHART
  // ----------------------------------------------------------

  createStaticSection(
    root,
    'senate',
    2008,
    2018
  );
  root.append('p')
  .text('Hmm... This chart seems to match a little better, but there are still several months where the party in control of the Senate is not the same as the party that is passing bills. For example, in 2015 and 2016, the Democratic party controlled the Senate, but the Republican party passed more bills. Finally, lets look at the relationship between the House and the bills being passed!')

  // ----------------------------------------------------------
  // INTERACTIVE CHART AT THE BOTTOM
  // ----------------------------------------------------------

  createInteractiveSection(root);
  root.append('p')
  .text('It looks like the House matches the outcome bills the strongest, but it still is not a perfect prediction of which party is passing more bills at a given time. Feel free to change the years and which power is being highlighted in the visualization. While there is no one reason more bills are passed each month, looking at a combination of who controls the House, Senate, and Executive branch can give a better idea of what is happening in the government at a given time.')

}


// ============================================================
// CREATE A FIXED-RANGE CHART
// ============================================================

function createStaticSection(root, mode, requestedStart, requestedEnd) {

  const config = VISUALIZATIONS.find(d => d.id === mode);

  const startYear = Math.max(dataMinYear, requestedStart);
  const endYear = Math.min(dataMaxYear, requestedEnd);

  const section = root.append('section')
    .attr('id', `section-${mode}`)
    .style('width', '100%')
    .style('margin', '0 auto 35px auto')
    .style('font-family', 'sans-serif');

  section.append('h2')
    .text(config.title)
    .style('text-align', 'center')
    .style('font-size', '22px')
    .style('font-weight', '600')
    .style('color', TITLE_COLOR)
    .style('margin-bottom', '4px');

  section.append('p')
    .text(`Highlight represents ${config.subtitle.toLowerCase()}, line represents monthly bills enacted into law per party.`)
    .style('text-align', 'center')
    .style('font-size', '13px')
    .style('color', SUBTITLE_COLOR)
    .style('margin-top', '0');

  section.append('div')
    .attr('id', `chart-${mode}`);

  const filteredData = filterDataByYear(startYear, endYear);

  if (filteredData.length) {
    createVis(filteredData, mode, startYear);
  }

}

// ============================================================
// CREATE INTERACTIVE CHART SECTION
// ============================================================

function createInteractiveSection(root) {

  const section = root.append('section')
    .attr('id', 'section-interactive')
    .style('width', '100%')
    .style('margin', '0 auto 55px auto')
    .style('font-family', 'sans-serif');

  // Title

  section.append('h2')
    .text('Explore Political Control')
    .style('text-align', 'center')
    .style('font-size', '22px')
    .style('font-weight', '600')
    .style('color', TITLE_COLOR)
    .style('margin-bottom', '4px');

  section.append('p')
    .text('Choose which branch of government controls the shading, then adjust the date range.')
    .style('text-align', 'center')
    .style('font-size', '13px')
    .style('color', SUBTITLE_COLOR)
    .style('margin-top', '0');

  // ----------------------------------------------------------
  // DROPDOWN
  // ----------------------------------------------------------

  const controls = section.append('div')
    .style('max-width', '700px')
    .style('margin', '20px auto')
    .style('padding', '15px')
    .style('border', '1px solid #dddddd')
    .style('border-radius', '6px')
    .style('background', '#fafafa')
    .style('box-sizing', 'border-box');

  controls.append('label')
    .attr('for', 'control-mode')
    .text('Highlight political control: ')
    .style('font-size', '14px')
    .style('font-weight', '600')
    .style('margin-right', '10px');

  const dropdown = controls.append('select')
    .attr('id', 'control-mode')
    .style('padding', '7px 10px')
    .style('font-size', '14px')
    .style('border', '1px solid #aaaaaa')
    .style('border-radius', '4px')
    .style('background', '#ffffff')
    .style('cursor', 'pointer');

  dropdown.selectAll('option')
    .data([
      { value: 'executive', label: 'Executive Branch (President)' },
      { value: 'senate', label: 'Senate' },
      { value: 'house', label: 'House of Representatives' }
    ])
    .join('option')
    .attr('value', d => d.value)
    .text(d => d.label);

  dropdown.property('value', interactiveMode);

  // ----------------------------------------------------------
  // YEAR SLIDERS
  // ----------------------------------------------------------

  const sliderContainer = controls.append('div')
    .style('margin-top', '20px');

  // Start year slider

  const startGroup = sliderContainer.append('div')
    .style('margin-bottom', '18px');

  const startLabel = startGroup.append('label')
    .attr('for', 'start-year-slider')
    .style('display', 'block')
    .style('font-size', '13px')
    .style('font-weight', '600')
    .style('margin-bottom', '7px');

  const startSlider = startGroup.append('input')
    .attr('type', 'range')
    .attr('id', 'start-year-slider')
    .attr('min', dataMinYear)
    .attr('max', dataMaxYear)
    .attr('step', 1)
    .attr('value', interactiveStartYear)
    .style('width', '100%')
    .style('cursor', 'pointer');

  // End year slider

  const endGroup = sliderContainer.append('div');

  const endLabel = endGroup.append('label')
    .attr('for', 'end-year-slider')
    .style('display', 'block')
    .style('font-size', '13px')
    .style('font-weight', '600')
    .style('margin-bottom', '7px');

  const endSlider = endGroup.append('input')
    .attr('type', 'range')
    .attr('id', 'end-year-slider')
    .attr('min', dataMinYear)
    .attr('max', dataMaxYear)
    .attr('step', 1)
    .attr('value', interactiveEndYear)
    .style('width', '100%')
    .style('cursor', 'pointer');

  // ----------------------------------------------------------
  // CHART CONTAINER
  // ----------------------------------------------------------

  section.append('div')
    .attr('id', 'chart-interactive');

  // ----------------------------------------------------------
  // UPDATE INTERACTIVE CHART
  // ----------------------------------------------------------

  function updateInteractiveChart() {

    interactiveStartYear = +startSlider.property('value');
    interactiveEndYear = +endSlider.property('value');

    // Prevent the start year from exceeding the end year.

    if (interactiveStartYear > interactiveEndYear) {

      interactiveEndYear = interactiveStartYear;

      endSlider.property('value', interactiveEndYear);

    }

    // Update labels.

    startLabel.text(`Start year: ${interactiveStartYear}`);
    endLabel.text(`End year: ${interactiveEndYear}`);

    renderInteractiveChart(
      interactiveMode,
      interactiveStartYear,
      interactiveEndYear
    );

  }

  // ----------------------------------------------------------
  // EVENT LISTENERS
  // ----------------------------------------------------------

  dropdown.on('change', function() {

    interactiveMode = this.value;

    updateInteractiveChart();

  });

  startSlider.on('input', updateInteractiveChart);
  endSlider.on('input', updateInteractiveChart);

  // Initial chart.

  updateInteractiveChart();

}

// ============================================================
// RENDER INTERACTIVE CHART
// ============================================================

function renderInteractiveChart(mode, fromYear, untilYear) {

  const filteredData = filterDataByYear(fromYear, untilYear);

  const container = d3.select('#chart-interactive');

  container.selectAll('*').remove();

  if (!filteredData.length) {
    container.append('p')
      .text('No data available for this date range.')
      .style('text-align', 'center');
    return;
  }

  createVis(
    filteredData,
    mode,
    fromYear,
    '#chart-interactive'
  );

}

// ============================================================
// MAIN VISUALIZATION
// ============================================================

function createVis(
  data,
  mode,
  startYear,
  targetSelector = `#chart-${mode}`
) {

  const chart = d3.select(targetSelector);

  chart.selectAll('*').remove();

  const nMonths = data.length;

  if (!nMonths) return;

  const nYears = Math.ceil(nMonths / 12);

  const ringGap = (OUTER_RADIUS - BASE_RADIUS) / (nYears + 1);

  const angle = Math.PI * 2 / 12;

  // Scale

  const yScale = d3.scaleLinear()
    .domain([0, Y_AXIS_MAX])
    .range([0, ringGap * 0.8])
    .clamp(true);

  const tRadius = t =>
    BASE_RADIUS + (ringGap / 12) * t;

  const point = (t, offset = 0) =>
    polar(tRadius(t) + offset, t * angle);

  // Date to spiral position

  const dateToT = date => {

    const days = new Date(
      date.getFullYear(),
      date.getMonth() + 1,
      0
    ).getDate();

    return (date.getFullYear() - startYear) * 12
      + date.getMonth()
      + (date.getDate() - 1) / days;

  };

  // Spiral strip

  const strip = (t0, t1, innerOffset, outerOffset) => {

    const times = d3.range(t0, t1, STEP).concat(t1);

    const outer = times.map(t => point(t, outerOffset));
    const inner = times.map(t => point(t, innerOffset)).reverse();

    return 'M' + outer.concat(inner)
      .map(p => p.join(','))
      .join('L') + 'Z';

  };

  // SVG

  const svg = chart.append('svg')
    .attr('viewBox', `0 0 ${width} ${height}`)
    .attr('width', width)
    .attr('height', height)
    .style('max-width', '100%')
    .style('height', 'auto')
    .style('display', 'block')
    .style('margin', 'auto')
    .append('g')
    .attr('transform', `translate(${width / 2},${height / 2})`);

  // ========================================================
  // TITLES
  // ========================================================

  const config = VISUALIZATIONS.find(d => d.id === mode);

  svg.append('text')
    .attr('x', 0)
    .attr('y', -height / 2 + margin.top)
    .text('Laws enacted per month, by sponsor party')
    .style('fill', TITLE_COLOR)
    .style('font-size', 16)
    .style('font-weight', 600)
    .style('text-anchor', 'middle');

  svg.append('text')
    .attr('x', 0)
    .attr('y', -height / 2 + margin.top + 20)
    .style('fill', SUBTITLE_COLOR)
    .style('font-size', 12)
    .style('text-anchor', 'middle');

  // ========================================================
  // POLITICAL CONTROL SHADING
  // ========================================================

  const controlPeriods = getControlPeriods(mode);

  controlPeriods.forEach(period => {

    const start = Math.max(0, dateToT(period.start));

    const end = Math.min(
      nMonths,
      dateToT(period.end)
    );

    if (end <= start) return;

    const color = period.party === 'D'
      ? DEM_PRESIDENT_COLOR
      : period.party === 'R'
        ? REP_PRESIDENT_COLOR
        : TIE_COLOR;

    svg.append('path')
      .attr('d', strip(start, end, 0, ringGap))
      .style('fill', color)
      .style('fill-opacity', 0.5)
      .style('pointer-events', 'none');

  });

  // ========================================================
  // UNDERLYING SPIRAL
  // ========================================================

  const spiralPoints = d3.range(0, nMonths, STEP)
    .concat(nMonths)
    .map(t => point(t));

  const spiral = svg.append('path')
    .attr('d', d3.line()(spiralPoints))
    .style('fill', 'none')
    .style('stroke', SPIRAL_LINE_COLOR)
    .style('stroke-width', 1);

  const spiralLength = spiral.node().getTotalLength();

  spiral
    .attr('stroke-dasharray', `${spiralLength} ${spiralLength}`)
    .attr('stroke-dashoffset', spiralLength)
    .transition()
    .duration(ANIMATION_DURATION)
    .ease(d3.easeCubicOut)
    .attr('stroke-dashoffset', 0);

  // ========================================================
  // YEAR MARKERS
  // ========================================================

  for (let k = 0; k < nYears; k++) {

    const t = k * 12;

    if (t > nMonths - 0.5) break;

    const [x1, y1] = point(t, 0);
    const [x2, y2] = point(t, ringGap * 0.95);

    svg.append('line')
      .attr('x1', x1)
      .attr('y1', y1)
      .attr('x2', x2)
      .attr('y2', y2)
      .style('stroke', YEAR_LINE_COLOR)
      .style('stroke-width', 1.5);

    const [x, y] = point(t, -9);

    svg.append('text')
      .attr('x', x)
      .attr('y', y)
      .attr('dy', '0.35em')
      .text(startYear + k)
      .style('font-size', 10)
      .style('font-weight', 700)
      .style('fill', YEAR_LABEL_COLOR)
      .style('stroke', YEAR_LABEL_HALO_COLOR)
      .style('stroke-width', 3)
      .style('paint-order', 'stroke')
      .style('text-anchor', 'middle')
      .style('pointer-events', 'none');

  }

  // ========================================================
  // PARTY CURVES
  // ========================================================

  const midpoints = data.map((_, i) => i + 0.5);

  const demCurve = monotone(
    midpoints,
    data.map(d => d.dem)
  );

  const repCurve = monotone(
    midpoints,
    data.map(d => d.rep)
  );

  const firstT = 0.5;
  const lastT = nMonths - 0.5;

  const sampleTimes = d3.range(firstT, lastT, STEP)
    .concat(lastT);

  const area = d3.area()
    .x0(d => d.base[0])
    .y0(d => d.base[1])
    .x1(d => d.curve[0])
    .y1(d => d.curve[1]);

  const line = d3.line()
    .x(d => d.curve[0])
    .y(d => d.curve[1]);

// ========================================================
// DOMINANT PARTY FILL
// ========================================================

data.forEach((d, i) => {

  const t0 = Math.max(firstT, i + 0.5);
  const t1 = Math.min(lastT, i + 1.5);

  if (t1 <= t0) return;

  const times = d3.range(t0, t1, STEP).concat(t1);

  const samples = times.map(t => {

    const dem = Math.max(0, demCurve(t));
    const rep = Math.max(0, repCurve(t));

    const highest = Math.max(dem, rep);

    return {
      t,
      dem,
      rep,
      base: point(t),
      curve: point(t, yScale(highest))
    };

  });

  // Determine the dominant party using the smoothed curves
  // at the midpoint of the month, not the raw monthly values.

  const midpoint = (t0 + t1) / 2;

  const demMid = demCurve(midpoint);
  const repMid = repCurve(midpoint);

  const fillColor = demMid >= repMid
    ? DEM_FILL_COLOR
    : REP_FILL_COLOR;

  const fillPath = svg.append('path')
    .attr('d', area(samples))
    .style('fill', fillColor)
    .style('fill-opacity', 1)
    .style('stroke', 'none');

  // Fade in fill

  fillPath
    .style('opacity', 0)
    .transition()
    .delay(ANIMATION_DURATION * 0.35)
    .duration(ANIMATION_DURATION * 0.65)
    .style('opacity', 1);

});
  // ========================================================
  // DRAW BOTH LINES
  // ========================================================

  [
    { curve: demCurve, color: DEM_LINE_COLOR },
    { curve: repCurve, color: REP_LINE_COLOR }

  ].forEach(party => {

    const samples = sampleTimes.map(t => ({
      curve: point(t, yScale(Math.max(0, party.curve(t))))
    }));

    const path = svg.append('path')
      .attr('d', line(samples))
      .style('fill', 'none')
      .style('stroke', party.color)
      .style('stroke-width', 1.6);

    const length = path.node().getTotalLength();

    path
      .attr('stroke-dasharray', `${length} ${length}`)
      .attr('stroke-dashoffset', length)
      .transition()
      .duration(ANIMATION_DURATION)
      .ease(d3.easeCubicOut)
      .attr('stroke-dashoffset', 0);

  });

  // ========================================================
  // SCALE
  // ========================================================

  const scaleX = -width / 2 + margin.right;
  const scaleY = -height / 2 + margin.top - 8;

  svg.append('text')
    .attr('x', scaleX)
    .attr('y', scaleY)
    .text(`Bills per month (0–${Y_AXIS_MAX})`)
    .style('font-size', 10)
    .style('fill', SCALE_COLOR);

  [0, Y_AXIS_MAX / 2, Y_AXIS_MAX].forEach((value, i) => {

    const x = scaleX + i * 42;
    const y = scaleY + 9;

    svg.append('line')
      .attr('x1', x)
      .attr('y1', y)
      .attr('x2', x)
      .attr('y2', y + yScale(value))
      .style('stroke', SCALE_COLOR)
      .style('stroke-width', 3);

    svg.append('text')
      .attr('x', x)
      .attr('y', y + yScale(value) + 12)
      .text(value)
      .style('font-size', 9)
      .style('fill', SCALE_COLOR)
      .style('text-anchor', 'middle');

  });

  // ========================================================
  // LEGEND
  // ========================================================

  const legend = [

    {
      label: 'Democratic-sponsored bills',
      color: DEM_FILL_COLOR,
      opacity: 1,
      border: DEM_LINE_COLOR
    },

    {
      label: 'Republican-sponsored bills',
      color: REP_FILL_COLOR,
      opacity: 1,
      border: REP_LINE_COLOR
    },

    {
      label: 'Democratic control',
      color: DEM_PRESIDENT_COLOR,
      opacity: 0.5,
      border: DEM_PRESIDENT_COLOR
    },

    {
      label: 'Republican control',
      color: REP_PRESIDENT_COLOR,
      opacity: 0.5,
      border: REP_PRESIDENT_COLOR
    },

    {
      label: 'Tie / unresolved control',
      color: TIE_COLOR,
      opacity: 0.5,
      border: '#999999'
    }

  ];

  legend.forEach((item, i) => {

    const y = height / 2 - margin.bottom - 66 + i * 18;

    svg.append('rect')
      .attr('x', scaleX)
      .attr('y', y - 9)
      .attr('width', 16)
      .attr('height', 10)
      .style('fill', item.color)
      .style('fill-opacity', item.opacity)
      .style('stroke', item.border);

    svg.append('text')
      .attr('x', scaleX + 22)
      .attr('y', y)
      .text(item.label)
      .style('font-size', 11)
      .style('fill', LEGEND_TEXT_COLOR);

  });

  // ========================================================
  // HOVER AND TOOLTIP
  // ========================================================

  const hoverLine = svg.append('line')
    .style('stroke', HOVER_LINE_COLOR)
    .style('stroke-width', 1.5)
    .style('stroke-dasharray', '3,2')
    .style('opacity', 0)
    .style('pointer-events', 'none');

  data.forEach((d, i) => {

    const demWon = d.dem > d.rep;
    const repWon = d.rep > d.dem;

    const tooltipBackground = demWon
      ? TOOLTIP_DEM_BACKGROUND
      : repWon
        ? TOOLTIP_REP_BACKGROUND
        : TOOLTIP_TIE_BACKGROUND;

    const demText = demWon
      ? `<strong>Democratic-sponsored bills: ${d.dem}</strong>`
      : `Democratic-sponsored bills: ${d.dem}`;

    const repText = repWon
      ? `<strong>Republican-sponsored bills: ${d.rep}</strong>`
      : `Republican-sponsored bills: ${d.rep}`;

    const monthDate = new Date(
      d.date.getFullYear(),
      d.date.getMonth(),
      16
    );

    const president = PRESIDENTS
      .filter(p => p.start <= monthDate)
      .pop() || PRESIDENTS[0];

    const activeControl = controlPeriods.find(period =>
      period.start <= monthDate &&
      period.end > monthDate
    );

    const controlParty = activeControl
      ? activeControl.party
      : null;

    const controlName = controlParty === 'D'
      ? 'Democratic'
      : controlParty === 'R'
        ? 'Republican'
        : controlParty === 'T'
          ? 'Tie'
          : 'Unavailable';

    const controlDescription = mode === 'executive'
      ? 'President'
      : mode === 'senate'
        ? 'Senate majority'
        : 'House majority';

    const t0 = Math.max(firstT, i + 0.5);
    const t1 = Math.min(lastT, i + 1.5);

    if (t1 <= t0) return;

    svg.append('path')
      .attr('d', strip(t0, t1, 0, ringGap))
      .style('fill', 'transparent')

      .on('mouseover', () => {

        const [x1, y1] = point(i + 0.5, 0);
        const [x2, y2] = point(i + 0.5, ringGap * 0.95);

        hoverLine
          .attr('x1', x1)
          .attr('y1', y1)
          .attr('x2', x2)
          .attr('y2', y2)
          .style('opacity', 1);

        tooltip
          .style('background', tooltipBackground)
          .style('opacity', 1)
          .html(

            `<strong>${dateFormat(d.date)}</strong><br>` +
            `${demText}<br>` +
            `${repText}<br>` +
            `Independent/other: ${d.other}<br>` +
            `President: ${president.name} (${president.party})<br>` +
            `<strong>${controlDescription}: ${controlName}</strong>`

          );

      })

      .on('mousemove', event => {

        tooltip
          .style('left', `${event.pageX + 12}px`)
          .style('top', `${event.pageY + 12}px`);

      })

      .on('mouseout', () => {

        tooltip.style('opacity', 0);
        hoverLine.style('opacity', 0);

      });

  });

}

// ============================================================
// INITIALIZE
// ============================================================

function init() {

  Promise.all([

    Promise.all(
      DATA_FILES.map(file =>
        d3.text(file).then(parseCongressCsv)
      )
    ),

    d3.csv(CONTROL_FILE)

  ])

  .then(([parts, controlRows]) => {

    controlData = controlRows;

    allData = lawsToMonthly(parts.flat());

    dataMinYear = d3.min(
      allData,
      d => d.date.getFullYear()
    );

    dataMaxYear = d3.max(
      allData,
      d => d.date.getFullYear()
    );

    // Set initial interactive range.

    interactiveStartYear = 2008;
    interactiveEndYear = 2018;

    // Create all five page sections.

    createLayouts();

    console.log('Loaded legislation:', dataMinYear, dataMaxYear);

    console.log('Loaded HSall records:', controlData.length);

    console.log(
      'Senate periods:',
      buildControlPeriods(controlData, 'Senate')
    );

    console.log(
      'House periods:',
      buildControlPeriods(controlData, 'House')
    );

  })

  .catch(error => {

    console.error('Spiral failed:', error);

    d3.select('#vis')
      .append('p')
      .style('color', 'red')
      .text(`Unable to load visualization: ${error.message}`);

  });

}

// ============================================================
// START
// ============================================================

window.addEventListener('load', init);