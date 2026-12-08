import { useMemo, useState } from 'react';
import { FileText, FileSpreadsheet, Download, ClipboardList, Table2 } from 'lucide-react';
import { useFeedback, InlineAlert } from '../../components/ui/Feedback';
import { SkeletonTable } from '../../components/ui/Skeleton';
import PeriodFilter from '../../components/ui/PeriodFilter';
import { usePredictions, yearsOf } from '../../data/api';
import { usePeriod, matchesPeriod } from '../../hooks/usePeriod';
import { formatPeso, formatPesoCompact } from '../../utils/format';
import { downloadCsv, downloadExcel } from '../../utils/exportFile';
import { FEATURES } from '../../config/features';

// ------------------------------------------------------------------
// helpers
// ------------------------------------------------------------------
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const peso = (n) => formatPeso(n);

// first field that exists on the row (the API has used a few different names)
const val = (row, keys) => {
  for (const k of keys) if (row?.[k] !== null && row?.[k] !== undefined && row?.[k] !== '') return Number(row[k]) || 0;
  return 0;
};
const forecastOf = (r) => val(r, ['forecasted_revenue', 'forecast_revenue', 'predicted_revenue']);
const collectedOf = (r) => val(r, ['actual_collected', 'actual_revenue', 'collected_revenue']);
const gapOf = (r) => val(r, ['actual_tax_gap', 'tax_gap']);
const dueOf = (r) => val(r, ['tax_due']);

const risk = (gap) => (gap <= 0 ? ['No tax gap', '#16a34a'] : gap <= 2000000 ? ['Tax gap', '#b45309'] : ['High tax gap', '#dc2626']);

const PRINT_CSS = `
  body{font-family:Segoe UI,Roboto,sans-serif;padding:40px;color:#0f172a}
  h1{font-size:22px;margin:0 0 4px} .sub{color:#64748b;font-size:13px;margin-bottom:24px}
  .cards{display:flex;gap:12px;margin-bottom:24px} .card{flex:1;border:1px solid #e2e8f0;border-radius:10px;padding:12px 14px}
  .card small{color:#64748b;display:block;margin-bottom:4px} .card b{font-size:18px}
  table{width:100%;border-collapse:collapse;font-size:12px} th{text-align:left;color:#64748b;font-size:11px;background:#f8fafc}
  th,td{padding:9px 10px;border-bottom:1px solid #e2e8f0} .bar{height:8px;border-radius:4px;margin:3px 0}
  @media print{body{padding:16px}}`;

const CHART_CSS = `
  .rep-charts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin:0 0 24px}
  .chart{border:1px solid #e2e8f0;border-radius:10px;padding:14px;break-inside:avoid;background:#fff}
  .chart.wide{grid-column:1/-1}
  .chart h3{font-size:13px;font-weight:700;margin:0 0 8px;color:#0f172a}
  .chart svg{width:100%;height:auto;display:block}
  @media(max-width:900px){.rep-charts{grid-template-columns:1fr}}`;

function printReport(title, filterLabel, rows, bodyHtml) {
  const win = window.open('', '_blank', 'width=900,height=1000');
  // Blocked by the browser's pop-up blocker: the caller shows a notice.
  if (!win) return false;
  const totalF = rows.reduce((s, r) => s + forecastOf(r), 0);
  const totalC = rows.reduce((s, r) => s + collectedOf(r), 0);
  const totalG = rows.reduce((s, r) => s + gapOf(r), 0);
  win.document.write(`<html><head><title>${esc(title)}</title><style>${PRINT_CSS}${CHART_CSS}</style></head><body>
    <h1>${esc(title)}</h1>
    <div class="sub">${esc(filterLabel)} · ${rows.length.toLocaleString()} prediction records · Generated ${new Date().toLocaleDateString('en-PH')}</div>
    <div class="cards">
      <div class="card"><small>Forecasted revenue</small><b>${peso(totalF)}</b></div>
      <div class="card"><small>Actual collected</small><b>${peso(totalC)}</b></div>
      <div class="card"><small>Tax gap</small><b>${peso(totalG)}</b></div>
    </div>${bodyHtml}</body></html>`);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 300);
}

