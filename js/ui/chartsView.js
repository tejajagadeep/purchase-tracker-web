import { formatCurrency, getMonthName } from '../formatters.js';
import {
  getItemActualTotal,
  getItemPlannedTotal,
  getItemPurchasedQuantity,
} from '../models.js';
import { store } from '../store.js';
import { bindAppShellEvents, renderAppShell } from './components.js';
import { categoryIconSvg, escapeHtml, iconSvg } from './icons.js';

const CHART_PALETTE = [
  '#2e7d32', // forest green
  '#1565c0', // deep blue
  '#ef6c00', // amber orange
  '#8e24aa', // plum purple
  '#00838f', // teal
  '#d81b60', // berry rose
  '#546e7a', // slate (Other)
];

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatCompactAxis(val) {
  const n = Number(val) || 0;
  if (n >= 10000000) return `${(n / 10000000).toFixed(1).replace(/\.0$/, '')}Cr`;
  if (n >= 100000) return `${(n / 100000).toFixed(1).replace(/\.0$/, '')}L`;
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(Math.round(n));
}

export function renderChartsView(container, { navigate }) {
  const nowYear = new Date().getFullYear();
  let selectedYear = nowYear;
  let selectedGroupId = 'ALL';
  let selectedSubGroupId = 'ALL';
  let selectedMonthIdx = new Date().getMonth();
  let selectedCatIndex = -1;
  let selectedScatterIdx = -1;

  function buildScopeItems() {
    const regularGroups = store.getRegularGroups();
    const regularIds = new Set(regularGroups.map((g) => g.id));
    if (selectedGroupId !== 'ALL' && !regularIds.has(selectedGroupId)) {
      selectedGroupId = 'ALL';
      selectedSubGroupId = 'ALL';
    }

    const singleGroup = regularGroups.length === 1 ? regularGroups[0] : null;
    const focusedGroupId = selectedGroupId !== 'ALL' ? selectedGroupId : singleGroup?.id || null;
    const subGroups = focusedGroupId ? store.getSubGroupsForGroup(focusedGroupId) : [];
    if (selectedSubGroupId !== 'ALL' && !subGroups.some((sg) => sg.id === selectedSubGroupId)) {
      selectedSubGroupId = 'ALL';
    }

    const filterGroupId = selectedGroupId !== 'ALL' ? selectedGroupId : null;
    const filterSubGroupId = selectedSubGroupId !== 'ALL' ? selectedSubGroupId : null;

    let items = store.items.filter((i) => regularIds.has(i.groupId));
    if (filterGroupId) {
      items = items.filter((i) => i.groupId === filterGroupId);
    }
    if (filterSubGroupId) {
      items = items.filter((i) => i.subGroupId === filterSubGroupId);
    }

    const activeGroupObj = focusedGroupId ? regularGroups.find((g) => g.id === focusedGroupId) : null;
    const activeSubObj = filterSubGroupId ? subGroups.find((sg) => sg.id === filterSubGroupId) : null;
    const scopeLabel = activeSubObj
      ? activeSubObj.name
      : selectedGroupId !== 'ALL' && activeGroupObj
      ? activeGroupObj.name
      : singleGroup
      ? singleGroup.name
      : 'All Groups';

    return {
      regularGroups,
      singleGroup,
      focusedGroupId,
      subGroups,
      filterGroupId,
      filterSubGroupId,
      scopeLabel,
      items,
    };
  }

  function buildMonthlyComboSvg(yearly) {
    const w = 640;
    const h = 240;
    const padL = 48;
    const padR = 16;
    const padT = 22;
    const padB = 34;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const maxMonthSpent = Math.max(...yearly.monthly.map((m) => m.spent), 1);
    const maxCum = Math.max(yearly.totalSpent, 1);
    const stepX = plotW / 12;
    const barW = Math.min(28, stepX * 0.56);

    const gridLines = [0, 0.5, 1].map((ratio) => {
      const y = padT + plotH - ratio * plotH;
      const val = maxMonthSpent * ratio;
      return `
        <line x1="${padL}" y1="${y.toFixed(1)}" x2="${w - padR}" y2="${y.toFixed(1)}" stroke="var(--md-outline-variant)" stroke-dasharray="3 4" stroke-width="1" />
        <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="10.5" fill="var(--md-outline)" font-weight="600">${escapeHtml(formatCompactAxis(val))}</text>
      `;
    }).join('');

    const cumPoints = [];
    const bars = yearly.monthly.map((m, idx) => {
      const cx = padL + stepX * idx + stepX / 2;
      const barH = yearly.totalSpent > 0 ? Math.max(m.spent > 0 ? 4 : 0, (m.spent / maxMonthSpent) * plotH) : 0;
      const x = cx - barW / 2;
      const y = padT + plotH - barH;
      const isSelected = idx === selectedMonthIdx;

      const cumY = padT + plotH - (m.cumulativeSpent / maxCum) * plotH;
      cumPoints.push(`${cx.toFixed(1)},${cumY.toFixed(1)}`);

      return `
        <g class="chart-bar-hit" data-month="${idx}" style="cursor:pointer;">
          <rect x="${(cx - stepX / 2).toFixed(1)}" y="${padT}" width="${stepX.toFixed(1)}" height="${plotH + 22}" fill="transparent" />
          <rect
            x="${x.toFixed(1)}"
            y="${y.toFixed(1)}"
            width="${barW.toFixed(1)}"
            height="${barH.toFixed(1)}"
            rx="6"
            fill="${isSelected ? 'var(--md-primary)' : 'var(--md-green-border)'}"
            opacity="${isSelected ? '1' : '0.78'}"
          />
          <text
            x="${cx.toFixed(1)}"
            y="${h - 10}"
            text-anchor="middle"
            font-size="11"
            font-weight="${isSelected ? '800' : '600'}"
            fill="${isSelected ? 'var(--md-primary)' : 'var(--md-on-surface-variant)'}"
          >${SHORT_MONTHS[idx]}</text>
        </g>
      `;
    }).join('');

    const trendLine =
      yearly.totalSpent > 0
        ? `
          <polyline
            fill="none"
            stroke="#ef6c00"
            stroke-width="2.25"
            stroke-linecap="round"
            stroke-linejoin="round"
            points="${cumPoints.join(' ')}"
            pointer-events="none"
          />
          ${cumPoints
            .map((pt, idx) => {
              const [cx, cy] = pt.split(',');
              const isSel = idx === selectedMonthIdx;
              return `<circle cx="${cx}" cy="${cy}" r="${isSel ? 4.5 : 2.6}" fill="${isSel ? '#ef6c00' : 'var(--md-surface-card)'}" stroke="#ef6c00" stroke-width="2" pointer-events="none" />`;
            })
            .join('')}
        `
        : '';

    return `
      <svg class="chart-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Monthly spending bar chart and cumulative yearly trend line">
        ${gridLines}
        ${bars}
        ${trendLine}
      </svg>
    `;
  }

  function buildDonutSvg(slices, totalSpent) {
    const size = 210;
    const cx = size / 2;
    const cy = size / 2;
    const r = 74;
    const circumference = 2 * Math.PI * r;

    if (totalSpent <= 0 || slices.length === 0) {
      return `
        <svg viewBox="0 0 ${size} ${size}" class="donut-svg" role="img" aria-label="Empty category spending donut chart">
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--md-surface-variant)" stroke-width="24" />
          <text x="${cx}" y="${cy + 4}" text-anchor="middle" font-size="13" font-weight="700" fill="var(--md-outline)">No Spend Yet</text>
        </svg>
      `;
    }

    let accRatio = 0;
    const arcs = slices
      .map((s, idx) => {
        const ratio = s.spent / totalSpent;
        const dashLen = ratio * circumference;
        const gap = slices.length > 1 ? Math.min(2.5, dashLen * 0.2) : 0;
        const offset = -accRatio * circumference;
        accRatio += ratio;
        const isActive = selectedCatIndex === idx;
        return `
          <circle
            class="donut-slice-hit"
            data-cat-idx="${idx}"
            cx="${cx}"
            cy="${cy}"
            r="${r}"
            fill="none"
            stroke="${s.color}"
            stroke-width="${isActive ? 29 : 24}"
            stroke-dasharray="${Math.max(0, dashLen - gap).toFixed(2)} ${circumference.toFixed(2)}"
            stroke-dashoffset="${offset.toFixed(2)}"
            transform="rotate(-90 ${cx} ${cy})"
            style="cursor:pointer; transition:stroke-width 0.16s ease;"
          />
        `;
      })
      .join('');

    const activeSlice = selectedCatIndex >= 0 && slices[selectedCatIndex] ? slices[selectedCatIndex] : null;
    const centerTop = activeSlice
      ? `${Math.round((activeSlice.spent / totalSpent) * 100)}% share`
      : `${selectedYear} Total`;
    const centerVal = formatCurrency(activeSlice ? activeSlice.spent : totalSpent);

    return `
      <svg viewBox="0 0 ${size} ${size}" class="donut-svg" role="img" aria-label="Category spending donut chart">
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--md-surface-variant)" stroke-width="24" />
        ${arcs}
        <text x="${cx}" y="${cy - 8}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--md-outline)">${escapeHtml(centerTop)}</text>
        <text x="${cx}" y="${cy + 14}" text-anchor="middle" font-size="16" font-weight="800" fill="var(--md-on-surface)">${escapeHtml(centerVal)}</text>
      </svg>
    `;
  }

  function buildScatterSvg(scatterPoints) {
    const w = 560;
    const h = 250;
    const padL = 52;
    const padR = 20;
    const padT = 18;
    const padB = 34;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const maxCoord = Math.max(
      ...scatterPoints.flatMap((p) => [p.planned, p.actual]),
      100
    );

    const gridTicks = [0, 0.5, 1]
      .map((t) => {
        const y = padT + plotH - t * plotH;
        const x = padL + t * plotW;
        const v = maxCoord * t;
        return `
          <line x1="${padL}" y1="${y.toFixed(1)}" x2="${w - padR}" y2="${y.toFixed(1)}" stroke="var(--md-outline-variant)" stroke-dasharray="3 4" stroke-width="1" />
          <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="var(--md-outline)" font-weight="600">${escapeHtml(formatCompactAxis(v))}</text>
          <text x="${x.toFixed(1)}" y="${h - 12}" text-anchor="middle" font-size="10" fill="var(--md-outline)" font-weight="600">${escapeHtml(formatCompactAxis(v))}</text>
        `;
      })
      .join('');

    const diag = `
      <line x1="${padL}" y1="${padT + plotH}" x2="${padL + plotW}" y2="${padT}" stroke="var(--md-primary)" stroke-dasharray="5 5" stroke-width="1.5" opacity="0.7" />
      <text x="${padL + plotW - 6}" y="${padT + 14}" text-anchor="end" font-size="10" font-weight="700" fill="var(--md-primary)">Actual = Planned</text>
    `;

    const dots = scatterPoints
      .map((pt, idx) => {
        const x = padL + (pt.planned / maxCoord) * plotW;
        const y = padT + plotH - (pt.actual / maxCoord) * plotH;
        const diff = pt.planned - pt.actual;
        const fill =
          diff > 0.01 ? '#2e7d32' : diff < -0.01 ? '#d81b60' : '#1565c0';
        const isSel = idx === selectedScatterIdx;
        return `
          <g class="scatter-dot-hit" data-scatter-idx="${idx}" style="cursor:pointer;">
            <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="13" fill="transparent" />
            <circle
              cx="${x.toFixed(1)}"
              cy="${y.toFixed(1)}"
              r="${isSel ? 8 : 5.5}"
              fill="${fill}"
              stroke="var(--md-surface-card)"
              stroke-width="2"
              opacity="${isSel ? 1 : 0.88}"
            />
          </g>
        `;
      })
      .join('');

    return `
      <svg class="chart-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Planned versus actual price variance scatter plot">
        ${gridTicks}
        ${diag}
        <text x="${padL + plotW / 2}" y="${h - 1}" text-anchor="middle" font-size="10" fill="var(--md-outline)" font-weight="700">Planned Cost →</text>
        ${dots}
      </svg>
    `;
  }

  function buildFlowDiagramSvg({ planned, spent, remaining, saved, topCats }) {
    const w = 640;
    const h = 230;
    const totalFlow = Math.max(planned, spent, 1);

    const col1X = 14;
    const col2X = 228;
    const col3X = 456;
    const nodeW = 168;

    const spentRatio = Math.min(1, spent / totalFlow);
    const remRatio = Math.min(1, Math.max(0, remaining) / totalFlow);
    const savedRatio = Math.min(1, Math.abs(saved) / totalFlow);

    const ribbon = (x1, y1, x2, y2, thickness, color, opacity = 0.24) => {
      const mx = (x1 + x2) / 2;
      return `<path d="M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}" fill="none" stroke="${color}" stroke-width="${Math.max(3, thickness)}" stroke-opacity="${opacity}" stroke-linecap="round" />`;
    };

    const drawNode = (x, y, nh, title, amount, accent, sub = '') => `
      <g>
        <rect x="${x}" y="${y}" width="${nodeW}" height="${nh}" rx="12" fill="var(--md-surface)" stroke="${accent}" stroke-width="1.5" />
        <rect x="${x}" y="${y}" width="6" height="${nh}" rx="3" fill="${accent}" />
        <text x="${x + 14}" y="${y + 19}" font-size="11" font-weight="700" fill="var(--md-outline)">${escapeHtml(title)}</text>
        <text x="${x + 14}" y="${y + 38}" font-size="14" font-weight="800" fill="var(--md-on-surface)">${escapeHtml(amount)}</text>
        ${sub ? `<text x="${x + 14}" y="${y + 52}" font-size="10" font-weight="600" fill="${accent}">${escapeHtml(sub)}</text>` : ''}
      </g>
    `;

    const c1Right = col1X + nodeW;
    const c2Right = col2X + nodeW;

    const leftY = 58;
    const leftH = 114;
    const leftMid = leftY + leftH / 2;

    const midSpentY = 18;
    const midRemY = 86;
    const midSaveY = 154;

    const catNodes = topCats.slice(0, 3);
    const catBaseY = 18;
    const catStep = 70;

    return `
      <svg class="chart-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Budget allocation flow diagram">
        ${ribbon(c1Right, leftMid - 20, col2X, midSpentY + 28, Math.max(4, spentRatio * 26), '#2e7d32', 0.26)}
        ${ribbon(c1Right, leftMid, col2X, midRemY + 28, Math.max(4, remRatio * 26), '#1565c0', 0.22)}
        ${ribbon(c1Right, leftMid + 20, col2X, midSaveY + 28, Math.max(3, savedRatio * 22), saved >= 0 ? '#00838f' : '#d81b60', 0.24)}
        ${catNodes
          .map((cat, idx) => {
            const cy = catBaseY + idx * catStep + 26;
            const share = spent > 0 ? cat.spent / spent : 0;
            return ribbon(c2Right, midSpentY + 28, col3X, cy, Math.max(3, share * 22), CHART_PALETTE[idx], 0.26);
          })
          .join('')}

        ${drawNode(col1X, leftY, leftH, 'Planned Scope', formatCurrency(planned), '#455a64', `${Math.round((spent / totalFlow) * 100)}% realized`)}
        ${drawNode(col2X, midSpentY, 56, 'Actual Paid', formatCurrency(spent), '#2e7d32')}
        ${drawNode(col2X, midRemY, 56, 'Planned Left', formatCurrency(remaining), '#1565c0')}
        ${drawNode(col2X, midSaveY, 56, saved >= 0 ? 'Net Saved' : 'Over Planned', formatCurrency(Math.abs(saved)), saved >= 0 ? '#00838f' : '#d81b60')}

        ${catNodes.length > 0
          ? catNodes
              .map((cat, idx) => {
                const cy = catBaseY + idx * catStep;
                const shortCat = cat.category.length > 17 ? `${cat.category.slice(0, 15)}..` : cat.category;
                const pct = spent > 0 ? Math.round((cat.spent / spent) * 100) : 0;
                return drawNode(col3X, cy, 54, shortCat, formatCurrency(cat.spent), CHART_PALETTE[idx], `${pct}% of paid`);
              })
              .join('')
          : drawNode(col3X, 82, 58, 'Top Categories', formatCurrency(0), '#546e7a', 'Buy items to flow')}
      </svg>
    `;
  }

  function paint() {
    const {
      regularGroups,
      focusedGroupId,
      subGroups,
      filterGroupId,
      filterSubGroupId,
      scopeLabel,
      items,
    } = buildScopeItems();

    const years = store.getAvailableExpenseYears({
      groupId: filterGroupId,
      subGroupId: filterSubGroupId,
    });
    if (!years.includes(selectedYear)) {
      selectedYear = years[0] || nowYear;
    }

    const yearly = store.getYearlyExpenseStats(selectedYear, {
      groupId: filterGroupId,
      subGroupId: filterSubGroupId,
    });

    // Scope Planned/Actual/Savings & Category breakdown for Scatter + Flow + Group Budget charts
    let scopePlanned = 0;
    let scopeSpent = 0;
    let scopeRemainingPlanned = 0;
    const scopeCatMap = new Map();
    const scatterPoints = [];

    for (const item of items) {
      const planned = getItemPlannedTotal(item);
      const actual = getItemActualTotal(item);
      const boughtQty = getItemPurchasedQuantity(item);
      scopePlanned += planned;
      scopeSpent += actual;
      if (boughtQty < item.quantity) {
        scopeRemainingPlanned += Math.max(0, (item.quantity - boughtQty) * item.plannedPrice);
      }

      if (actual > 0) {
        const cat = item.category || 'Other';
        const prev = scopeCatMap.get(cat) || { category: cat, spent: 0, count: 0 };
        prev.spent += actual;
        prev.count += boughtQty;
        scopeCatMap.set(cat, prev);

        const plannedForBought = boughtQty > 0 ? boughtQty * item.plannedPrice : planned;
        scatterPoints.push({
          name: item.name,
          category: cat,
          planned: plannedForBought,
          actual,
        });
      }
    }

    const scopeSaved = scopePlanned - scopeSpent - scopeRemainingPlanned;

    // Donut prefers selected year's category spend (falls back cleanly to yearly)
    const rawCats = yearly.categoryTotals;
    const donutSlices = [];
    rawCats.slice(0, 6).forEach((c, idx) => {
      donutSlices.push({ ...c, color: CHART_PALETTE[idx % 6] });
    });
    if (rawCats.length > 6) {
      const rest = rawCats.slice(6).reduce(
        (acc, c) => ({ category: 'Other Categories', spent: acc.spent + c.spent, count: acc.count + c.count }),
        { category: 'Other Categories', spent: 0, count: 0 }
      );
      donutSlices.push({ ...rest, color: CHART_PALETTE[6] });
    }
    if (selectedCatIndex >= donutSlices.length) {
      selectedCatIndex = -1;
    }
    if (selectedScatterIdx >= scatterPoints.length) {
      selectedScatterIdx = -1;
    }

    const scopeFlowCats = Array.from(scopeCatMap.values()).sort((a, b) => b.spent - a.spent);

    const showSubGroupBars = Boolean(focusedGroupId && subGroups.length > 0);
    const budgetTitle = showSubGroupBars ? 'Sub-Group Budget vs. Spent' : 'Group Budget vs. Spent';
    const budgetSub = showSubGroupBars
      ? 'Tap a sub-group bar to filter all charts & totals'
      : regularGroups.length > 1
      ? 'Tap a group bar to filter all charts & totals'
      : 'Actual spend progress against group target';

    const budgetRows = showSubGroupBars
      ? subGroups.map((sg) => {
          const metrics = store.computeFinancialMetrics({
            groupId: focusedGroupId,
            subGroupId: sg.id,
          });
          const budget = metrics.effectiveGroupBudget > 0 ? metrics.effectiveGroupBudget : metrics.itemsPlannedTotal;
          const pct = budget > 0 ? Math.round((metrics.totalActualSpent / budget) * 100) : 0;
          return {
            kind: 'subgroup',
            id: sg.id,
            name: sg.name,
            budget,
            spent: metrics.totalActualSpent,
            pct,
            over: budget > 0 && metrics.totalActualSpent > budget,
            active: selectedSubGroupId === sg.id,
            clickable: true,
          };
        })
      : regularGroups.map((g) => {
          const metrics = store.computeFinancialMetrics({ groupId: g.id });
          const budget = metrics.effectiveGroupBudget > 0 ? metrics.effectiveGroupBudget : metrics.itemsPlannedTotal;
          const pct = budget > 0 ? Math.round((metrics.totalActualSpent / budget) * 100) : 0;
          return {
            kind: 'group',
            id: g.id,
            name: g.name,
            budget,
            spent: metrics.totalActualSpent,
            pct,
            over: budget > 0 && metrics.totalActualSpent > budget,
            active: selectedGroupId === g.id,
            clickable: regularGroups.length > 1,
          };
        });

    const maxDowSpent = Math.max(...yearly.dayOfWeek.map((d) => d.spent), 1);
    const activeMonth = yearly.monthly[selectedMonthIdx] || yearly.monthly[0];
    const activeScatter = selectedScatterIdx >= 0 ? scatterPoints[selectedScatterIdx] : null;

    const headerActionsHtml = `
      <button type="button" id="charts-cats-btn" class="icon-btn" title="Manage Categories">
        ${iconSvg('category_outlined', 20)}
      </button>
    `;

    const bodyHtml = `
      <div class="charts-page">
        <!-- Year Switcher + Annual Hero Card -->
        <section class="charts-hero card">
          <div class="charts-hero-top">
            <div>
              <div class="charts-kicker">${iconSvg('insights', 15)} <span>${selectedYear === nowYear ? 'Year-to-Date Expense Overview' : 'Annual Expense Overview'}</span></div>
              <div class="charts-hero-amount tabular-nums">${escapeHtml(formatCurrency(yearly.totalSpent))}</div>
              <div class="muted" style="font-size:12.5px; margin-top:2px;">
                ${selectedYear === nowYear ? `Year-to-Date Expenses (${selectedYear})` : `Total Yearly Expenses in <strong>${selectedYear}</strong>`} &bull; ${yearly.purchasesCount} unit${yearly.purchasesCount === 1 ? '' : 's'} bought
              </div>
            </div>

            <div class="year-pill-group" role="group" aria-label="Select Year">
              <button type="button" id="charts-prev-year" class="icon-btn sm outlined" title="Previous Year">
                ${iconSvg('chevron_left', 18)}
              </button>
              <span class="year-pill-label tabular-nums">${selectedYear}</span>
              <button type="button" id="charts-next-year" class="icon-btn sm outlined" title="Next Year">
                ${iconSvg('chevron_right', 18)}
              </button>
            </div>
          </div>

          <div class="charts-kpi-grid">
            <div class="charts-kpi-box">
              <div class="charts-kpi-label">Active Months</div>
              <div class="charts-kpi-val tabular-nums">${yearly.activeMonths} / 12</div>
            </div>
            <div class="charts-kpi-box">
              <div class="charts-kpi-label">Avg / Active Mo</div>
              <div class="charts-kpi-val tabular-nums">${escapeHtml(formatCurrency(yearly.avgActiveMonthSpent))}</div>
            </div>
            <div class="charts-kpi-box">
              <div class="charts-kpi-label">Peak Month</div>
              <div class="charts-kpi-val tabular-nums">
                ${yearly.peakMonth.spent > 0
                  ? `${escapeHtml(SHORT_MONTHS[yearly.peakMonth.month])} (${escapeHtml(formatCurrency(yearly.peakMonth.spent))})`
                  : '—'}
              </div>
            </div>
            <div class="charts-kpi-box">
              <div class="charts-kpi-label">Active Scope</div>
              <div class="charts-kpi-val" title="${escapeHtml(scopeLabel)}">${escapeHtml(scopeLabel)}</div>
            </div>
          </div>
        </section>

        <!-- Dynamic Group / Sub-Group Scope Filters -->
        ${regularGroups.length > 1 ? `
          <div class="charts-scope-row" role="group" aria-label="Filter charts by group">
            <button type="button" class="chip scope-chip ${selectedGroupId === 'ALL' ? 'selected' : ''}" data-gid="ALL">
              All Groups
            </button>
            ${regularGroups.map((g) => `
              <button type="button" class="chip scope-chip ${selectedGroupId === g.id ? 'selected' : ''}" data-gid="${escapeHtml(g.id)}">
                ${escapeHtml(g.name)}
              </button>
            `).join('')}
          </div>
        ` : ''}

        ${focusedGroupId && subGroups.length > 0 ? `
          <div class="charts-scope-row" role="group" aria-label="Filter charts by sub-group">
            <button type="button" class="chip sub-scope-chip ${selectedSubGroupId === 'ALL' ? 'selected' : ''}" data-sgid="ALL">
              All Sub-Groups
            </button>
            ${subGroups.map((sg) => `
              <button type="button" class="chip sub-scope-chip ${selectedSubGroupId === sg.id ? 'selected' : ''}" data-sgid="${escapeHtml(sg.id)}">
                ${escapeHtml(sg.name)}
              </button>
            `).join('')}
          </div>
        ` : ''}

        <div class="charts-grid">
          <!-- 1. Combo Monthly Bar + Cumulative Yearly Line Plot -->
          <section class="card chart-card chart-span-2">
            <div class="chart-card-header">
              <div>
                <h2 class="chart-title">Monthly Expenses &amp; Cumulative ${selectedYear} Curve</h2>
                <p class="chart-sub">Bars show monthly spend; orange line tracks cumulative ${selectedYear} total</p>
              </div>
              <span class="chart-badge tabular-nums">
                ${escapeHtml(getMonthName(selectedMonthIdx + 1))}: ${escapeHtml(formatCurrency(activeMonth.spent))} (${activeMonth.count}) &bull; YTD: ${escapeHtml(formatCurrency(activeMonth.cumulativeSpent))}
              </span>
            </div>
            <div class="chart-svg-wrap">
              ${buildMonthlyComboSvg(yearly)}
            </div>
          </section>

          <!-- 2. Interactive Category Spend Donut Chart -->
          <section class="card chart-card">
            <div class="chart-card-header">
              <div>
                <h2 class="chart-title">Category Breakdown (${selectedYear})</h2>
                <p class="chart-sub">Tap a slice or row to inspect category share</p>
              </div>
            </div>
            <div class="donut-layout">
              <div class="donut-holder">
                ${buildDonutSvg(donutSlices, yearly.totalSpent)}
              </div>
              <div class="donut-legend">
                ${donutSlices.length === 0
                  ? `<div class="muted" style="font-size:13px; padding:12px 0;">Record purchases in ${selectedYear} to view category shares.</div>`
                  : donutSlices.map((s, idx) => {
                      const pct = yearly.totalSpent > 0 ? Math.round((s.spent / yearly.totalSpent) * 100) : 0;
                      const isSel = selectedCatIndex === idx;
                      return `
                        <button type="button" class="legend-row ${isSel ? 'active' : ''}" data-cat-idx="${idx}">
                          <span class="legend-dot" style="background:${s.color};"></span>
                          <span class="legend-cat-icon">${categoryIconSvg(s.category, store.customIcons, 14)}</span>
                          <span class="legend-name">${escapeHtml(s.category)}</span>
                          <span class="legend-val tabular-nums">${escapeHtml(formatCurrency(s.spent))} <small>(${pct}%)</small></span>
                        </button>
                      `;
                    }).join('')}
              </div>
            </div>
          </section>

          <!-- 3. Planned vs Actual Price Variance Scatter Plot -->
          <section class="card chart-card">
            <div class="chart-card-header">
              <div>
                <h2 class="chart-title">Planned vs. Actual Scatter Plot</h2>
                <p class="chart-sub">Below line = saved (green) &bull; Above = overrun (pink)</p>
              </div>
            </div>
            ${scatterPoints.length === 0
              ? `<div class="muted" style="font-size:13px; padding:24px 0; text-align:center;">No purchased items in selected scope yet.</div>`
              : `
                <div class="chart-svg-wrap">
                  ${buildScatterSvg(scatterPoints)}
                </div>
                <div class="scatter-readout">
                  ${activeScatter
                    ? `<strong>${escapeHtml(activeScatter.name)}</strong> (${escapeHtml(activeScatter.category)}): Planned ${escapeHtml(formatCurrency(activeScatter.planned))} vs. Actual ${escapeHtml(formatCurrency(activeScatter.actual))}`
                    : `Tap any of the ${scatterPoints.length} plotted purchase dot${scatterPoints.length === 1 ? '' : 's'} to inspect price variance.`}
                </div>
              `}
          </section>

          <!-- 4. Budget Allocation Flow Diagram -->
          <section class="card chart-card chart-span-2">
            <div class="chart-card-header">
              <div>
                <h2 class="chart-title">Budget Allocation Flow Diagram</h2>
                <p class="chart-sub">Proportional flow from planned budget to actual spend, remaining items, and top categories</p>
              </div>
            </div>
            <div class="chart-svg-wrap">
              ${buildFlowDiagramSvg({
                planned: scopePlanned,
                spent: scopeSpent,
                remaining: scopeRemainingPlanned,
                saved: scopeSaved,
                topCats: scopeFlowCats,
              })}
            </div>
          </section>

          <!-- 5a. Group / Sub-Group Budget Utilization Comparison -->
          <section class="card chart-card">
            <div class="chart-card-header">
              <div>
                <h2 class="chart-title">${escapeHtml(budgetTitle)}</h2>
                <p class="chart-sub">${escapeHtml(budgetSub)}</p>
              </div>
            </div>
            <div class="group-bars-list">
              ${budgetRows.map((row) => `
                <div
                  class="group-bar-row ${row.clickable ? 'interactive' : ''} ${row.active ? 'active' : ''}"
                  data-bar-kind="${row.kind}"
                  data-bar-id="${escapeHtml(row.id)}"
                  ${row.clickable ? 'role="button" tabindex="0"' : ''}
                >
                  <div class="group-bar-head">
                    <span class="group-bar-name">${escapeHtml(row.name)}</span>
                    <span class="tabular-nums" style="font-size:12px; font-weight:700; color:${row.over ? 'var(--md-error)' : 'var(--md-on-surface)'};">
                      ${escapeHtml(formatCurrency(row.spent))} / ${escapeHtml(formatCurrency(row.budget))} (${row.pct}%)
                    </span>
                  </div>
                  <div class="group-bar-track">
                    <div
                      class="group-bar-fill ${row.over ? 'over' : ''}"
                      style="width:${Math.min(100, Math.max(0, row.pct))}%;"
                    ></div>
                  </div>
                </div>
              `).join('')}
            </div>
          </section>

          <!-- 5b. Day-of-Week Purchase Rhythm -->
          <section class="card chart-card">
            <div class="chart-card-header">
              <div>
                <h2 class="chart-title">Day-of-Week Spend Rhythm (${selectedYear})</h2>
                <p class="chart-sub">Which days of the week expenses occur most</p>
              </div>
            </div>
            <div class="dow-chart">
              ${yearly.dayOfWeek.map((d) => {
                const hPct = yearly.totalSpent > 0 ? Math.max(d.spent > 0 ? 8 : 2, (d.spent / maxDowSpent) * 100) : 2;
                return `
                  <div class="dow-col" title="${d.label}: ${escapeHtml(formatCurrency(d.spent))} (${d.count} bought)">
                    <div class="dow-amt tabular-nums">${d.spent > 0 ? escapeHtml(formatCompactAxis(d.spent)) : ''}</div>
                    <div class="dow-bar-wrap">
                      <div class="dow-bar ${d.spent > 0 ? 'active' : ''}" style="height:${hPct.toFixed(1)}%;"></div>
                    </div>
                    <div class="dow-lbl">${d.label}</div>
                  </div>
                `;
              }).join('')}
            </div>
          </section>
        </div>
      </div>
    `;

    container.innerHTML = renderAppShell({
      activeRoute: 'charts',
      title: 'Charts & Analytics',
      showBack: true,
      backBtnId: 'charts-back-btn',
      headerActionsHtml,
      bodyHtml,
    });

    bindAppShellEvents(container, { navigate });

    container.querySelector('#charts-cats-btn')?.addEventListener('click', () => navigate('categories'));
    container.querySelector('#charts-prev-year')?.addEventListener('click', () => {
      selectedYear -= 1;
      selectedCatIndex = -1;
      paint();
    });
    container.querySelector('#charts-next-year')?.addEventListener('click', () => {
      selectedYear += 1;
      selectedCatIndex = -1;
      paint();
    });

    container.querySelectorAll('.scope-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedGroupId = btn.dataset.gid;
        selectedSubGroupId = 'ALL';
        selectedCatIndex = -1;
        selectedScatterIdx = -1;
        paint();
      });
    });

    container.querySelectorAll('.sub-scope-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedSubGroupId = btn.dataset.sgid;
        selectedCatIndex = -1;
        selectedScatterIdx = -1;
        paint();
      });
    });

    container.querySelectorAll('.group-bar-row.interactive').forEach((row) => {
      const toggleRow = () => {
        const { barKind, barId } = row.dataset;
        if (barKind === 'subgroup') {
          selectedSubGroupId = selectedSubGroupId === barId ? 'ALL' : barId;
        } else if (barKind === 'group') {
          selectedGroupId = selectedGroupId === barId ? 'ALL' : barId;
          selectedSubGroupId = 'ALL';
        }
        selectedCatIndex = -1;
        selectedScatterIdx = -1;
        paint();
      };
      row.addEventListener('click', toggleRow);
      row.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggleRow();
        }
      });
    });

    container.querySelectorAll('.chart-bar-hit').forEach((el) => {
      el.addEventListener('click', () => {
        selectedMonthIdx = Number(el.dataset.month);
        paint();
      });
    });

    container.querySelectorAll('.donut-slice-hit, .legend-row').forEach((el) => {
      el.addEventListener('click', () => {
        const idx = Number(el.dataset.catIdx);
        selectedCatIndex = selectedCatIndex === idx ? -1 : idx;
        paint();
      });
    });

    container.querySelectorAll('.scatter-dot-hit').forEach((el) => {
      el.addEventListener('click', () => {
        const idx = Number(el.dataset.scatterIdx);
        selectedScatterIdx = selectedScatterIdx === idx ? -1 : idx;
        paint();
      });
    });
  }

  paint();
}
