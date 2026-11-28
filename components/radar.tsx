'use client';
import {
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import dynamic from 'next/dynamic';
import {
  Building2,
  LayoutDashboard,
  Columns3,
  Map as MapIcon,
  PanelsTopLeft,
  Settings2,
  Plus,
  Search,
  SlidersHorizontal,
  MapPin,
  LandPlot,
  House,
  ArrowDownRight,
  NotebookPen,
  CalendarDays,
  Sun,
  Moon,
  LogOut,
  GripVertical,
  LayoutList,
  Inbox,
  RefreshCw,
  X,
  BarChart3,
  Upload,
  Download,
  ArrowRight,
  Menu,
} from 'lucide-react';
import {
  DndContext,
  KeyboardSensor,
  TouchSensor,
  MouseSensor,
  useDroppable,
  useSensor,
  useSensors,
  rectIntersection,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  useSortable,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { Button } from '@/components/ui/button';
import { signOut } from '@/app/actions';
import {
  date,
  drop,
  euro,
  fields,
  kindLabel,
  rate,
  relevantArea,
  statuses,
  type Dataset,
  type Fields,
  type ImportResult,
  type Property,
  type Status,
} from '@/lib/model';
import { batch, mutation } from '@/lib/validation';
import { PropertyDialog } from './property';
const MapView = dynamic(() => import('./map'), {
  ssr: false,
  loading: () => <p role="status">A carregar o mapa…</p>,
});
const nav = [
  ['dashboard', 'Dashboard', LayoutDashboard],
  ['board', 'Board', Columns3],
  ['properties', 'Imóveis', Building2],
  ['map', 'Mapa', MapIcon],
  ['compare', 'Comparador', PanelsTopLeft],
  ['settings', 'Configurações', Settings2],
] as const;
type View = (typeof nav)[number][0];
export type Save = (body: unknown) => Promise<Record<string, unknown>>;
const normalized = (value: string) =>
  value
    .trim()
    .toLocaleLowerCase('pt-PT')
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
const propertiesSort = (a: Property, b: Property) =>
  a.position - b.position || a.id.localeCompare(b.id);
function StatusSelect({
  value,
  onChange,
  label = 'Estado',
}: {
  value: Status;
  onChange: (s: Status) => void;
  label?: string;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value as Status)}
    >
      {statuses.map((s) => (
        <option key={s.id} value={s.id}>
          {s.label}
        </option>
      ))}
    </select>
  );
}
function Photo({ f }: { f: Fields }) {
  const Icon = f.type === 'land' ? LandPlot : Building2;
  return (
    <div className={`card-photo ${f.type}`}>
      {f.photoUrl ? (
        <div
          className="photo-img"
          style={{
            backgroundImage: `url("${encodeURI(f.photoUrl).replaceAll('"', '%22')}")`,
          }}
          role="img"
          aria-label={f.title}
        />
      ) : (
        <Icon size={40} strokeWidth={1.2} aria-hidden="true" />
      )}
      <span className="type-chip">
        <Icon size={12} />
        {kindLabel(f.type)}
      </span>
    </div>
  );
}
function Card({
  p,
  prices,
  onOpen,
  disabled,
}: {
  p: Property;
  prices: Dataset['prices'];
  onOpen: () => void;
  disabled: boolean;
}) {
  const f = fields(p),
    delta = drop(prices, p.id);
  const {
    setNodeRef,
    setActivatorNodeRef,
    attributes,
    listeners,
    transform,
    isDragging,
  } = useSortable({ id: p.id, disabled });
  return (
    <article
      ref={setNodeRef}
      className={`property-card ${isDragging ? 'dragging' : ''}`}
      style={{
        transform: transform
          ? `translate3d(${transform.x}px,${transform.y}px,0)`
          : undefined,
      }}
    >
      <Photo f={f} />
      {!disabled && (
        <button
          className="grip"
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={`Mover ${f.title}`}
        >
          <GripVertical size={17} />
        </button>
      )}
      <button className="card-main" onClick={onOpen}>
        <strong>{f.title}</strong>
        <span className="location">
          <MapPin size={14} />
          {f.location}
        </span>
        <span className="card-price">
          <b>{euro(f.priceCents)}</b>
          {delta && (
            <small>
              <ArrowDownRight size={13} />
              {euro(delta)}
            </small>
          )}
        </span>
        <span className="card-area">
          {relevantArea(f)
            ? `${relevantArea(f)?.toLocaleString('pt-PT')} m² ${f.type === 'land' ? 'totais' : 'úteis'}`
            : 'Área por confirmar'}
          {rate(f) != null && ` · ${euro(rate(f))}/m²`}
        </span>
        <span className="card-foot">
          <span title={f.source ?? 'Manual'}>{f.source ?? 'Manual'}</span>
          <time dateTime={p.first_seen}>{date(p.first_seen)}</time>
        </span>
      </button>
      {f.score != null && (
        <span className="score" title="Avaliação indicativa">
          {f.score}
          <span>/100</span>
        </span>
      )}
    </article>
  );
}
function Lane({
  status,
  items,
  children,
}: {
  status: (typeof statuses)[number];
  items: Property[];
  children: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status.id });
  return (
    <section
      className={`lane ${isOver ? 'over' : ''}`}
      ref={setNodeRef}
      style={{ '--lane-color': status.color } as React.CSSProperties}
      aria-label={status.label}
    >
      <h2 className="lane-head">
        <i />
        {status.label}
        <span>{items.length}</span>
      </h2>
      <SortableContext
        items={items.map((p) => p.id)}
        strategy={verticalListSortingStrategy}
      >
        {items.length ? (
          children
        ) : (
          <div className="empty-lane">
            <Inbox size={21} strokeWidth={1.4} />
            <span>Sem imóveis</span>
          </div>
        )}
      </SortableContext>
    </section>
  );
}
export function Radar({
  initial,
  workspace,
  email,
  integrated,
  demo = false,
}: {
  initial: Dataset;
  workspace: string;
  email: string;
  integrated: boolean;
  demo?: boolean;
}) {
  const [data, setData] = useState(initial);
  const [view, setView] = useState<View>('board');
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('');
  const [zone, setZone] = useState('');
  const [state, setState] = useState('');
  const [maximum, setMaximum] = useState('');
  const [score, setScore] = useState('');
  const [sort, setSort] = useState('position');
  const [onlyNew, setOnlyNew] = useState(false);
  const [filters, setFilters] = useState(false);
  const [list, setList] = useState(false);
  const [menu, setMenu] = useState(false);
  const [opened, setOpened] = useState<string | null>(null);
  const [compare, setCompare] = useState<string[]>([]);
  const [last, setLast] = useState(0);
  const [notice, setNotice] = useState<{
    text: string;
    error?: boolean;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [dark, setDark] = useState(false);
  const storageKey = `radar-last-${email || 'demo'}`;
  useEffect(() => {
    const previous = Number(localStorage.getItem(storageKey) || 0);
    const frame = requestAnimationFrame(() => {
      setLast(previous);
      setDark(document.documentElement.dataset.theme === 'dark');
    });
    localStorage.setItem(storageKey, String(Date.now()));
    return () => cancelAnimationFrame(frame);
  }, [storageKey]);
  const newCount = data.properties.filter(
    (p) => p.status !== 'archived' && Date.parse(p.first_seen) > last,
  ).length;
  const selected =
    opened && opened !== 'new'
      ? data.properties.find((p) => p.id === opened)
      : undefined;
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 180, tolerance: 8 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const visible = useMemo(
    () =>
      data.properties
        .filter((p) => {
          const f = fields(p);
          return (
            (!query ||
              normalized([f.title, f.location, f.source].join(' ')).includes(
                normalized(query),
              )) &&
            (!kind || f.type === kind) &&
            (!zone || f.location === zone) &&
            (!state || p.status === state) &&
            (!maximum ||
              (f.priceCents != null &&
                f.priceCents <= Number(maximum) * 100)) &&
            (!score || (f.score != null && f.score >= Number(score))) &&
            (!onlyNew ||
              (p.status !== 'archived' && Date.parse(p.first_seen) > last))
          );
        })
        .sort((a, b) => {
          const af = fields(a),
            bf = fields(b);
          if (sort === 'price')
            return (
              (af.priceCents ?? Infinity) - (bf.priceCents ?? Infinity) ||
              propertiesSort(a, b)
            );
          if (sort === 'date')
            return (
              b.first_seen.localeCompare(a.first_seen) || propertiesSort(a, b)
            );
          if (sort === 'score')
            return (bf.score ?? -1) - (af.score ?? -1) || propertiesSort(a, b);
          return propertiesSort(a, b);
        }),
    [
      data.properties,
      query,
      kind,
      zone,
      state,
      maximum,
      score,
      onlyNew,
      last,
      sort,
    ],
  );
  async function refresh() {
    if (demo) return;
    const res = await fetch('/api/radar', { cache: 'no-store' });
    if (!res.ok) throw new Error('Não foi possível atualizar os dados.');
    setData(await res.json());
  }
  const save: Save = async (body) => {
    if (demo)
      throw new Error(
        'A demonstração usa registos fictícios e é só de leitura.',
      );
    setNotice(null);
    let result;
    try {
      const res = await fetch('/api/radar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      result = await res.json();
      if (!res.ok) throw new Error(result.error || 'Não foi possível guardar.');
    } catch (error) {
      setNotice({
        text:
          error instanceof Error ? error.message : 'Não foi possível guardar.',
        error: true,
      });
      throw error;
    }
    try {
      await refresh();
      setNotice({ text: 'Alteração guardada.' });
    } catch {
      setNotice({
        text: 'Alteração guardada. Atualize o quadro para ver os dados mais recentes.',
        error: true,
      });
    }
    return result;
  };
  function changeView(tab: View) {
    setView(tab);
    setMenu(false);
  }
  function toggleTheme() {
    const next = !dark;
    setDark(next);
    document.documentElement.dataset.theme = next ? 'dark' : 'light';
    document.cookie = `radar_theme=${next ? 'dark' : 'light'}; Path=/; Max-Age=31536000; SameSite=Lax`;
  }
  function move(p: string, status: Status, before?: string) {
    if (demo) return;
    void save({ action: 'move', id: p, status, before }).catch(() => {});
  }
  function drag({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const target = data.properties.find((p) => p.id === over.id);
    const origin = data.properties.find((p) => p.id === active.id);
    if (!origin) return;
    if (!target) {
      const lane = statuses.find((s) => s.id === over.id);
      if (lane) move(origin.id, lane.id);
      return;
    }
    const next = visible.filter(
      (p) => p.status === target.status && p.id !== origin.id,
    );
    const after =
      origin.status === target.status && origin.position < target.position;
    move(
      origin.id,
      target.status,
      after
        ? next[next.findIndex((p) => p.id === target.id) + 1]?.id
        : target.id,
    );
  }
  function manualRefresh() {
    setBusy(true);
    void refresh()
      .then(() => setNotice({ text: 'Dados atualizados.' }))
      .catch(() =>
        setNotice({ text: 'Não foi possível atualizar.', error: true }),
      )
      .finally(() => setBusy(false));
  }
  const subtitle = {
    board: 'Acompanhe os imóveis em cada etapa da procura.',
    properties: 'Consulte e filtre os imóveis do vosso espaço.',
    map: 'Explore os imóveis com coordenadas registadas.',
    compare: 'Consulte os atributos de dois a quatro imóveis lado a lado.',
    settings: 'Gira os critérios, os dados e o acesso partilhado.',
    dashboard: 'Veja o que mudou desde a sua última visita.',
  }[view];
  return (
    <div className="shell">
      <aside className={`sidebar ${menu ? 'mobile-open' : ''}`}>
        <div className="brand">
          <span className="logo">
            <Building2 size={20} />
          </span>
          <div>
            <b>Radar Imobiliário</b>
            <small>Espaço privado</small>
          </div>
        </div>
        <div className="workspace">
          <span>
            <House size={16} />
          </span>
          <div>
            <b>{workspace}</b>
            <small>{demo ? 'Demonstração' : 'Espaço partilhado'}</small>
          </div>
        </div>
        <nav aria-label="Navegação principal">
          {nav.map(([id, label, Icon]) => (
            <button
              key={id}
              className={view === id ? 'active' : ''}
              aria-current={view === id ? 'page' : undefined}
              onClick={() => changeView(id)}
            >
              <Icon size={18} />
              {label}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button className="theme-btn" onClick={toggleTheme}>
            {dark ? <Sun size={18} /> : <Moon size={18} />}{' '}
            {dark ? 'Modo claro' : 'Modo escuro'}
          </button>
          {email && (
            <form action={signOut}>
              <button className="theme-btn" title={email}>
                <LogOut size={17} /> Terminar sessão
              </button>
            </form>
          )}
          <div className="profile">
            <span>{email ? email[0].toUpperCase() : 'RI'}</span>
            <div>
              <b>{email || 'Radar Imobiliário'}</b>
              <small>{demo ? 'Dados fictícios' : 'Conta privada'}</small>
            </div>
          </div>
        </div>
      </aside>
      <main className="main">
        <div className="topbar">
          <div>
            <Button
              variant="ghost"
              className="mobile-menu"
              aria-label="Abrir navegação"
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              <Menu size={20} />
            </Button>
            <span>{workspace}</span>
            <span className="slash">/</span>
            <b>{nav.find((n) => n[0] === view)?.[1]}</b>
          </div>
          <span className="top-status">
            <i />
            {demo ? 'Dados fictícios' : 'Acesso privado'}
          </span>
        </div>
        <div className="content">
          <header className="page-head">
            <div>
              <h1>
                {view === 'board'
                  ? 'Board de imóveis'
                  : nav.find((n) => n[0] === view)?.[1]}
              </h1>
              <p>{subtitle}</p>
            </div>
            <div className="actions">
              {!demo && (
                <Button
                  aria-label="Atualizar dados"
                  title="Atualizar dados"
                  disabled={busy}
                  onClick={manualRefresh}
                >
                  <RefreshCw size={17} />
                </Button>
              )}
              <Button variant="primary" onClick={() => setOpened('new')}>
                <Plus size={18} /> Imóvel
              </Button>
            </div>
          </header>
          {demo && (
            <p className="demo-banner">
              Demonstração com dados e imagens fictícios.
            </p>
          )}
          {notice && (
            <div
              className={`notice ${notice.error ? 'error' : ''}`}
              role={notice.error ? 'alert' : 'status'}
            >
              {notice.text}
              <Button
                variant="ghost"
                aria-label="Fechar aviso"
                onClick={() => setNotice(null)}
              >
                <X size={16} />
              </Button>
            </div>
          )}
          {['board', 'properties', 'map'].includes(view) && (
            <>
              {view === 'board' && (
                <div className="summary">
                  <span>
                    <Building2 size={16} /> <b>{data.properties.length}</b>{' '}
                    imóveis
                  </span>
                  <button
                    aria-pressed={onlyNew}
                    onClick={() => setOnlyNew(!onlyNew)}
                  >
                    <i /> <b>{newCount}</b> novos desde a última visita
                  </button>
                </div>
              )}
              <div className="toolbar">
                <label className="search">
                  <Search size={17} />
                  <input
                    aria-label="Pesquisar imóveis"
                    placeholder="Pesquisar imóveis…"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
                <select
                  aria-label="Tipo de imóvel"
                  value={kind}
                  onChange={(e) => setKind(e.target.value)}
                >
                  <option value="">Todos os tipos</option>
                  <option value="land">Terrenos</option>
                  <option value="apartment">Apartamentos</option>
                </select>
                <select
                  aria-label="Zona"
                  value={zone}
                  onChange={(e) => setZone(e.target.value)}
                >
                  <option value="">Todas as zonas</option>
                  {[...new Set(data.properties.map((p) => fields(p).location))]
                    .sort()
                    .map((z) => (
                      <option key={z}>{z}</option>
                    ))}
                </select>
                <Button
                  aria-expanded={filters}
                  onClick={() => setFilters(!filters)}
                >
                  <SlidersHorizontal size={16} /> Filtros
                </Button>
                <div className="toolbar-end">
                  <select
                    aria-label="Ordenar imóveis"
                    value={sort}
                    onChange={(e) => setSort(e.target.value)}
                  >
                    <option value="position">Posição manual</option>
                    <option value="score">Relevância</option>
                    <option value="price">Preço</option>
                    <option value="date">Mais recentes</option>
                  </select>
                  {view === 'board' && (
                    <div className="view-toggle">
                      <Button
                        aria-label="Quadro"
                        aria-pressed={!list}
                        onClick={() => setList(false)}
                      >
                        <Columns3 size={17} />
                      </Button>
                      <Button
                        aria-label="Lista"
                        aria-pressed={list}
                        onClick={() => setList(true)}
                      >
                        <LayoutList size={17} />
                      </Button>
                    </div>
                  )}
                </div>
              </div>
              {filters && (
                <div className="advanced panel">
                  <label>
                    Preço máximo (€)
                    <input
                      type="number"
                      min="0"
                      value={maximum}
                      onChange={(e) => setMaximum(e.target.value)}
                    />
                  </label>
                  <label>
                    Avaliação mínima
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={score}
                      onChange={(e) => setScore(e.target.value)}
                    />
                  </label>
                  <label>
                    Estado
                    <select
                      value={state}
                      onChange={(e) => setState(e.target.value)}
                    >
                      <option value="">Todos os estados</option>
                      {statuses.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="check-label">
                    <input
                      type="checkbox"
                      checked={onlyNew}
                      onChange={(e) => setOnlyNew(e.target.checked)}
                    />{' '}
                    Só novidades
                  </label>
                  <Button
                    onClick={() => {
                      setMaximum('');
                      setScore('');
                      setState('');
                      setOnlyNew(false);
                      setKind('');
                      setZone('');
                      setQuery('');
                    }}
                  >
                    Limpar
                  </Button>
                </div>
              )}
            </>
          )}
          {view === 'board' && !list && (
            <div
              className="board-scroll"
              tabIndex={0}
              aria-label="Quadro de imóveis"
            >
              <DndContext
                sensors={sensors}
                collisionDetection={rectIntersection}
                onDragEnd={drag}
                accessibility={{
                  screenReaderInstructions: {
                    draggable:
                      'Prima Espaço para pegar, use as setas para mover e prima Espaço para largar. Prima Escape para cancelar. Também pode mudar o estado na ficha.',
                  },
                }}
              >
                <div className="board">
                  {statuses.map((status) => {
                    const items = visible.filter((p) => p.status === status.id);
                    return (
                      <Lane key={status.id} status={status} items={items}>
                        {items.map((p) => (
                          <Card
                            key={p.id}
                            p={p}
                            prices={data.prices}
                            onOpen={() => setOpened(p.id)}
                            disabled={demo || sort !== 'position'}
                          />
                        ))}
                      </Lane>
                    );
                  })}
                </div>
              </DndContext>
            </div>
          )}
          {(view === 'properties' || (view === 'board' && list)) && (
            <div className="panel table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Imóvel</th>
                    <th>Zona</th>
                    <th>Preço</th>
                    <th>Área</th>
                    <th>Estado</th>
                    <th>Comparar</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((p) => {
                    const f = fields(p);
                    return (
                      <tr key={p.id}>
                        <td>
                          <button
                            className="text-link"
                            onClick={() => setOpened(p.id)}
                          >
                            {f.title}
                          </button>
                          <small>{kindLabel(f.type)}</small>
                        </td>
                        <td>{f.location}</td>
                        <td>{euro(f.priceCents)}</td>
                        <td>{relevantArea(f) ?? '—'}</td>
                        <td>
                          {demo ? (
                            statuses.find((s) => s.id === p.status)?.label
                          ) : (
                            <StatusSelect
                              value={p.status}
                              onChange={(s) => move(p.id, s)}
                            />
                          )}
                        </td>
                        <td>
                          <input
                            type="checkbox"
                            aria-label={`Comparar ${f.title}`}
                            checked={compare.includes(p.id)}
                            disabled={
                              compare.length >= 4 && !compare.includes(p.id)
                            }
                            onChange={() =>
                              setCompare(
                                compare.includes(p.id)
                                  ? compare.filter((i) => i !== p.id)
                                  : [...compare, p.id],
                              )
                            }
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!visible.length && (
                <p className="empty">Nenhum imóvel corresponde aos filtros.</p>
              )}
            </div>
          )}
          {view === 'map' && (
            <MapView properties={visible} onOpen={setOpened} />
          )}
          {view === 'dashboard' && (
            <Dashboard
              data={data}
              newCount={newCount}
              onBoard={() => changeView('board')}
              onOpen={setOpened}
            />
          )}
          {view === 'compare' && (
            <Compare
              data={data}
              selected={compare}
              setSelected={setCompare}
              onOpen={setOpened}
            />
          )}
          {view === 'settings' && (
            <Preferences
              data={data}
              demo={demo}
              integrated={integrated}
              save={save}
            />
          )}
        </div>
      </main>
      {opened && (
        <PropertyDialog
          key={opened}
          property={selected}
          dataset={data}
          save={save}
          close={() => setOpened(null)}
          demo={demo}
        />
      )}
    </div>
  );
}
function Dashboard({
  data,
  newCount,
  onBoard,
  onOpen,
}: {
  data: Dataset;
  newCount: number;
  onBoard: () => void;
  onOpen: (id: string) => void;
}) {
  const [now] = useState(() => Date.now());
  const visits = data.entries
    .filter(
      (e) => e.kind === 'visit' && e.event_at && Date.parse(e.event_at) > now,
    )
    .sort((a, b) => a.event_at!.localeCompare(b.event_at!));
  const metrics = [
    ['Imóveis', data.properties.length, Building2],
    ['Novos desde a última visita', newCount, Inbox],
    [
      'Com interesse',
      data.properties.filter((p) => p.status === 'interested').length,
      House,
    ],
    ['Visitas futuras', visits.length, CalendarDays],
    [
      'Descidas de preço',
      data.properties.filter((p) => drop(data.prices, p.id)).length,
      ArrowDownRight,
    ],
  ] as const;
  return (
    <>
      <div className="metrics">
        {metrics.map(([label, value, Icon]) => (
          <section className="panel metric" key={label}>
            <Icon size={21} />
            <b>{value}</b>
            <span>{label}</span>
          </section>
        ))}
      </div>
      <div className="dashboard-grid">
        <section className="panel section">
          <h2>
            <BarChart3 size={19} /> Distribuição por estado
          </h2>
          {statuses.map((s) => {
            const count = data.properties.filter(
              (p) => p.status === s.id,
            ).length;
            return (
              <div className="distribution" key={s.id}>
                <span>{s.label}</span>
                <div>
                  <div
                    style={{
                      width: `${(count / Math.max(data.properties.length, 1)) * 100}%`,
                      background: s.color,
                    }}
                  />
                </div>
                <b>{count}</b>
              </div>
            );
          })}
          <Button onClick={onBoard}>
            Abrir Board <ArrowRight size={16} />
          </Button>
        </section>
        <section className="panel section">
          <h2>
            <NotebookPen size={19} /> Atividade recente
          </h2>
          {data.activity.length ? (
            <ul>
              {[...data.activity]
                .sort((a, b) => b.created_at.localeCompare(a.created_at))
                .slice(0, 8)
                .map((a) => (
                  <li key={a.id}>
                    {a.property_id ? (
                      <button
                        className="text-link"
                        onClick={() => onOpen(a.property_id!)}
                      >
                        {a.label}
                      </button>
                    ) : (
                      a.label
                    )}
                    <small>{date(a.created_at)}</small>
                  </li>
                ))}
            </ul>
          ) : (
            <p className="muted">Ainda não há atividade.</p>
          )}
        </section>
        <section className="panel section">
          <h2>
            <CalendarDays size={19} /> Próximas visitas
          </h2>
          {visits.length ? (
            <ul>
              {visits.map((v) => (
                <li key={v.id}>
                  <button
                    className="text-link"
                    onClick={() => onOpen(v.property_id)}
                  >
                    {v.body}
                  </button>
                  <small>{date(v.event_at!)}</small>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Ainda não há visitas marcadas.</p>
          )}
        </section>
      </div>
    </>
  );
}
function Compare({
  data,
  selected,
  setSelected,
  onOpen,
}: {
  data: Dataset;
  selected: string[];
  setSelected: (s: string[]) => void;
  onOpen: (id: string) => void;
}) {
  const items = selected.flatMap((id) =>
    data.properties.filter((p) => p.id === id),
  );
  const same =
    items.length > 1 &&
    items.every((p) => fields(p).type === fields(items[0]).type);
  const labels: [string, (f: Fields) => string][] = [
    ['Tipo', (f) => kindLabel(f.type)],
    ['Zona', (f) => f.location],
    ['Preço', (f) => euro(f.priceCents)],
    [
      'Área total do terreno',
      (f) => (f.totalAreaM2 ? `${f.totalAreaM2} m²` : '—'),
    ],
    ['Implantação', (f) => (f.footprintM2 ? `${f.footprintM2} m²` : '—')],
    [
      'Área útil do apartamento',
      (f) => (f.usefulAreaM2 ? `${f.usefulAreaM2} m²` : '—'),
    ],
    [
      'Área bruta do apartamento',
      (f) => (f.grossAreaM2 ? `${f.grossAreaM2} m²` : '—'),
    ],
    ['Tipologia', (f) => f.typology ?? '—'],
    ['Avaliação indicativa', (f) => (f.score == null ? '—' : `${f.score}/100`)],
  ];
  if (same)
    labels.splice(3, 0, [
      fields(items[0]).type === 'land'
        ? '€/m² de terreno'
        : '€/m² de área útil',
      (f) => euro(rate(f)),
    ]);
  return (
    <>
      <section className="panel section">
        <h2>Selecionar imóveis</h2>
        <div className="choices">
          {data.properties.map((p) => (
            <label key={p.id} className="check-label">
              <input
                type="checkbox"
                checked={selected.includes(p.id)}
                disabled={selected.length >= 4 && !selected.includes(p.id)}
                onChange={() =>
                  setSelected(
                    selected.includes(p.id)
                      ? selected.filter((i) => i !== p.id)
                      : [...selected, p.id],
                  )
                }
              />
              {fields(p).title}
            </label>
          ))}
        </div>
        {items.length < 2 && (
          <p className="muted">
            Selecione pelo menos dois imóveis para ver a comparação.
          </p>
        )}
      </section>
      {items.length >= 2 && (
        <div className="panel table-wrap comparison">
          <table>
            <thead>
              <tr>
                <th>Atributo</th>
                {items.map((p) => (
                  <th key={p.id}>
                    <button className="text-link" onClick={() => onOpen(p.id)}>
                      {fields(p).title}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {labels.map(([label, fn]) => {
                const values = items.map((p) => fn(fields(p)));
                return (
                  <tr
                    className={
                      new Set(values.filter((v) => v !== '—')).size > 1
                        ? 'different'
                        : ''
                    }
                    key={label}
                  >
                    <th>{label}</th>
                    {values.map((v, i) => (
                      <td key={items[i].id}>{v}</td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
function download(name: string, content: string, type: string) {
  const href = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = href;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}
function Preferences({
  data,
  demo,
  integrated,
  save,
}: {
  data: Dataset;
  demo: boolean;
  integrated: boolean;
  save: Save;
}) {
  const [input, setInput] = useState('');
  const [criteria, setCriteria] = useState(data.criteria);
  const [preview, setPreview] = useState<ReturnType<typeof batch.parse> | null>(
    null,
  );
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  function validate(e: FormEvent) {
    e.preventDefault();
    setPreview(null);
    setResult(null);
    setError('');
    try {
      if (new TextEncoder().encode(input).length > 524288)
        throw new Error('O ficheiro excede 512 KiB.');
      const candidate = JSON.parse(input);
      const parsed = batch.safeParse(candidate);
      if (!parsed.success)
        throw new Error(
          parsed.error.issues
            .map((i) => `${i.path.join('.')} · ${i.message}`)
            .join('\n'),
        );
      setPreview(parsed.data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'JSON inválido.');
    }
  }
  const shown = result ?? data.latest?.result;
  const csv = (value: unknown) => {
    const s = String(value ?? '');
    return (
      '"' +
      (/^[=+@\-\t\r\n]/.test(s) ? "'" : '') +
      s.replaceAll('"', '""') +
      '"'
    );
  };
  return (
    <div className="dashboard-grid">
      <section className="panel section">
        <h2>
          <Settings2 size={19} /> Critérios de procura
        </h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save({ action: 'criteria', value: criteria }).catch(() => {});
          }}
        >
          <label>
            Critérios partilhados
            <textarea
              rows={10}
              maxLength={10000}
              value={criteria}
              onChange={(e) => setCriteria(e.target.value)}
            />
          </label>
          <Button variant="primary" disabled={demo}>
            Guardar critérios
          </Button>
        </form>
      </section>
      <section className="panel section">
        <h2>
          <Upload size={19} /> Importar JSON
        </h2>
        <form onSubmit={validate}>
          <label>
            Ficheiro JSON
            <input
              type="file"
              accept=".json,application/json"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setPreview(null);
                setError('');
                if (file.size > 524288) {
                  setError('O ficheiro excede 512 KiB.');
                  return;
                }
                setInput(await file.text());
              }}
            />
          </label>
          <label>
            Conteúdo
            <textarea
              rows={6}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                setPreview(null);
              }}
              placeholder='{"schemaVersion":1,"runId":"…","observedAt":"…","items":[]}'
            />
          </label>
          <Button>Validar e pré-visualizar</Button>
        </form>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {preview && (
          <div className="preview">
            <h3>{preview.items.length} anúncios válidos</h3>
            <ul>
              {preview.items.map((v, i) => (
                <li key={i}>
                  {v.title}
                  <small>
                    {v.location} · {euro(v.priceCents)}
                  </small>
                </li>
              ))}
            </ul>
            <Button
              variant="primary"
              disabled={demo || pending}
              onClick={async () => {
                setPending(true);
                setError('');
                const parsed = mutation.parse({
                  action: 'import',
                  batch: preview,
                });
                try {
                  setResult((await save(parsed)) as unknown as ImportResult);
                  setPreview(null);
                } catch (e) {
                  setError(
                    e instanceof Error ? e.message : 'Falha na importação.',
                  );
                } finally {
                  setPending(false);
                }
              }}
            >
              Confirmar importação
            </Button>
          </div>
        )}
      </section>
      <section className="panel section">
        <h2>
          <Download size={19} /> Exportar dados
        </h2>
        <div className="actions">
          <Button
            onClick={() =>
              download(
                'radar.json',
                JSON.stringify(
                  { version: 1, exportedAt: new Date().toISOString(), ...data },
                  null,
                  2,
                ),
                'application/json',
              )
            }
          >
            Exportar JSON
          </Button>
          <Button
            onClick={() =>
              download(
                'radar.csv',
                '\uFEFF' +
                  [
                    'Título,Zona,Tipo,Preço (€),Estado',
                    ...data.properties.map((p) => {
                      const f = fields(p);
                      return [
                        f.title,
                        f.location,
                        kindLabel(f.type),
                        f.priceCents == null ? '' : f.priceCents / 100,
                        statuses.find((s) => s.id === p.status)?.label,
                      ]
                        .map(csv)
                        .join(',');
                    }),
                  ].join('\r\n'),
                'text/csv;charset=utf-8',
              )
            }
          >
            Exportar CSV
          </Button>
        </div>
      </section>
      <section className="panel section">
        <h2>
          <RefreshCw size={19} /> Integração Radar
        </h2>
        <p>
          {integrated
            ? 'Credencial configurada. Entrega automática por verificar.'
            : 'Importação manual disponível. Endpoint automático por configurar.'}
        </p>
        {data.latest && (
          <p>Última importação em {date(data.latest.created_at)}.</p>
        )}
        {shown && (
          <p role="status">
            {shown.created} criados · {shown.updated} atualizados ·{' '}
            {shown.priceChanges} preços alterados · {shown.possibleDuplicates}{' '}
            possíveis duplicados · {shown.suppressed} suprimidos · {shown.older}{' '}
            antigos · {shown.sourceErrors ?? 0} erros de fonte
            {shown.replayed ? ' · execução repetida' : ''}
          </p>
        )}
        {Boolean(data.latest?.errors?.length) && (
          <ul>
            {data.latest?.errors?.map((error, i) => (
              <li key={i}>
                <b>{error.source}</b> · {error.message}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="panel section">
        <h2>
          <Building2 size={19} /> Membros
        </h2>
        {data.members.length ? (
          <ul>
            {data.members.map((m) => (
              <li key={m.user_id}>
                {m.role === 'owner' ? 'Responsável' : 'Membro'}{' '}
                <small>{m.display_name ?? m.user_id}</small>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">Sem membros na demonstração.</p>
        )}
      </section>
    </div>
  );
}