// ------------------------------------------------------------------
// grouping
// ------------------------------------------------------------------
function byPeriod(rows) {
  const g = {};
  rows.forEach((r) => {
    const k = `${r.year} ${String(r.quarter).toUpperCase()}`;
    (g[k] ||= { f: 0, d: 0, c: 0, g: 0 });
    g[k].f += forecastOf(r); g[k].d += dueOf(r); g[k].c += collectedOf(r); g[k].g += gapOf(r);
  });
  return Object.entries(g).sort(([a], [b]) => a.localeCompare(b));
}

function byBarangay(rows) {
  const g = {};
  rows.forEach((r) => {
    const k = String(r.barangay || 'UNKNOWN').toUpperCase();
    (g[k] ||= { n: 0, f: 0, d: 0, c: 0, g: 0, p: [] });
    g[k].n += 1; g[k].f += forecastOf(r); g[k].d += dueOf(r); g[k].c += collectedOf(r); g[k].g += gapOf(r);
    if (r.performance_score !== null && r.performance_score !== undefined) g[k].p.push(Number(r.performance_score));
  });
  return Object.entries(g).sort(([, a], [, b]) => b.g - a.g);
}

// ------------------------------------------------------------------
// charts (plain SVG, so they show on the page and print into the PDF)
// ------------------------------------------------------------------
const PALETTE = ['#2563eb', '#16a34a', '#d97706', '#7c3aed', '#dc2626', '#0891b2', '#db2777'];
const BLUE = '#2563eb';
const GREEN = '#16a34a';
const RED = '#dc2626';
const short = (n) => formatPesoCompact(n);
const box = (title, inner, wide) => `<div class="chart${wide ? ' wide' : ''}"><h3>${esc(title)}</h3>${inner}</div>`;
const empty = '<p style="color:#64748b;font-size:13px">Nothing to chart for this selection.</p>';

const legendSvg = (items, x0, y) => items.map(([t, c], i) =>
  `<rect x="${x0 + i * 112}" y="${y - 9}" width="10" height="10" rx="2" fill="${c}"/>` +
  `<text x="${x0 + i * 112 + 15}" y="${y}" font-size="11" fill="#475569">${esc(t)}</text>`).join('');

