export const statuses = [
  { id: 'new', label: 'Novos', color: '#64748B' },
  { id: 'interested', label: 'Com interesse', color: '#3B82F6' },
  { id: 'contacted', label: 'Já contactado', color: '#CA8A04' },
  { id: 'visit', label: 'Visita marcada', color: '#A855F7' },
  { id: 'negotiating', label: 'Em negociação', color: '#10B981' },
  { id: 'archived', label: 'Sem interesse', color: '#EF4444' },
] as const;
export type Status = (typeof statuses)[number]['id'];
export type Kind = 'land' | 'apartment';
export type Fields = {
  title: string;
  location: string;
  type: Kind;
  priceCents?: number | null;
  totalAreaM2?: number | null;
  footprintM2?: number | null;
  buildAreaM2?: number | null;
  usefulAreaM2?: number | null;
  grossAreaM2?: number | null;
  typology?: string | null;
  urbanClass?: string | null;
  feasibility?: string | null;
  access?: string | null;
  water?: boolean | null;
  electricity?: boolean | null;
  sewer?: boolean | null;
  slope?: string | null;
  sun?: string | null;
  travelEvidence?: string | null;
  condition?: string | null;
  year?: number | null;
  floor?: number | null;
  lift?: boolean | null;
  garage?: boolean | null;
  balcony?: boolean | null;
  energy?: string | null;
  condoCents?: number | null;
  lat?: number | null;
  lng?: number | null;
  approximate?: boolean | null;
  photoUrl?: string | null;
  photoUrls?: string[] | null;
  url?: string | null;
  source?: string | null;
  score?: number | null;
  scoreBreakdown?: {
    location: number | null;
    value: number | null;
    program: number | null;
    quality: number | null;
    coverage: number | null;
  } | null;
  evidence?: string[];
  pros?: string[];
  cons?: string[];
  availability?: string;
  analysis?: string | null;
};
export type Property = {
  id: string;
  status: Status;
  position: number;
  first_seen: string;
  last_seen: string;
  observed: Partial<Fields>;
  manual: Partial<Fields>;
};
export type Price = {
  id: string;
  property_id: string;
  price_cents: number;
  observed_at: string;
  recorded_at?: string;
  source: string;
};
export type Listing = {
  id: string;
  property_id: string;
  url: string;
  source: string;
  availability: string;
};
export type Entry = {
  id: string;
  property_id: string;
  kind: 'note' | 'contact' | 'visit' | 'offer' | 'check';
  body: string;
  event_at: string | null;
  amount_cents: number | null;
  done: boolean;
  created_at: string;
};
export type Activity = {
  id: string;
  property_id: string | null;
  label: string;
  created_at: string;
};
export type ImportResult = {
  created: number;
  updated: number;
  suppressed: number;
  older: number;
  priceChanges: number;
  possibleDuplicates: number;
  sourceErrors?: number;
  replayed?: boolean;
};
export type Dataset = {
  properties: Property[];
  prices: Price[];
  entries: Entry[];
  listings: Listing[];
  activity: Activity[];
  criteria: string;
  members: { user_id: string; role: string; display_name?: string | null }[];
  latest: {
    created_at: string;
    result: ImportResult;
    errors?: { source: string; message: string }[];
  } | null;
};
export const initialCriteria =
  'Terrenos: ideal abaixo de 30.000 €, máximo 45.000 €. Implantação aproximada de 160 m² para moradia térrea. Prioridade a Retaxo, Cebolais de Cima, Benquerenças e arredores. Secundariamente, sul do distrito de Castelo Branco com bons acessos à A23 e Proença-a-Nova (Fratel, Vila Velha de Ródão e Sarzedas). Coimbra apenas em oportunidades excecionais. Confirmar implantação e viabilidade no PDM/Câmara.\n\nApartamentos: T3 ou superior, até 300.000 €, apenas na cidade de Castelo Branco. Preferência por novos/em construção. Usados com preço atrativo sustentado por comparáveis. Garagem, elevador, varanda e eficiência energética são vantagens.\n\nAvaliação indicativa: localização/acessos 30, preço/valor 30, adequação 25, qualidade e infraestrutura 15. Explicitar evidência e cobertura.';
export const fields = (p: Property) =>
  ({ ...p.observed, ...p.manual }) as Fields;
export function ratingStars(score?: number | null) {
  if (score == null || !Number.isFinite(score)) return 0;
  if (score >= 85) return 5;
  if (score >= 70) return 4;
  if (score >= 55) return 3;
  if (score >= 40) return 2;
  return 1;
}
export const kindLabel = (k: Kind) =>
  k === 'land' ? 'Terreno' : 'Apartamento';
export const euro = (n?: number | null) =>
  n == null
    ? '—'
    : new Intl.NumberFormat('pt-PT', {
        style: 'currency',
        currency: 'EUR',
        maximumFractionDigits: n % 100 ? 2 : 0,
      }).format(n / 100);
const lisbonDateOptions = {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'Europe/Lisbon',
} as const;
const lisbonDate = new Intl.DateTimeFormat('pt-PT', lisbonDateOptions);
const lisbonDateTime = new Intl.DateTimeFormat('pt-PT', {
  ...lisbonDateOptions,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
export const date = (s: string) => lisbonDate.format(new Date(s));
export const dateTime = (s: string) => lisbonDateTime.format(new Date(s));
export const relevantArea = (f: Fields) =>
  f.type === 'land' ? f.totalAreaM2 : f.usefulAreaM2;
export function rate(f: Fields) {
  const area = relevantArea(f);
  return area && f.priceCents != null ? Math.round(f.priceCents / area) : null;
}
export const newestPrice = (a: Price, b: Price) =>
  b.observed_at.localeCompare(a.observed_at) ||
  (b.recorded_at ?? '').localeCompare(a.recorded_at ?? '');
export function drop(prices: Price[], id: string) {
  const history = prices.filter((p) => p.property_id === id).sort(newestPrice);
  const [now] = history;
  const previous = history
    .slice(1)
    .find((p) => (p.source === 'manual') === (now.source === 'manual'));
  return now && previous && now.price_cents < previous.price_cents
    ? previous.price_cents - now.price_cents
    : null;
}
export const detailFields = {
  land: [
    ['totalAreaM2', 'Área total (m²)', 'number'],
    ['footprintM2', 'Implantação (m²)', 'number'],
    ['buildAreaM2', 'Construção (m²)', 'number'],
    ['urbanClass', 'Classificação urbanística', 'text'],
    ['feasibility', 'Viabilidade', 'feasibility'],
    ['access', 'Acessos', 'text'],
    ['water', 'Água', 'boolean'],
    ['electricity', 'Eletricidade', 'boolean'],
    ['sewer', 'Saneamento', 'boolean'],
    ['slope', 'Inclinação', 'text'],
    ['sun', 'Exposição solar', 'text'],
    ['travelEvidence', 'Distância ou tempo e evidência', 'text'],
  ],
  apartment: [
    ['typology', 'Tipologia', 'text'],
    ['usefulAreaM2', 'Área útil (m²)', 'number'],
    ['grossAreaM2', 'Área bruta (m²)', 'number'],
    ['condition', 'Estado de conservação', 'condition'],
    ['year', 'Ano', 'number'],
    ['floor', 'Piso', 'number'],
    ['lift', 'Elevador', 'boolean'],
    ['garage', 'Garagem', 'boolean'],
    ['balcony', 'Varanda ou terraço', 'boolean'],
    ['energy', 'Certificado energético', 'text'],
    ['condoCents', 'Condomínio (€)', 'money'],
  ],
} as const;
