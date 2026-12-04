import { formatCurrency, formatDate, getMonthName, isSameDay } from '../formatters.js';
import {
  getItemActualTotal,
  getItemPlannedTotal,
  getItemPurchasedQuantity,
  getUnitPriceAt,
} from '../models.js';
import { store } from '../store.js';
import { bindAppShellEvents, renderAppShell } from './components.js';
import { escapeHtml, iconSvg } from './icons.js';
import { openModal } from './modals.js';

export function renderCalendarView(container, { navigate }) {
  const now = new Date();
  let focusedYear = now.getFullYear();
  let focusedMonth = now.getMonth();
  let selectedDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  function getGroupName(groupId) {
    return store.groups.find((g) => g.id === groupId)?.name || 'Main Group';
  }

  function getSubGroupName(subGroupId) {
    if (!subGroupId) return null;
    return store.subGroups.find((sg) => sg.id === subGroupId)?.name || null;
  }

  function getDaySpent(day) {
    let total = 0;
    for (const item of store.items) {
      for (let i = 0; i < item.purchaseDates.length; i++) {
        const d = new Date(item.purchaseDates[i]);
        if (isSameDay(d, day)) {
          total += getUnitPriceAt(item, i);
        }
      }
    }
    return total;
  }

  function getDayPurchases(day) {
    const list = [];
    for (const item of store.items) {
      let countOnDay = 0;
      let dayTotal = 0;
      for (let i = 0; i < item.purchaseDates.length; i++) {
        const d = new Date(item.purchaseDates[i]);
        if (isSameDay(d, day)) {
          countOnDay++;
          dayTotal += getUnitPriceAt(item, i);
        }
      }
      if (countOnDay > 0) {
        list.push({ item, quantity: countOnDay, total: dayTotal });
      }
    }
    return list;
  }

  function getMonthlyMetrics() {
    let totalSpent = 0;
    let purchasesCount = 0;
    for (const item of store.items) {
      for (let i = 0; i < item.purchaseDates.length; i++) {
        const d = new Date(item.purchaseDates[i]);
        if (d.getFullYear() === focusedYear && d.getMonth() === focusedMonth) {
          purchasesCount++;
          totalSpent += getUnitPriceAt(item, i);
        }
      }
    }
    return { totalSpent, purchasesCount };
  }

  function openReadOnlyItemSheet(item, day, qtyOnDay, totalOnDay) {
    const groupName = getGroupName(item.groupId);
    const subGroupName = getSubGroupName(item.subGroupId);
    const plannedTotal = getItemPlannedTotal(item);
    const actualTotal = getItemActualTotal(item);
    const purchasedQty = getItemPurchasedQuantity(item);

    const { backdrop, close } = openModal(`
      <div class="bottom-sheet" role="dialog" aria-modal="true">
        <div class="sheet-handle"></div>
        <div class="sheet-body">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:16px;">
            <div style="display:flex; align-items:center; gap:12px; min-width:0;">
              <div class="avatar green">${iconSvg('shopping_bag_outlined', 20)}</div>
              <div style="min-width:0;">
                <div style="font-size:19px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(item.name)}</div>
                <div style="font-size:12px; font-weight:600; color:var(--md-primary);">${escapeHtml(item.category)}</div>
              </div>
            </div>
            <span class="bought-pill" style="display:inline-flex; align-items:center; gap:4px; padding:4px 10px; color:var(--md-outline);">
              ${iconSvg('visibility', 14)} Read-Only
            </span>
          </div>

          <div class="card" style="background:var(--md-green-bg); border-color:var(--md-green-border); padding:16px; margin-bottom:16px; display:flex; align-items:center; gap:12px;">
            <span style="color:var(--md-green-text); display:inline-flex;">${iconSvg('calendar_month', 28)}</span>
            <div style="flex:1;">
              <div style="font-weight:700; color:var(--md-green-text);">Bought on ${escapeHtml(formatDate(day))}</div>
              <div style="font-size:12px; color:var(--md-green-text);">Recorded ${qtyOnDay} unit${qtyOnDay > 1 ? 's' : ''} purchased on this date</div>
            </div>
            <strong class="tabular-nums" style="font-size:18px; color:var(--md-green-text);">${escapeHtml(formatCurrency(totalOnDay))}</strong>
          </div>

          <div style="font-weight:700; margin-bottom:8px;">Group &amp; Price Details</div>
          <div class="card" style="padding:4px 16px; margin-bottom:16px;">
            <div class="metric-row"><span>Group</span><strong>${escapeHtml(groupName)}</strong></div>
            ${subGroupName ? `<div class="metric-row"><span>Sub-Group / Month</span><strong>${escapeHtml(subGroupName)}</strong></div>` : ''}
            <div class="metric-row"><span>Total Planned Quantity</span><strong>${item.quantity} unit${item.quantity > 1 ? 's' : ''}</strong></div>
            <div class="metric-row"><span>Planned Price per Unit</span><strong class="tabular-nums">${escapeHtml(formatCurrency(item.plannedPrice))}</strong></div>
            <div class="metric-row"><span>Total Planned Cost</span><strong class="tabular-nums">${escapeHtml(formatCurrency(plannedTotal))}</strong></div>
            <div class="metric-row"><span>Total Purchased Units</span><strong>${purchasedQty} of ${item.quantity} bought</strong></div>
            <div class="metric-row"><span>Total Actual Amount Paid</span><strong class="tabular-nums">${escapeHtml(formatCurrency(actualTotal))}</strong></div>
            ${plannedTotal > actualTotal ? `
              <div class="metric-row">
                <span>Money Saved</span>
                <strong class="tabular-nums" style="color:var(--md-green);">${escapeHtml(formatCurrency(plannedTotal - actualTotal))}</strong>
              </div>
            ` : ''}
          </div>

          ${item.notes ? `
            <div style="font-weight:700; margin-bottom:8px;">Notes &amp; Fitting Costs</div>
            <div class="card" style="padding:14px; margin-bottom:16px; display:flex; gap:10px; align-items:center;">
              <span class="muted">${iconSvg('note_alt', 20)}</span>
              <span>${escapeHtml(item.notes)}</span>
            </div>
          ` : ''}

          ${item.purchaseDates.length > 0 ? `
            <div style="font-weight:700; margin-bottom:8px;">Recorded Purchase Dates (${item.purchaseDates.length})</div>
            <div class="card" style="padding:4px 12px; margin-bottom:20px;">
              ${item.purchaseDates.map((d, idx) => `
                <div class="metric-row">
                  <div class="metric-row-left">
                    <span class="avatar sm green" style="width:24px; height:24px; font-size:11px; font-weight:700;">${idx + 1}</span>
                    <span>Unit ${idx + 1}: ${escapeHtml(formatDate(d))}</span>
                  </div>
                  <strong class="tabular-nums">${escapeHtml(formatCurrency(getUnitPriceAt(item, idx)))}</strong>
                </div>
              `).join('')}
            </div>
          ` : ''}

          <button type="button" id="cal-ro-close" class="btn btn-outlined btn-block">Close Overview</button>
        </div>
      </div>
    `);
    backdrop.querySelector('#cal-ro-close').addEventListener('click', close);
  }

  function paint() {
    const firstDayOfMonth = new Date(focusedYear, focusedMonth, 1);
    const daysInMonth = new Date(focusedYear, focusedMonth + 1, 0).getDate();
    const jsDay = firstDayOfMonth.getDay();
    const startingWeekday = jsDay === 0 ? 7 : jsDay;
    const totalCells = startingWeekday - 1 + daysInMonth;
    const { totalSpent, purchasesCount } = getMonthlyMetrics();
    const yearly = store.getYearlyExpenseStats(focusedYear);
    const monthSharePct = yearly.totalSpent > 0 ? Math.round((totalSpent / yearly.totalSpent) * 100) : 0;
    const dayPurchases = selectedDay ? getDayPurchases(selectedDay) : [];

    const bodyHtml = `
      <div class="calendar-split">
        <!-- Left Column: Banner + Calendar Grid -->
        <div>
          <div class="calendar-month-bar">
            <button type="button" id="cal-prev" class="icon-btn outlined" aria-label="Previous Month">${iconSvg('chevron_left', 22)}</button>
            <div style="display:flex; align-items:center; gap:8px;">
              <strong style="font-size:19px; letter-spacing:-0.2px;">${escapeHtml(getMonthName(focusedMonth + 1))} ${focusedYear}</strong>
              <button type="button" id="cal-today" class="btn btn-text btn-sm" style="padding:4px 10px;">Today</button>
            </div>
            <button type="button" id="cal-next" class="icon-btn outlined" aria-label="Next Month">${iconSvg('chevron_right', 22)}</button>
          </div>

          <div style="padding:4px 16px 10px;">
            <div class="card" style="background:var(--md-primary-container); color:var(--md-on-primary-container); padding:16px;">
              <div style="display:flex; align-items:center; justify-content:space-between; gap:12px;">
                <div>
                  <div style="font-size:12.5px; font-weight:600;">Monthly Expenses</div>
                  <div class="tabular-nums" style="font-size:26px; font-weight:800; color:var(--md-primary);">${escapeHtml(formatCurrency(totalSpent))}</div>
                </div>
                <div style="background:var(--md-surface-card); color:var(--md-on-surface); border-radius:12px; padding:8px 14px; text-align:center; box-shadow:var(--shadow-xs);">
                  <div class="tabular-nums" style="font-size:17px; font-weight:800;">${purchasesCount}</div>
                  <div style="font-size:11px; color:var(--md-outline);">Items Bought</div>
                </div>
              </div>
              <div style="margin-top:12px; padding-top:10px; border-top:1px solid rgba(46,125,50,0.18); display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; font-size:12.5px;">
                <div>
                  <span style="font-weight:600;">${focusedYear} Yearly Total:</span>
                  <strong class="tabular-nums" style="color:var(--md-primary); margin-left:4px;">${escapeHtml(formatCurrency(yearly.totalSpent))}</strong>
                  <span style="opacity:0.85;"> (${yearly.purchasesCount} bought${yearly.totalSpent > 0 ? ` &bull; ${monthSharePct}% this mo` : ''})</span>
                </div>
                <button type="button" id="cal-open-charts" class="btn btn-text btn-sm" style="padding:2px 8px; font-weight:700;">
                  Charts ${iconSvg('chevron_right', 15)}
                </button>
              </div>
            </div>
          </div>

          <div class="card" style="margin:0 16px; padding:10px 0 6px;">
            <div class="calendar-weekdays" style="padding:4px 10px;">
              <span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span>
            </div>

            <div class="calendar-grid" style="padding:4px 10px 8px;">
              ${Array.from({ length: totalCells }, (_, idx) => {
                const offset = idx - (startingWeekday - 1);
                if (offset < 0 || offset >= daysInMonth) {
                  return `<div class="calendar-cell empty"></div>`;
                }
                const dayNum = offset + 1;
                const dayDate = new Date(focusedYear, focusedMonth, dayNum);
                const daySpent = getDaySpent(dayDate);
                const isSelected = selectedDay && isSameDay(selectedDay, dayDate);
                const isToday = isSameDay(now, dayDate);
                const cls = [
                  'calendar-cell',
                  daySpent > 0 ? 'has-spend' : '',
                  isToday ? 'today' : '',
                  isSelected ? 'selected' : '',
                ]
                  .filter(Boolean)
                  .join(' ');

                return `
                  <button type="button" class="${cls}" data-day="${dayNum}">
                    <span class="calendar-day-num">${dayNum}</span>
                    ${daySpent > 0 ? `<span class="calendar-day-amt tabular-nums">${escapeHtml(formatCurrency(daySpent))}</span>` : ''}
                  </button>
                `;
              }).join('')}
            </div>
          </div>
        </div>

        <!-- Right Column: Selected Day Expenses -->
        <div>
          ${selectedDay ? `
            <div class="section-header">
              <h2 class="section-title">Expenses on ${escapeHtml(formatDate(selectedDay))}</h2>
            </div>
            ${dayPurchases.length === 0 ? `
              <div class="empty-state" style="padding:32px 16px;">
                ${iconSvg('calendar_month', 36)}
                <div>No expenses recorded on ${escapeHtml(formatDate(selectedDay))}.</div>
              </div>
            ` : `
              <div class="list-stack">
                ${dayPurchases.map((entry, idx) => `
                  <div class="card cal-day-item" data-idx="${idx}" style="padding:12px 14px; display:flex; align-items:center; gap:12px; cursor:pointer;">
                    <div class="avatar sm green">${iconSvg('check', 18)}</div>
                    <div style="flex:1; min-width:0;">
                      <div style="font-weight:700;">${escapeHtml(entry.item.name)}</div>
                      <div class="muted" style="font-size:11.5px;">
                        ${entry.quantity > 1 ? `${escapeHtml(entry.item.category)} &times; ${entry.quantity}` : escapeHtml(entry.item.category)}
                      </div>
                    </div>
                    <strong class="tabular-nums" style="color:var(--md-green-text); font-size:15.5px;">${escapeHtml(formatCurrency(entry.total))}</strong>
                    <span class="muted">${iconSvg('chevron_right', 18)}</span>
                  </div>
                `).join('')}
              </div>
            `}
          ` : `
            <div class="empty-state" style="padding:32px 16px;">
              ${iconSvg('calendar_month', 36)}
              <div>Select any date on the calendar to inspect purchases.</div>
            </div>
          `}
        </div>
      </div>
    `;

    container.innerHTML = renderAppShell({
      activeRoute: 'calendar',
      title: 'Monthly Expense Calendar',
      showBack: true,
      backBtnId: 'cal-back-btn',
      bodyHtml,
    });

    bindAppShellEvents(container, { navigate });

    container.querySelector('#cal-open-charts')?.addEventListener('click', () => navigate('charts'));

    container.querySelector('#cal-prev').addEventListener('click', () => {
      const prev = new Date(focusedYear, focusedMonth - 1, 1);
      focusedYear = prev.getFullYear();
      focusedMonth = prev.getMonth();
      selectedDay = null;
      paint();
    });

    container.querySelector('#cal-next').addEventListener('click', () => {
      const next = new Date(focusedYear, focusedMonth + 1, 1);
      focusedYear = next.getFullYear();
      focusedMonth = next.getMonth();
      selectedDay = null;
      paint();
    });

    container.querySelector('#cal-today').addEventListener('click', () => {
      focusedYear = now.getFullYear();
      focusedMonth = now.getMonth();
      selectedDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      paint();
    });

    container.querySelectorAll('.calendar-cell[data-day]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedDay = new Date(focusedYear, focusedMonth, Number(btn.dataset.day));
        paint();
      });
    });

    container.querySelectorAll('.cal-day-item').forEach((row) => {
      row.addEventListener('click', () => {
        const entry = dayPurchases[Number(row.dataset.idx)];
        if (entry) {
          openReadOnlyItemSheet(entry.item, selectedDay, entry.quantity, entry.total);
        }
      });
    });
  }

  paint();
}
