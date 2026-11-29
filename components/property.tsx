'use client';
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import {
  X,
  MapPin,
  ExternalLink,
  LandPlot,
  Building2,
  Plus,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StarRating } from '@/components/ui/star-rating';
import {
  date,
  dateTime,
  detailFields,
  euro,
  fields,
  kindLabel,
  newestPrice,
  rate,
  statuses,
  type Dataset,
  type Entry,
  type Fields,
  type Kind,
  type Property,
} from '@/lib/model';
import { fieldsSchema, url } from '@/lib/validation';
import type { Save } from './radar';
const entryKinds = [
  ['note', 'Notas partilhadas'],
  ['contact', 'Contactos'],
  ['check', 'Checklist'],
  ['visit', 'Visitas'],
  ['offer', 'Propostas'],
] as const;
export function Modal({
  children,
  title,
  close,
}: {
  children: ReactNode;
  title: string;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const callback = useRef(close);
  useEffect(() => {
    callback.current = close;
  }, [close]);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        callback.current();
      }}
      aria-labelledby="property-dialog-title"
    >
      <div className="dialog-head">
        <h2 id="property-dialog-title">{title}</h2>
        <Button variant="ghost" aria-label="Fechar ficha" onClick={close}>
          <X size={20} />
        </Button>
      </div>
      <div className="dialog-content">{children}</div>
    </dialog>
  );
}
const readable: Record<string, string> = {
  confirmed: 'Confirmada',
  unconfirmed: 'Por confirmar',
  new: 'Novo',
  construction: 'Em construção',
  used: 'Usado',
  available: 'Disponível',
  unavailable: 'Indisponível',
  unknown: 'Desconhecida',
};
function format(value: unknown, fieldType: string) {
  if (value == null || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Sim' : 'Não';
  if (fieldType === 'money') return euro(Number(value));
  return readable[String(value)] ?? String(value);
}
function allowedLink(value?: string | null) {
  const parsed = url.safeParse(value);
  return parsed.success ? parsed.data : null;
}
export function PropertyDialog({
  property,
  dataset,
  save,
  close,
  demo,
}: {
  property?: Property;
  dataset: Dataset;
  save: Save;
  close: () => void;
  demo: boolean;
}) {
  const [edit, setEdit] = useState(!property);
  const [deleting, setDeleting] = useState(false);
  const [suppress, setSuppress] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const f = property ? fields(property) : undefined;
  const listings = property
    ? dataset.listings.filter((l) => l.property_id === property.id)
    : [];
  const prices = property
    ? dataset.prices
        .filter((l) => l.property_id === property.id)
        .sort(newestPrice)
    : [];
  async function submit(payload: unknown) {
    setError('');
    setBusy(true);
    try {
      return await save(payload);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível guardar.');
      return null;
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={
        edit
          ? property
            ? 'Editar imóvel'
            : 'Novo imóvel'
          : (f?.title ?? 'Imóvel')
      }
      close={close}
    >
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {edit ? (
        <PropertyForm
          original={f}
          busy={busy || demo}
          onSave={async (data) => {
            const payload =
              property && f
                ? {
                    action: 'patch',
                    id: property.id,
                    data: Object.fromEntries(
                      Object.entries(data).filter(
                        ([key, value]) =>
                          JSON.stringify(f[key as keyof Fields]) !==
                          JSON.stringify(value),
                      ),
                    ),
                  }
                : { action: 'save', data };
            if (await submit(payload)) {
              if (property) setEdit(false);
              else close();
            }
          }}
          cancel={() => (property ? setEdit(false) : close())}
          demo={demo}
        />
      ) : (
        property &&
        f && (
          <>
            <div className="detail-hero">
              {f.photoUrl && (demo || allowedLink(f.photoUrl)) ? (
                <div
                  className="detail-photo"
                  role="img"
                  aria-label={f.title}
                  style={{
                    backgroundImage: `url("${encodeURI(f.photoUrl).replaceAll('"', '%22')}")`,
                  }}
                />
              ) : (
                <div className={`detail-photo placeholder ${f.type}`}>
                  {f.type === 'land' ? (
                    <LandPlot size={38} />
                  ) : (
                    <Building2 size={38} />
                  )}
                </div>
              )}
              <div>
                <span className="pill">{kindLabel(f.type)}</span>
                <p className="location">
                  <MapPin size={15} />
                  {f.location}
                </p>
                <strong className="detail-price">{euro(f.priceCents)}</strong>
                {rate(f) != null && (
                  <p className="muted">
                    {euro(rate(f))}/m²{' '}
                    {f.type === 'land' ? 'de terreno' : 'de área útil'}
                  </p>
                )}
                <p className="muted">
                  Descoberto em {date(property.first_seen)}
                </p>
              </div>
            </div>
            {Boolean(f.photoUrls?.length) && (
              <section className="detail-section">
                <h3>Galeria</h3>
                <div className="gallery">
                  {f.photoUrls?.flatMap((raw, i) => {
                    const href = allowedLink(raw);
                    return href
                      ? [
                          <a
                            key={i}
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="detail-photo"
                            style={{
                              backgroundImage: `url("${encodeURI(href).replaceAll('"', '%22')}")`,
                            }}
                            aria-label={`Abrir fotografia ${i + 1}`}
                          />,
                        ]
                      : [];
                  })}
                </div>
              </section>
            )}
            <div className="actions detail-actions">
              {demo ? (
                <span className="pill">
                  {statuses.find((s) => s.id === property.status)?.label}
                </span>
              ) : (
                <>
                  <label>
                    Estado
                    <select
                      aria-label="Estado"
                      value={property.status}
                      disabled={busy}
                      onChange={(e) =>
                        void submit({
                          action: 'move',
                          id: property.id,
                          status: e.target.value,
                        })
                      }
                    >
                      {statuses.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Button disabled={busy} onClick={() => setEdit(true)}>
                    Editar ficha
                  </Button>
                  <Button
                    disabled={busy}
                    onClick={() =>
                      void submit({
                        action: 'move',
                        id: property.id,
                        status:
                          property.status === 'archived' ? 'new' : 'archived',
                      })
                    }
                  >
                    {property.status === 'archived' ? 'Reativar' : 'Arquivar'}
                  </Button>
                </>
              )}
            </div>
            <section className="detail-section">
              <h3>Características</h3>
              <dl className="attributes">
                {detailFields[f.type].map(([key, label, input]) => (
                  <div key={key}>
                    <dt>{label}</dt>
                    <dd>{format(f[key], input)}</dd>
                  </div>
                ))}
                {f.lat != null && f.lng != null && (
                  <div>
                    <dt>
                      {f.approximate
                        ? 'Coordenadas aproximadas'
                        : 'Coordenadas registadas'}
                    </dt>
                    <dd>
                      {f.lat}, {f.lng}
                    </dd>
                  </div>
                )}
                <div>
                  <dt>Disponibilidade observada</dt>
                  <dd>{format(f.availability, 'text')}</dd>
                </div>
              </dl>
              {f.type === 'land' && f.feasibility !== 'confirmed' && (
                <p className="muted">
                  Viabilidade por confirmar no PDM ou na Câmara Municipal.
                </p>
              )}
              {property.observed &&
                'possibleDuplicate' in property.observed && (
                  <p>Possível duplicado. Verifique os anúncios de origem.</p>
                )}
            </section>
            <section className="detail-section">
              <h3>Anúncios de origem</h3>
              {[
                ...new Map([
                  ...listings.map((l) => [l.url, l.source] as const),
                  ...(f.url
                    ? [[f.url, f.source ?? 'Anúncio original'] as const]
                    : []),
                ]).entries(),
              ].flatMap(([href, source]) => {
                const link = allowedLink(href);
                return link
                  ? [
                      <a
                        className="text-link source-link"
                        key={href}
                        href={link}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {source}
                        <ExternalLink size={13} />
                      </a>,
                    ]
                  : [];
              })}
              {!listings.length && !f.url && (
                <p className="muted">Sem ligações registadas.</p>
              )}
            </section>
            <section className="detail-section">
              <h3>Histórico de preços</h3>
              {prices.length ? (
                <ul>
                  {prices.map((p) => (
                    <li key={p.id}>
                      {euro(p.price_cents)}{' '}
                      <small>
                        {date(p.observed_at)} · {p.source}
                      </small>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">Sem preços anteriores registados.</p>
              )}
            </section>
            <section className="detail-section">
              <h3>Avaliação e evidência</h3>
              {f.score == null ? (
                <p className="muted">Avaliação indisponível.</p>
              ) : (
                <p className="detail-rating">
                  <StarRating score={f.score} />
                  <span className="muted">
                    {f.score}/100 · prioridade indicativa
                    {!f.evidence?.length && ' provisória'}
                  </span>
                </p>
              )}
              {f.scoreBreakdown && (
                <dl className="attributes">
                  {(
                    [
                      ['location', 'Localização e acessos', '30'],
                      ['value', 'Preço e valor', '30'],
                      ['program', 'Adequação', '25'],
                      ['quality', 'Qualidade e infraestrutura', '15'],
                      ['coverage', 'Cobertura dos dados', '100'],
                    ] as const
                  ).map(([key, label, max]) => (
                    <div key={key}>
                      <dt>{label}</dt>
                      <dd>
                        {f.scoreBreakdown?.[key] == null
                          ? '—'
                          : `${f.scoreBreakdown[key]}/${max}`}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
              {f.analysis && <p className="preserve">{f.analysis}</p>}
              {(
                [
                  ['Evidência', f.evidence],
                  ['Vantagens', f.pros],
                  ['Desvantagens', f.cons],
                ] as const
              ).map(([label, values]) =>
                values?.length ? (
                  <div key={label}>
                    <h4>{label}</h4>
                    <ul>
                      {values.map((value, i) => (
                        <li key={i}>{value}</li>
                      ))}
                    </ul>
                  </div>
                ) : null,
              )}
            </section>
            {entryKinds.map(([kind, label]) => (
              <Entries
                key={kind}
                kind={kind}
                label={label}
                items={dataset.entries.filter(
                  (e) => e.property_id === property.id && e.kind === kind,
                )}
                disabled={busy || demo}
                demo={demo}
                add={(body, eventAt, amount) =>
                  submit({
                    action: 'entry',
                    id: property.id,
                    kind,
                    body,
                    eventAt,
                    amount,
                  })
                }
                check={(e) =>
                  void submit({ action: 'check', id: e.id, done: !e.done })
                }
                remove={(e) => void submit({ action: 'removeEntry', id: e.id })}
              />
            ))}
            <section className="detail-section">
              <h3>Histórico de atividade</h3>
              {dataset.activity.some((a) => a.property_id === property.id) ? (
                <ul>
                  {dataset.activity
                    .filter((a) => a.property_id === property.id)
                    .sort((a, b) => b.created_at.localeCompare(a.created_at))
                    .map((a) => (
                      <li key={a.id}>
                        {a.label}
                        <small>{date(a.created_at)}</small>
                      </li>
                    ))}
                </ul>
              ) : (
                <p className="muted">Sem alterações registadas.</p>
              )}
            </section>
            {!demo && (
              <section className="detail-section">
                {deleting ? (
                  <>
                    <h3>Eliminar este imóvel?</h3>
                    <p>
                      O imóvel, as notas, as visitas e o histórico de preços
                      serão eliminados.
                    </p>
                    <label className="check-label">
                      <input
                        type="checkbox"
                        checked={suppress}
                        onChange={(e) => setSuppress(e.target.checked)}
                      />{' '}
                      Evitar reimportação dos anúncios associados
                    </label>
                    <div className="actions">
                      <Button onClick={() => setDeleting(false)}>
                        Cancelar
                      </Button>
                      <Button
                        variant="danger"
                        disabled={busy}
                        onClick={async () => {
                          if (
                            await submit({
                              action: 'delete',
                              id: property.id,
                              suppress,
                            })
                          )
                            close();
                        }}
                      >
                        Confirmar eliminação
                      </Button>
                    </div>
                  </>
                ) : (
                  <Button variant="danger" onClick={() => setDeleting(true)}>
                    <Trash2 size={16} /> Eliminar imóvel
                  </Button>
                )}
              </section>
            )}
          </>
        )
      )}
    </Modal>
  );
}
function PropertyForm({
  original,
  onSave,
  cancel,
  busy,
  demo,
}: {
  original?: Fields;
  onSave: (data: Fields) => Promise<void>;
  cancel: () => void;
  busy: boolean;
  demo: boolean;
}) {
  const [type, setType] = useState<Kind>(original?.type ?? 'land');
  const [error, setError] = useState('');
  function handle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const form = new FormData(event.currentTarget);
    const data: Record<string, unknown> = { ...original, type };
    const meta = [
      ['title', 'Título', 'text'],
      ['location', 'Localização', 'text'],
      ['priceCents', 'Preço (€)', 'money'],
      ['url', 'Ligação original', 'url'],
      ['photoUrl', 'Fotografia autorizada (URL)', 'url'],
      ['lat', 'Latitude', 'number'],
      ['lng', 'Longitude', 'number'],
      ['approximate', 'Coordenadas aproximadas', 'boolean'],
      ...detailFields[type],
    ] as const;
    for (const [name, , input] of meta) {
      const raw = String(form.get(name) ?? '').trim();
      if (!raw) {
        if (original?.[name as keyof Fields] != null) data[name] = null;
        continue;
      }
      if (input === 'boolean') data[name] = raw === 'true';
      else if (input === 'money') data[name] = Math.round(Number(raw) * 100);
      else if (input === 'number') data[name] = Number(raw);
      else data[name] = raw;
    }
    const photos = String(form.get('photoUrls') ?? '')
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (photos.length || original?.photoUrls?.length) data.photoUrls = photos;
    if (original?.type && original.type !== type)
      for (const [key] of detailFields[original.type])
        if (
          !(detailFields[type] as readonly (readonly string[])[]).some(
            ([k]) => k === key,
          )
        )
          data[key] = null;
    if (data.url && typeof data.url === 'string') {
      const result = url.safeParse(data.url);
      if (!result.success) {
        setError('Indique uma ligação HTTP(S) válida.');
        return;
      }
    }
    const parsed = fieldsSchema.safeParse(data);
    if (!parsed.success) {
      setError(
        parsed.error.issues
          .map((i) => `${i.path.join('.')} · ${i.message}`)
          .join('\n'),
      );
      return;
    }
    void onSave(parsed.data);
  }
  function input(name: keyof Fields, label: string, kind: string) {
    const originalValue = original?.[name];
    const value =
      originalValue == null
        ? ''
        : kind === 'money'
          ? String(Number(originalValue) / 100)
          : String(originalValue);
    const options =
      kind === 'boolean'
        ? [
            ['true', 'Sim'],
            ['false', 'Não'],
          ]
        : kind === 'feasibility'
          ? [
              ['confirmed', 'Confirmada'],
              ['unconfirmed', 'Por confirmar'],
            ]
          : kind === 'condition'
            ? [
                ['new', 'Novo'],
                ['construction', 'Em construção'],
                ['used', 'Usado'],
              ]
            : null;
    return (
      <label key={name}>
        {label}
        {options ? (
          <select name={name} defaultValue={value}>
            <option value="">Desconhecido</option>
            {options.map(([key, value]) => (
              <option key={key} value={key}>
                {value}
              </option>
            ))}
          </select>
        ) : (
          <input
            name={name}
            defaultValue={value}
            type={kind === 'money' || kind === 'number' ? 'number' : kind}
            step={
              kind === 'money' ? '0.01' : kind === 'number' ? 'any' : undefined
            }
            min={kind === 'money' ? 0 : undefined}
            maxLength={kind === 'url' ? 2048 : 300}
            required={name === 'title' || name === 'location'}
          />
        )}
      </label>
    );
  }
  return (
    <form onSubmit={handle}>
      <div className="form-grid">
        <label>
          Tipo
          <select
            name="type"
            value={type}
            onChange={(e) => setType(e.target.value as Kind)}
          >
            <option value="land">Terreno</option>
            <option value="apartment">Apartamento</option>
          </select>
        </label>
        {input('title', 'Título', 'text')}
        {input('location', 'Localização', 'text')}
        {input('priceCents', 'Preço (€)', 'money')}
        {input('url', 'Ligação original', 'url')}
        {input('photoUrl', 'Fotografia autorizada (URL)', 'url')}
        {input('lat', 'Latitude', 'number')}
        {input('lng', 'Longitude', 'number')}
        {input('approximate', 'Coordenadas aproximadas', 'boolean')}
        <label className="form-wide">
          Fotografias adicionais autorizadas (uma URL por linha)
          <textarea
            name="photoUrls"
            rows={2}
            maxLength={16392}
            defaultValue={original?.photoUrls?.join('\n')}
          />
        </label>
        {detailFields[type].map(([name, label, kind]) =>
          input(name, label, kind),
        )}
      </div>
      {demo && (
        <p className="muted">
          Os dados fictícios da demonstração são só de leitura.
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <Button type="button" onClick={cancel}>
          Cancelar
        </Button>
        <Button variant="primary" disabled={busy}>
          Guardar imóvel
        </Button>
      </div>
    </form>
  );
}
const lisbon = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Lisbon',
  dateStyle: 'short',
  timeStyle: 'short',
});
function Entries({
  kind,
  label,
  items,
  disabled,
  demo,
  add,
  check,
  remove,
}: {
  kind: Entry['kind'];
  label: string;
  items: Entry[];
  disabled: boolean;
  demo: boolean;
  add: (
    body: string,
    eventAt: string | null,
    amount: number | null,
  ) => Promise<unknown>;
  check: (e: Entry) => void;
  remove: (e: Entry) => void;
}) {
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    const form = new FormData(e.currentTarget),
      raw = String(form.get('event') ?? '');
    let stamp: string | null = null;
    if (raw) {
      const naive = Date.parse(raw + 'Z');
      const options = [naive, naive - 3600000].filter(
        (candidate) => lisbon.format(candidate).replace(' ', 'T') === raw,
      );
      if (options.length !== 1) {
        setError('Escolha uma hora inequívoca no fuso de Lisboa.');
        return;
      }
      stamp = new Date(options[0]).toISOString();
    }
    const amount = String(form.get('amount') ?? '');
    if (
      await add(
        String(form.get('body')),
        stamp,
        amount ? Math.round(Number(amount) * 100) : null,
      )
    )
      setAdding(false);
  }
  return (
    <section className="detail-section">
      <h3>{label}</h3>
      {items.length ? (
        <ul>
          {[...items]
            .sort((a, b) => b.created_at.localeCompare(a.created_at))
            .map((e) => (
              <li key={e.id} className="entry">
                <div>
                  {kind === 'check' ? (
                    <label className="check-label">
                      <input
                        type="checkbox"
                        checked={e.done}
                        onChange={() => check(e)}
                        disabled={disabled}
                      />
                      {e.body}
                    </label>
                  ) : (
                    <span className="preserve">{e.body}</span>
                  )}
                  <small>
                    {e.event_at
                      ? dateTime(e.event_at) + ' (Lisboa)'
                      : date(e.created_at)}{' '}
                    {e.amount_cents != null ? '· ' + euro(e.amount_cents) : ''}
                  </small>
                </div>
                {!demo && (
                  <Button
                    variant="ghost"
                    disabled={disabled}
                    onClick={() => remove(e)}
                    aria-label={`Remover ${e.body}`}
                  >
                    <Trash2 size={15} />
                  </Button>
                )}
              </li>
            ))}
        </ul>
      ) : (
        <p className="muted">Sem registos.</p>
      )}
      {!demo && !adding && (
        <Button disabled={disabled} onClick={() => setAdding(true)}>
          <Plus size={15} /> Adicionar
        </Button>
      )}
      {adding && (
        <form onSubmit={send}>
          <label>
            {kind === 'note' ? 'Nota' : 'Descrição'}
            <textarea name="body" maxLength={4000} required rows={2} />
          </label>
          {kind === 'visit' && (
            <label>
              Data e hora em Lisboa
              <input type="datetime-local" name="event" required />
            </label>
          )}
          {kind === 'offer' && (
            <label>
              Valor (€)
              <input
                type="number"
                name="amount"
                min="0"
                max="10000000"
                step="0.01"
                required
              />
            </label>
          )}
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          <div className="actions">
            <Button type="button" onClick={() => setAdding(false)}>
              Cancelar
            </Button>
            <Button variant="primary" disabled={disabled}>
              Guardar
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
