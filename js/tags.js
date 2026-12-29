// Tipos de gasto (iconos) para clasificar partidas y transacciones.
// Sólo sirven para el resumen «Por tipo de gasto»; no cambian ningún total.

export const TAGS = [
  { key: 'comida', icon: '🍽️', label: 'Comida' },
  { key: 'super', icon: '🛒', label: 'Súper' },
  { key: 'hogar', icon: '🏠', label: 'Hogar' },
  { key: 'servicios', icon: '💡', label: 'Servicios' },
  { key: 'transporte', icon: '🚗', label: 'Transporte' },
  { key: 'gasolina', icon: '⛽', label: 'Gasolina' },
  { key: 'salud', icon: '💊', label: 'Salud' },
  { key: 'deporte', icon: '⚽', label: 'Deporte' },
  { key: 'golf', icon: '⛳', label: 'Golf' },
  { key: 'bebe', icon: '🍼', label: 'Bebé' },
  { key: 'ropa', icon: '👕', label: 'Ropa' },
  { key: 'belleza', icon: '💇', label: 'Cuidado personal' },
  { key: 'ocio', icon: '🎉', label: 'Ocio' },
  { key: 'viajes', icon: '✈️', label: 'Viajes' },
  { key: 'educacion', icon: '📚', label: 'Educación' },
  { key: 'tecnologia', icon: '📱', label: 'Tecnología' },
  { key: 'mascotas', icon: '🐾', label: 'Mascotas' },
  { key: 'regalos', icon: '🎁', label: 'Regalos' },
  { key: 'seguros', icon: '🛡️', label: 'Seguros' },
  { key: 'deudas', icon: '💳', label: 'Deudas y préstamos' },
  { key: 'inversion', icon: '📈', label: 'Inversión' },
  { key: 'otros', icon: '📦', label: 'Otros' },
];

export const NO_TAG = { key: '', icon: '❔', label: 'Sin tipo' };
const BY_KEY = new Map(TAGS.map((t) => [t.key, t]));

export const isTag = (k) => BY_KEY.has(k);
export const tagInfo = (k) => BY_KEY.get(k) || NO_TAG;
export const tagKey = (v) => (typeof v === 'string' && BY_KEY.has(v) ? v : '');

// Sugerencia por nombre (sólo se usa como valor inicial al crear una partida).
const GUESS = [
  [/super|mercado|despensa|riba|rey|pricesmart|walmart/, 'super'],
  [/gasolina|combustible|diesel/, 'gasolina'],
  [/luz|agua|internet|celular|cable|gas\b|electric|telef/, 'servicios'],
  [/renta|alquiler|hipoteca|limpieza|mueble|casa|hogar/, 'hogar'],
  [/seguro/, 'seguros'],
  [/letra|deuda|pr[eé]stamo|tarjeta|cr[eé]dito|ifaru/, 'deudas'],
  [/inversi[oó]n|ahorro/, 'inversion'],
  [/m[eé]dic|doctor|ginec|pediatr|farmacia|medicin|dentist|hospital|salud/, 'salud'],
  [/golf/, 'golf'],
  [/gimnasio|gym|f[uú]tbol|deporte|padel|tenis/, 'deporte'],
  [/pa[nñ]al|beb[eé]|leche|cuna|f[oó]rmula/, 'bebe'],
  [/panapass|peaje|uber|taxi|parking|estacionamiento|taller|coche|carro|auto/, 'transporte'],
  [/restaurante|cena|almuerzo|comida|caf[eé]|delivery/, 'comida'],
  [/ropa|zapato/, 'ropa'],
  [/viaje|vuelo|hotel|vacaci/, 'viajes'],
  [/regalo|cumplea/, 'regalos'],
  [/colegio|escuela|curso|libro|universidad/, 'educacion'],
  [/perro|gato|veterin|mascota/, 'mascotas'],
  [/netflix|spotify|cine|fiesta|salida/, 'ocio'],
  [/peluquer|barber|u[nñ]as|spa/, 'belleza'],
];
export function guessTag(name) {
  const n = String(name || '').toLowerCase();
  for (const [re, k] of GUESS) if (re.test(n)) return k;
  return '';
}
