let currentCurrencySymbol = '₹';

export function getCurrencySymbol() {
  return currentCurrencySymbol;
}

export function setCurrencySymbol(symbol) {
  if (symbol && typeof symbol === 'string') {
    currentCurrencySymbol = symbol;
  }
}

function formatIndianGrouping(intPartStr) {
  const len = intPartStr.length;
  if (len <= 3) return intPartStr;
  let result = intPartStr.slice(len - 3);
  let pos = len - 3;
  while (pos > 0) {
    if (pos >= 2) {
      result = `${intPartStr.slice(pos - 2, pos)},${result}`;
      pos -= 2;
    } else {
      result = `${intPartStr.slice(0, pos)},${result}`;
      pos = 0;
    }
  }
  return result;
}

export function formatCurrency(amount, symbolOverride = null) {
  const num = Number(amount) || 0;
  const isNegative = num < 0;
  const absAmount = Math.abs(num);
  const [intStr, decStr] = absAmount.toFixed(2).split('.');

  let result = formatIndianGrouping(intStr);
  if (decStr !== '00') {
    result = `${result}.${decStr}`;
  }

  const symbol = symbolOverride || currentCurrencySymbol;
  return `${isNegative && absAmount >= 0.005 ? '- ' : ''}${symbol}${result}`;
}

export function formatCurrencyWithDecimals(amount, symbolOverride = null) {
  const num = Number(amount) || 0;
  const isNegative = num < 0;
  const absAmount = Math.abs(num);
  const [intStr, decStr] = absAmount.toFixed(2).split('.');

  const integerFormatted = formatIndianGrouping(intStr);
  const symbol = symbolOverride || currentCurrencySymbol;
  return `${isNegative && absAmount >= 0.005 ? '- ' : ''}${symbol}${integerFormatted}.${decStr}`;
}

export function formatPriceForInput(price) {
  const num = Number(price);
  if (!Number.isFinite(num)) return '';
  if (num === Math.trunc(num)) {
    return Math.trunc(num).toString();
  }
  return num
    .toFixed(2)
    .replace(/0+$/, '')
    .replace(/\.$/, '');
}

const MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const MONTHS_FULL = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function formatDate(dateInput) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getDate()} ${MONTHS_SHORT[date.getMonth()]} ${date.getFullYear()}`;
}

export function getMonthName(monthIndexOneBased) {
  return MONTHS_FULL[monthIndexOneBased - 1] || '';
}

export function toDateInputValue(dateInput) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function fromDateInputValue(str) {
  if (!str) return null;
  const parts = str.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0, 0);
}

/**
 * Formats a Date as a local ISO-8601 timestamp WITHOUT trailing 'Z'
 * (matching Dart's `DateTime.toIso8601String()` for local DateTimes).
 */
export function toLocalIsoString(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  const yyyy = String(d.getFullYear()).padStart(4, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  const ms = String(d.getMilliseconds()).padStart(3, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${min}:${ss}.${ms}`;
}

export function isSameDay(a, b) {
  if (!a || !b) return false;
  const da = a instanceof Date ? a : new Date(a);
  const db = b instanceof Date ? b : new Date(b);
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  );
}
