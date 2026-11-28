import { z } from 'zod';
export const id = z.uuid();
const text = z.string().trim().min(1).max(300);
const optionalText = text.nullish();
const strings = z.array(z.string().trim().min(1).max(1000)).max(20);
const cents = z.number().int().nonnegative().max(1_000_000_000).nullish();
const area = z.number().positive().max(100_000_000).nullish();
const flag = z.boolean().nullish();
export const url = z
  .string()
  .max(2048)
  .url()
  .refine((value) => {
    const parsed = new URL(value);
    return (
      ['http:', 'https:'].includes(parsed.protocol) &&
      !parsed.username &&
      !parsed.password
    );
  });
export const fieldsSchema = z.object({
  title: text,
  location: text,
  type: z.enum(['land', 'apartment']),
  priceCents: cents,
  totalAreaM2: area,
  footprintM2: area,
  buildAreaM2: area,
  usefulAreaM2: area,
  grossAreaM2: area,
  typology: optionalText,
  urbanClass: optionalText,
  feasibility: z.enum(['confirmed', 'unconfirmed']).nullish(),
  access: optionalText,
  water: flag,
  electricity: flag,
  sewer: flag,
  slope: optionalText,
  sun: optionalText,
  travelEvidence: optionalText,
  condition: z.enum(['new', 'construction', 'used']).nullish(),
  year: z.number().int().min(1500).max(2200).nullish(),
  floor: z.number().int().min(-20).max(200).nullish(),
  lift: flag,
  garage: flag,
  balcony: flag,
  energy: optionalText,
  condoCents: cents,
  lat: z.number().min(-90).max(90).nullish(),
  lng: z.number().min(-180).max(180).nullish(),
  approximate: flag,
  photoUrl: url.nullish(),
  photoUrls: z.array(url).max(8).nullish(),
  url: url.transform(canonical).nullish(),
  source: optionalText,
  score: z.number().int().min(0).max(100).nullish(),
  scoreBreakdown: z
    .object({
      location: z.number().min(0).max(30).nullable(),
      value: z.number().min(0).max(30).nullable(),
      program: z.number().min(0).max(25).nullable(),
      quality: z.number().min(0).max(15).nullable(),
      coverage: z.number().int().min(0).max(100).nullable(),
    })
    .nullish(),
  evidence: strings.optional(),
  pros: strings.optional(),
  cons: strings.optional(),
  availability: z.enum(['unknown', 'available', 'unavailable']).optional(),
  analysis: z.string().trim().max(4000).nullish(),
});
export function canonical(raw: string) {
  const parsed = new URL(raw);
  parsed.hash = '';
  for (const key of [...parsed.searchParams.keys()]) {
    if (/^(utm_.*|fbclid|gclid)$/i.test(key)) parsed.searchParams.delete(key);
  }
  parsed.searchParams.sort();
  parsed.pathname = parsed.pathname.replace(/\/+$/, '') || '/';
  return parsed.toString();
}
const item = fieldsSchema
  .omit({ photoUrl: true, photoUrls: true })
  .extend({
    source: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .transform((s) => s.toLowerCase()),
    externalId: z.string().trim().min(1).max(180).nullish(),
    url: url.transform(canonical),
    availability: z
      .enum(['unknown', 'available', 'unavailable'])
      .default('unknown'),
  })
  .superRefine((value, ctx) => {
    if (value.availability === 'unavailable' && !value.evidence?.length)
      ctx.addIssue({
        code: 'custom',
        path: ['evidence'],
        message: 'Indique a evidência da indisponibilidade.',
      });
    if ((value.lat == null) !== (value.lng == null))
      ctx.addIssue({
        code: 'custom',
        path: ['lat'],
        message: 'Forneça latitude e longitude em conjunto.',
      });
  });
export const batch = z.object({
  schemaVersion: z.literal(1),
  runId: z.string().trim().min(1).max(128),
  observedAt: z.iso.datetime({ offset: true }),
  items: z.array(item).max(100),
  errors: z
    .array(
      z.object({ source: text, message: z.string().trim().min(1).max(1000) }),
    )
    .max(100)
    .optional(),
});
export const mutation = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('save'),
    id: id.optional(),
    data: fieldsSchema.refine(
      (f) => (f.lat == null) === (f.lng == null),
      'Indique as duas coordenadas.',
    ),
  }),
  z.object({ action: z.literal('patch'), id, data: fieldsSchema.partial() }),
  z.object({
    action: z.literal('move'),
    id,
    status: z.enum([
      'new',
      'interested',
      'contacted',
      'visit',
      'negotiating',
      'archived',
    ]),
    before: id.nullish(),
  }),
  z.object({ action: z.literal('delete'), id, suppress: z.boolean() }),
  z.object({
    action: z.literal('entry'),
    id,
    kind: z.enum(['note', 'contact', 'visit', 'offer', 'check']),
    body: z.string().trim().min(1).max(4000),
    eventAt: z.iso.datetime().nullish(),
    amount: cents,
  }),
  z.object({ action: z.literal('check'), id, done: z.boolean() }),
  z.object({ action: z.literal('removeEntry'), id }),
  z.object({
    action: z.literal('criteria'),
    value: z.string().trim().max(10000),
  }),
  z.object({ action: z.literal('import'), batch }),
]);
export async function readJson(
  request: Pick<Request, 'body'>,
  limit = 524288,
): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new Error('Pedido vazio.');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let count = 0,
    raw = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      count += value.byteLength;
      if (count > limit) {
        await reader.cancel();
        throw new Error('O ficheiro excede 512 KiB.');
      }
      raw += decoder.decode(value, { stream: true });
    }
    return JSON.parse(raw + decoder.decode());
  } finally {
    reader.releaseLock();
  }
}
