export const APP_CONSTANTS = {
  appName: 'Purchase Tracker',
  appVersion: '2.3.8',
  appBuild: '10',
  androidApkUrl: 'https://drive.google.com/file/d/1ePtXW73okVzHBTizT9K6YciOTg96i9MZ/view?usp=sharing',
  privacyPolicyUrl: 'https://github.com/tejajagadeep/purchase-tracker-web/blob/main/PRIVACY.md',
  termsOfServiceUrl: 'https://github.com/tejajagadeep/purchase-tracker-web/blob/main/TERMS.md',
  get versionDisplay() {
    return `${this.appName} v${this.appVersion}`;
  },
};

export const CATEGORY_ALL = 'All';

export const DEFAULT_CATEGORIES = [
  'Bike Accessories',
  'Bike Tools & Parts',
  'Bills & Utilities',
  'Camera / Electronics',
  'Camping',
  'Clothing & Fashion',
  'Debt & Repayment',
  'Education & Books',
  'Entertainment',
  'Food & Dining',
  'Fuel & Petrol',
  'Gifts & Donations',
  'Groceries & Supplies',
  'Health & Medical',
  'Loan & EMI',
  'Luggage & Bags',
  'Rent & Housing',
  'Riding Gear',
  'Safety & Protection',
  'Services & Repair',
  'Sports & Fitness',
  'Travel & Hotels',
  'Other',
];

export const PREDEFINED_CATEGORY_ICONS = {
  'Bike Accessories': 'two_wheeler',
  'Bike Tools & Parts': 'build',
  'Bills & Utilities': 'receipt_long',
  'Camera / Electronics': 'photo_camera',
  'Camping': 'other_houses',
  'Clothing & Fashion': 'checkroom',
  'Debt & Repayment': 'request_quote',
  'Education & Books': 'school',
  'Entertainment': 'movie',
  'Food & Dining': 'restaurant',
  'Fuel & Petrol': 'local_gas_station',
  'Gifts & Donations': 'card_giftcard',
  'Groceries & Supplies': 'shopping_cart',
  'Health & Medical': 'medical_services',
  'Loan & EMI': 'account_balance',
  'Luggage & Bags': 'work',
  'Rent & Housing': 'home',
  'Riding Gear': 'sports_motorsports',
  'Safety & Protection': 'security',
  'Services & Repair': 'construction',
  'Sports & Fitness': 'fitness_center',
  'Travel & Hotels': 'hotel',
  'Other': 'category_outlined',
};

export const SELECTABLE_CATEGORY_ICONS = [
  'sports_motorsports',
  'other_houses',
  'photo_camera',
  'work',
  'build',
  'two_wheeler',
  'security',
  'restaurant',
  'shopping_cart',
  'local_gas_station',
  'hotel',
  'checkroom',
  'medical_services',
  'receipt_long',
  'home',
  'account_balance',
  'request_quote',
  'credit_card',
  'account_balance_wallet',
  'movie',
  'card_giftcard',
  'fitness_center',
  'school',
  'construction',
  'directions_car',
  'flight',
  'phone_iphone',
  'laptop',
  'pets',
  'child_care',
  'monetization_on',
  'cleaning_services',
  'local_mall',
  'handshake',
  'category_outlined',
];

export function resolveCategoryIconKey(category, customIconsMap = {}) {
  if (customIconsMap && customIconsMap[category]) {
    const val = customIconsMap[category];
    if (typeof val === 'string' && SELECTABLE_CATEGORY_ICONS.includes(val)) {
      return val;
    }
  }
  if (PREDEFINED_CATEGORY_ICONS[category]) {
    return PREDEFINED_CATEGORY_ICONS[category];
  }
  const lower = (category || '').toLowerCase();
  if (lower.includes('loan') || lower.includes('emi') || lower.includes('bank') || lower.includes('mortgage')) {
    return 'account_balance';
  }
  if (lower.includes('debt') || lower.includes('repay') || lower.includes('credit') || lower.includes('borrow') || lower.includes('lend')) {
    return 'request_quote';
  }
  if (lower.includes('gear') || lower.includes('riding')) return 'sports_motorsports';
  if (lower.includes('camp')) return 'other_houses';
  if (lower.includes('camera') || lower.includes('phone') || lower.includes('electronic')) return 'photo_camera';
  if (lower.includes('luggage') || lower.includes('bag')) return 'work';
  if (lower.includes('tool') || lower.includes('repair')) return 'build';
  if (lower.includes('bike') || lower.includes('touring')) return 'two_wheeler';
  if (lower.includes('car') || lower.includes('auto')) return 'directions_car';
  if (lower.includes('food') || lower.includes('eat') || lower.includes('dine')) return 'restaurant';
  if (lower.includes('grocery') || lower.includes('supermarket')) return 'shopping_cart';
  if (lower.includes('fuel') || lower.includes('petrol') || lower.includes('gas')) return 'local_gas_station';
  if (lower.includes('hotel') || lower.includes('stay') || lower.includes('flight')) return 'hotel';
  if (lower.includes('cloth') || lower.includes('dress')) return 'checkroom';
  if (lower.includes('health') || lower.includes('doctor') || lower.includes('med')) return 'medical_services';
  if (lower.includes('bill') || lower.includes('utility')) return 'receipt_long';
  if (lower.includes('rent') || lower.includes('home') || lower.includes('house')) return 'home';

  return 'category_outlined';
}

export function sortCategoriesList(list) {
  return [...list].sort((a, b) => {
    if (a.toLowerCase() === 'other') return 1;
    if (b.toLowerCase() === 'other') return -1;
    return a.toLowerCase().localeCompare(b.toLowerCase());
  });
}

export const SUPPORTED_CURRENCIES = [
  { symbol: '₹', name: 'Indian Rupee (₹)', code: 'INR' },
  { symbol: '$', name: 'US Dollar ($)', code: 'USD' },
  { symbol: '€', name: 'Euro (€)', code: 'EUR' },
  { symbol: '£', name: 'British Pound (£)', code: 'GBP' },
  { symbol: '¥', name: 'Japanese Yen (¥)', code: 'JPY' },
  { symbol: 'A$', name: 'Australian Dollar (A$)', code: 'AUD' },
  { symbol: 'C$', name: 'Canadian Dollar (C$)', code: 'CAD' },
  { symbol: 'AED', name: 'UAE Dirham (AED)', code: 'AED' },
];