function lineChart(periods) {
  if (!periods.length) return empty;
  const W = 640, H = 270, L = 66, R = 22, T = 40, B = 38;
  const max = Math.max(1, ...periods.flatMap(([, v]) => [v.f, v.c, v.g]));
  const x = (i) => (periods.length === 1 ? (L + W - R) / 2 : L + (i * (W - L - R)) / (periods.length - 1));
  const y = (n) => T + (H - T - B) * (1 - n / max);
  const series = [['Forecasted', 'f', BLUE], ['Collected', 'c', GREEN], ['Tax gap', 'g', RED]];
  const grid = [0, 0.25, 0.5, 0.75, 1].map((s) =>
    `<line x1="${L}" x2="${W - R}" y1="${y(max * s)}" y2="${y(max * s)}" stroke="#e2e8f0"/>` +
    `<text x="${L - 8}" y="${y(max * s) + 4}" font-size="10" text-anchor="end" fill="#64748b">${short(max * s)}</text>`).join('');
  const lines = series.map(([, k, c]) =>
    `<polyline fill="none" stroke="${c}" stroke-width="2.5" points="${periods.map(([, v], i) => `${x(i)},${y(v[k])}`).join(' ')}"/>` +
    periods.map(([, v], i) => `<circle cx="${x(i)}" cy="${y(v[k])}" r="3.5" fill="${c}"/>`).join('')).join('');
  const labels = periods.map(([k], i) => `<text x="${x(i)}" y="${H - 14}" font-size="10" text-anchor="middle" fill="#64748b">${esc(k)}</text>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}">${legendSvg(series.map(([t, , c]) => [t, c]), L, 16)}${grid}${lines}${labels}</svg>`;
}

function periodBars(periods) {
  if (!periods.length) return empty;
  const W = 640, H = 270, L = 66, R = 22, T = 40, B = 38;
  const max = Math.max(1, ...periods.flatMap(([, v]) => [v.f, v.c]));
  const band = (W - L - R) / periods.length;
  const bw = Math.min(30, band * 0.3);
  const y = (n) => T + (H - T - B) * (1 - n / max);
  const grid = [0, 0.5, 1].map((s) =>
    `<line x1="${L}" x2="${W - R}" y1="${y(max * s)}" y2="${y(max * s)}" stroke="#e2e8f0"/>` +
    `<text x="${L - 8}" y="${y(max * s) + 4}" font-size="10" text-anchor="end" fill="#64748b">${short(max * s)}</text>`).join('');
  const bars = periods.map(([k, v], i) => {
    const cx = L + band * i + band / 2;
    return `<rect x="${cx - bw - 2}" y="${y(v.f)}" width="${bw}" height="${H - B - y(v.f)}" fill="${BLUE}" rx="2"/>` +
      `<rect x="${cx + 2}" y="${y(v.c)}" width="${bw}" height="${H - B - y(v.c)}" fill="${GREEN}" rx="2"/>` +
      `<text x="${cx}" y="${H - 14}" font-size="10" text-anchor="middle" fill="#64748b">${esc(k)}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}">${legendSvg([['Forecasted', BLUE], ['Collected', GREEN]], L, 16)}${grid}${bars}</svg>`;
}

function barangayBars(list) {
  if (!list.length) return empty;
  const W = 640, L = 130, R = 78, T = 38, rowH = 30, H = T + list.length * rowH + 8;
  const max = Math.max(1, ...list.flatMap(([, v]) => [v.f, v.c]));
  const w = (n) => ((W - L - R) * n) / max;
  const rows = list.map(([k, v], i) => {
    const top = T + i * rowH;
    return `<text x="${L - 8}" y="${top + 15}" font-size="11" text-anchor="end" fill="#334155">${esc(k)}</text>` +
      `<rect x="${L}" y="${top + 3}" width="${w(v.f)}" height="9" rx="2" fill="${BLUE}"/>` +
      `<rect x="${L}" y="${top + 14}" width="${w(v.c)}" height="9" rx="2" fill="${GREEN}"/>` +
      `<text x="${L + w(Math.max(v.f, v.c)) + 6}" y="${top + 21}" font-size="10" fill="#64748b">${short(v.c)}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}">${legendSvg([['Forecasted', BLUE], ['Collected', GREEN]], L, 16)}${rows}</svg>`;
}

function pie(items) {
  const data = items.filter((i) => i.value > 0);
  const total = data.reduce((s, i) => s + i.value, 0);
  if (!total) return empty;
  const cx = 100, cy = 105, r = 85;
  let a = -Math.PI / 2;
  const slices = data.map((i) => {
    if (data.length === 1) return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${i.color}"/>`;
    const ang = (i.value / total) * 2 * Math.PI;
    const [x1, y1] = [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    a += ang;
    const [x2, y2] = [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    return `<path d="M${cx},${cy} L${x1},${y1} A${r},${r} 0 ${ang > Math.PI ? 1 : 0} 1 ${x2},${y2} Z" fill="${i.color}" stroke="#fff" stroke-width="2"/>`;
  }).join('');
  const key = data.map((i, n) =>
    `<rect x="215" y="${28 + n * 24}" width="11" height="11" rx="2" fill="${i.color}"/>` +
    `<text x="233" y="${38 + n * 24}" font-size="12" fill="#334155">${esc(i.label)} · ${Math.round((i.value / total) * 100)}%</text>`).join('');
  return `<svg viewBox="0 0 470 ${Math.max(210, 40 + data.length * 24)}">${slices}${key}</svg>`;
}

function gapPie(list) {
  const withGap = list.filter(([, v]) => v.g > 0);
  const top = withGap.slice(0, 6).map(([k, v], i) => ({ label: k, value: v.g, color: PALETTE[i] }));
  const rest = withGap.slice(6).reduce((s, [, v]) => s + v.g, 0);
  if (rest > 0) top.push({ label: 'Others', value: rest, color: '#94a3b8' });
  return pie(top);
}

function riskPie(list) {
  const n = {};
  list.forEach(([, v]) => { const [label, color] = risk(v.g); (n[label] ||= { label, value: 0, color }).value += 1; });
  return pie(Object.values(n));
}

// ------------------------------------------------------------------
// the two reports
// ------------------------------------------------------------------
function analyticsCharts(rows) {
  const periods = byPeriod(rows);
  return box('Revenue trend: all periods (summary)', lineChart(periods), true) +
    box('Forecast vs actual for each period', periodBars(periods)) +
    box('Tax gap share by barangay', gapPie(byBarangay(rows)));
}

function districtCharts(rows) {
  const list = byBarangay(rows);
  return box('Forecast vs actual for each barangay', barangayBars(list), true) +
    box('Barangays by risk level', riskPie(list));
}

function analyticsHtml(rows) {
  const periods = byPeriod(rows);
  return `<div class="rep-charts">${analyticsCharts(rows)}</div>` +
    `<table><thead><tr><th>Period</th><th>Forecasted</th><th>Collected</th><th>Tax gap</th></tr></thead><tbody>${
      periods.map(([k, v]) => `<tr><td><b>${esc(k)}</b></td><td>${peso(v.f)}</td><td>${peso(v.c)}</td><td>${peso(v.g)}</td></tr>`).join('')
    }</tbody></table>`;
}

function districtsHtml(rows) {
  return `<div class="rep-charts">${districtCharts(rows)}</div>` +
    `<table><thead><tr><th>Barangay</th><th>Records</th><th>Forecasted</th><th>Collected</th><th>Tax gap</th><th>Performance</th><th>Risk</th></tr></thead><tbody>${
      byBarangay(rows).map(([k, v]) => {
        const [label, color] = risk(v.g);
        const perf = v.p.length ? `${Math.round(v.p.reduce((s, x) => s + x, 0) / v.p.length)}%` : 'N/A';
        return `<tr><td><b>${esc(k)}</b></td><td>${v.n}</td><td>${peso(v.f)}</td><td>${peso(v.c)}</td><td>${peso(v.g)}</td><td>${perf}</td>
          <td style="color:${color};font-weight:700">${label}</td></tr>`;
      }).join('')
    }</tbody></table>`;
}

// ------------------------------------------------------------------
// field inspection list: businesses with the biggest tax gap
// ------------------------------------------------------------------
const INSPECTION_CSS = `
  .brgy{font-size:14px;margin:22px 0 6px;padding-bottom:4px;border-bottom:2px solid #0f172a;break-after:avoid}
  .brgy span{font-weight:400;color:#64748b;font-size:12px}
  td.box{width:22px;text-align:center} td.box i{display:inline-block;width:12px;height:12px;border:1.5px solid #334155;border-radius:2px}
  td.notes{width:28%} tr{break-inside:avoid}
  .sign{display:flex;gap:40px;margin-top:36px;font-size:12px} .sign div{flex:1;border-top:1px solid #334155;padding-top:4px}`;

function inspectionRows(rows, limit) {
  const list = rows.filter((r) => gapOf(r) > 0).sort((a, b) => gapOf(b) - gapOf(a));
  return limit === 'ALL' ? list : list.slice(0, Number(limit));
}

function inspectionHtml(list) {
  const groups = {};
  list.forEach((r) => {
    const k = String(r.barangay || 'UNKNOWN').toUpperCase();
    (groups[k] ||= []).push(r);
  });
  const ordered = Object.entries(groups).sort(
    ([, a], [, b]) => b.reduce((t, r) => t + gapOf(r), 0) - a.reduce((t, r) => t + gapOf(r), 0)
  );
  let n = 0;
  return `<style>${INSPECTION_CSS}</style>
    <div class="sub">Businesses with the largest tax gap first, grouped by barangay. Tick each one after the visit and note what was found.</div>
    ${ordered.map(([brgy, items]) => `
      <div class="brgy">${esc(brgy)} <span>· ${items.length} business${items.length === 1 ? '' : 'es'} · ${peso(items.reduce((t, r) => t + gapOf(r), 0))} total gap</span></div>
      <table><thead><tr><th>#</th><th>Business ID</th><th>Category</th><th>Size</th><th>Period</th><th>Expected</th><th>Paid</th><th>Tax gap</th><th>Visited</th><th>Notes</th></tr></thead><tbody>
      ${items.map((r) => `<tr><td>${++n}</td><td><b>${esc(r.business_id)}</b></td><td>${esc(r.business_category)}</td><td>${esc(r.business_size)}</td>
        <td>${esc(r.quarter)} ${esc(r.year)}</td><td>${peso(forecastOf(r))}</td><td>${peso(collectedOf(r))}</td>
        <td style="color:#dc2626;font-weight:700">${peso(gapOf(r))}</td><td class="box"><i></i></td><td class="notes"></td></tr>`).join('')}
      </tbody></table>`).join('')}
    <div class="sign"><div>Inspected by</div><div>Date</div><div>Reviewed by</div></div>`;
}

// ------------------------------------------------------------------
// spreadsheet exports
// ------------------------------------------------------------------
const RECORD_HEADERS = ['Business ID', 'Barangay', 'Business Size', 'Business Category', 'Year', 'Quarter',
  'Forecasted Revenue', 'Tax Due', 'Actual Collected', 'Tax Gap', 'Tax Gap %', 'Performance Score'];
const recordRow = (r) => [r.business_id, r.barangay, r.business_size, r.business_category, r.year, r.quarter,
  forecastOf(r), dueOf(r), collectedOf(r), gapOf(r), Number(r.tax_gap_percentage ?? 0), Number(r.performance_score ?? 0)];

function bySize(rows) {
  const g = {};
  rows.forEach((r) => {
    const k = String(r.business_size || 'UNKNOWN').toUpperCase();
    (g[k] ||= { n: 0, f: 0, d: 0, c: 0, g: 0 });
    g[k].n += 1; g[k].f += forecastOf(r); g[k].d += dueOf(r); g[k].c += collectedOf(r); g[k].g += gapOf(r);
  });
  return Object.entries(g).sort(([, a], [, b]) => b.g - a.g);
}

// collection rate = collected / tax due (assessment), as in the paper
const rate = (c, f) => (f > 0 ? Math.round((c / f) * 1000) / 10 : '');

function excelSheets(rows) {
  return [
    {
      name: 'By Period',
      headers: ['Period', 'Forecasted Revenue', 'Tax Due', 'Actual Collected', 'Tax Gap', 'Collection Rate %'],
      rows: byPeriod(rows).map(([k, v]) => [k, v.f, v.d, v.c, v.g, rate(v.c, v.d)]),
      numeric: [1, 2, 3, 4, 5],
    },
    {
      name: 'By Barangay',
      headers: ['Barangay', 'Records', 'Forecasted Revenue', 'Tax Due', 'Actual Collected', 'Tax Gap', 'Collection Rate %', 'Risk'],
      rows: byBarangay(rows).map(([k, v]) => [k, v.n, v.f, v.d, v.c, v.g, rate(v.c, v.d), risk(v.g)[0]]),
      numeric: [2, 3, 4, 5, 6],
    },
    {
      name: 'By Business Size',
      headers: ['Business Size', 'Records', 'Forecasted Revenue', 'Tax Due', 'Actual Collected', 'Tax Gap', 'Collection Rate %'],
      rows: bySize(rows).map(([k, v]) => [k, v.n, v.f, v.d, v.c, v.g, rate(v.c, v.d)]),
      numeric: [2, 3, 4, 5, 6],
    },
    { name: 'Prediction Records', headers: RECORD_HEADERS, rows: rows.map(recordRow), numeric: [6, 7, 8, 9, 10, 11] },
  ];
}

// ------------------------------------------------------------------
// page
// ------------------------------------------------------------------
export default function ResultExportPage() {
  const { toast } = useFeedback();
  const { rows: data, loading, error } = usePredictions();
  const { year, quarter, setYear, setQuarter } = usePeriod();
  const [inspectionLimit, setInspectionLimit] = useState('50');

  const years = useMemo(() => yearsOf(data), [data]);
  const rows = useMemo(() => data.filter((r) => matchesPeriod(r, year, quarter)), [data, year, quarter]);

  const filterLabel = `Year: ${year === 'ALL' ? 'All' : year} · Quarter: ${quarter === 'ALL' ? 'All' : quarter}`;
  const fileTag = `${year === 'ALL' ? 'AllYears' : year}${quarter === 'ALL' ? '' : `_${quarter}`}`;
  const ready = !loading && rows.length > 0;

  const runExport = (title, list, html) => {
    if (printReport(title, filterLabel, list, html) === false) {
      toast.error('Your browser blocked the report window. Allow pop-ups for this site, then try again.');
    }
  };

  const DOCUMENTS = [
    {
      title: 'Analytics_Graphs.pdf',
      format: 'PDF',
      description: 'Line, bar and pie graphs: forecast vs actual and tax gap.',
      icon: FileText,
      tone: 'var(--tp-accent-text)',
      onExport: () => runExport('Analytics Graphs', rows, analyticsHtml(rows)),
    },
    {
      title: 'Districts_Table.pdf',
      format: 'PDF',
      description: 'Bar and pie graphs plus the district compliance and risk table.',
      icon: FileText,
      tone: 'var(--tp-accent-text)',
      onExport: () => runExport('Districts Table', rows, districtsHtml(rows)),
    },
    FEATURES.fieldInspections && {
      title: 'Field_Inspection_List.pdf',
      format: 'PDF',
      description: (
        <>
          Printable checklist of businesses with the largest tax gap, grouped by barangay, with space for notes.{' '}
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
            Include
            <select
              value={inspectionLimit}
              onChange={(e) => setInspectionLimit(e.target.value)}
              style={{ width: 'auto', padding: '3px 6px', fontSize: 12 }}
            >
              <option value="25">top 25</option>
              <option value="50">top 50</option>
              <option value="100">top 100</option>
              <option value="ALL">all with a gap</option>
            </select>
          </label>
        </>
      ),
      icon: ClipboardList,
      tone: 'var(--tp-danger-text)',
      onExport: () => {
        const list = inspectionRows(rows, inspectionLimit);
        if (list.length === 0) {
          toast.info('No business has a tax gap for this selection, so there is nothing to inspect.');
          return;
        }
        runExport('Field Inspection List', list, inspectionHtml(list));
      },
    },
    {
      title: `TaxPredict_Report_${fileTag}.xlsx`,
      format: 'Excel',
      description: 'Workbook with sheets by period, barangay and business size, plus every prediction record.',
      icon: FileSpreadsheet,
      tone: 'var(--tp-success-text)',
      onExport: () => {
        downloadExcel(`TaxPredict_Report_${fileTag}.xlsx`, excelSheets(rows));
        toast.success('Excel workbook downloaded.');
      },
    },
    {
      title: `Prediction_Records_${fileTag}.csv`,
      format: 'CSV',
      description: 'Every prediction record as plain comma-separated values, for any spreadsheet or database.',
      icon: Table2,
      tone: 'var(--tp-success-text)',
      onExport: () => {
        downloadCsv(`Prediction_Records_${fileTag}.csv`, RECORD_HEADERS, rows.map(recordRow));
        toast.success('CSV file downloaded.');
      },
    },
  ].filter(Boolean);

  return (
    <div className="card" style={{ padding: 24 }}>
      <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--tp-text)' }}>Reports &amp; Export Center</div>
      <div style={{ fontSize: 13, color: 'var(--tp-muted)', marginTop: 4, marginBottom: 20 }}>
        Download printable reports (PDF) or the figures themselves (Excel, CSV) for the selected period.
      </div>

      <PeriodFilter
        years={years}
        year={year}
        quarter={quarter}
        onYear={setYear}
        onQuarter={setQuarter}
        disabled={loading}
        style={{ padding: 16, background: 'var(--tp-surface-2)', border: '1px solid var(--tp-border)', borderRadius: 10 }}
      >
        {!loading && (
          <>
            <b style={{ color: 'var(--tp-text)' }}>{rows.length.toLocaleString()}</b> prediction records match
          </>
        )}
      </PeriodFilter>

      {error && <InlineAlert type="error" style={{ marginBottom: 12 }}>{error}</InlineAlert>}
      {!loading && !error && rows.length === 0 && (
        <InlineAlert type="info" style={{ marginBottom: 12 }}>
          No predictions for this selection. Choose another year or quarter, or generate predictions on the Data
          Ingestion page first.
        </InlineAlert>
      )}

      {loading ? (
        <SkeletonTable rows={5} />
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table className="tp-doc-table">
            <thead>
              <tr>
                <th>Document</th>
                <th>Format</th>
                <th>Covers</th>
                <th>Description</th>
                <th style={{ textAlign: 'right' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {DOCUMENTS.map((doc) => {
                const Icon = doc.icon;
                return (
                  <tr key={doc.format + doc.title}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <Icon size={17} color={doc.tone} aria-hidden="true" />
                        <span style={{ fontWeight: 600, color: 'var(--tp-text)' }}>{doc.title}</span>
                      </div>
                    </td>
                    <td>
                      <span className={`badge ${doc.format === 'PDF' ? 'badge-blue' : 'badge-green'}`}>{doc.format}</span>
                    </td>
                    <td className="tp-doc-covers" style={{ color: 'var(--tp-muted)', whiteSpace: 'nowrap' }}>{filterLabel}</td>
                    <td className="tp-doc-desc" style={{ color: 'var(--tp-text-2)', maxWidth: 360 }}>{doc.description}</td>
                    <td className="tp-doc-action" style={{ textAlign: 'right' }}>
                      <button className="btn-primary" onClick={doc.onExport} disabled={!ready}>
                        <Download size={13} /> {doc.format === 'PDF' ? 'Print / Save PDF' : 'Download'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
