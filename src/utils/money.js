// Money is whole pesos (integers).

export const roundPeso = (amount) => Math.round(amount);

const pesoFormat = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 0 });

export const formatPeso = (amount) => pesoFormat.format(amount);
