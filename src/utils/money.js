// Money is stored as whole pesos (integers). Resort rates are quoted in
// whole pesos, and integers avoid floating-point drift such as
// 0.1 + 0.2 = 0.30000000000000004 piling up in report totals.

export const roundPeso = (amount) => Math.round(amount);

const pesoFormat = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 0 });

export const formatPeso = (amount) => pesoFormat.format(amount);
