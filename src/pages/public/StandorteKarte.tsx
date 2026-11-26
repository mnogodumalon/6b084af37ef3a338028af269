import { useEffect, useMemo, useState } from 'react';
import { PublicShell } from '@/components/PublicShell';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { MapWidget, MapSkeleton, type MapMarker, type MapTone, type MapIcon } from '@/components/widgets/MapWidget';
import { IconBuilding, IconFlag, IconBuildingStore, IconStar } from '@tabler/icons-react';
import { loadPublicPagesConfig, type PublicPagesConfig, type PublicPageConfig } from '@/lib/publicClient';
import { createPublicPort } from '@/lib/journey/publicPort';
import { fieldRef, fieldText, type JourneyRecord } from '@/lib/journey';
import { tx } from '@/i18n';

const SLUG = 'standorte-karte';
const PAGE_SIZE = 10;

// Feste Palette: Farbe + Symbol je Zweck, vergeben nach stabiler Reihenfolge (Bezeichnung, dann ID).
const PALETTE: { tone: MapTone; icon: MapIcon; Glyph: typeof IconBuilding; dot: string }[] = [
  { tone: 'primary', icon: 'building', Glyph: IconBuilding, dot: 'bg-primary' },
  { tone: 'destructive', icon: 'flag', Glyph: IconFlag, dot: 'bg-destructive' },
  { tone: 'success', icon: 'store', Glyph: IconBuildingStore, dot: 'bg-emerald-600' },
  { tone: 'warning', icon: 'star', Glyph: IconStar, dot: 'bg-amber-500' },
];
type Look = (typeof PALETTE)[number];

function Swatch({ look }: { look: Look }) {
  const G = look.Glyph;
  return (
    <span aria-hidden className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white ring-1 ring-background ${look.dot}`}>
      <G size={13} stroke={2.2} />
    </span>
  );
}

interface Geo { lat: number; long: number; info?: string }

function geoOf(r: JourneyRecord): Geo | null {
  const v = r.fields.position as unknown;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    const lat = Number(o.lat);
    const long = Number(o.long);
    if (Number.isFinite(lat) && Number.isFinite(long)) {
      return { lat, long, info: typeof o.info === 'string' ? o.info : undefined };
    }
  }
  if (typeof v === 'string') {
    const m = v.match(/(-?\d+(?:\.\d+)?)\s*[,;]\s*(-?\d+(?:\.\d+)?)/);
    if (m) return { lat: Number(m[1]), long: Number(m[2]) };
  }
  return null;
}

function addressOf(r: JourneyRecord): string {
  const street = [fieldText(r, 'strasse'), fieldText(r, 'hausnummer')].filter(Boolean).join(' ');
  const city = [fieldText(r, 'postleitzahl'), fieldText(r, 'ort')].filter(Boolean).join(' ');
  return [street, city].filter(Boolean).join(', ');
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="text-sm whitespace-pre-wrap break-words">{value || '—'}</dd>
    </div>
  );
}

export default function StandorteKarte() {
  const [cfg, setCfg] = useState<PublicPagesConfig | null>(null);
  const [page, setPage] = useState<PublicPageConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [zwecke, setZwecke] = useState<JourneyRecord[]>([]);
  const [standorte, setStandorte] = useState<JourneyRecord[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [pageNo, setPageNo] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    loadPublicPagesConfig(SLUG).then(c => {
      setCfg(c);
      setPage(c?.pages[SLUG] ?? null);
      setLoading(false);
    });
  }, []);

  const port = useMemo(() => (cfg && page ? createPublicPort(cfg, page) : null), [cfg, page]);

  useEffect(() => {
    if (!port) return;
    let cancelled = false;
    setDataLoading(true);
    setFailed(false);
    Promise.all([port.list('zwecke', { limit: 100 }), port.list('standorte', { limit: 500 })])
      .then(([z, s]) => {
        if (cancelled) return;
        setZwecke(z);
        setStandorte(s);
        setDataLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setFailed(true);
        setDataLoading(false);
      });
    return () => { cancelled = true; };
  }, [port]);

  const zweckName = useMemo(() => {
    const m = new Map<string, string>();
    zwecke.forEach(z => m.set(z.id, fieldText(z, 'bezeichnung')));
    return m;
  }, [zwecke]);

  const lookOf = useMemo(() => {
    const sorted = [...zwecke].sort(
      (a, b) => fieldText(a, 'bezeichnung').localeCompare(fieldText(b, 'bezeichnung')) || a.id.localeCompare(b.id),
    );
    const m = new Map<string, Look>();
    sorted.forEach((z, i) => m.set(z.id, PALETTE[i % PALETTE.length]));
    return m;
  }, [zwecke]);

  const filtered = useMemo(
    () => standorte.filter(s => {
      if (selected.length === 0) return true;
      const ref = fieldRef(s, 'zweck');
      return !!ref && selected.includes(ref);
    }),
    [standorte, selected],
  );

  const markers = useMemo<MapMarker[]>(
    () => filtered.flatMap(s => {
      const g = geoOf(s);
      if (!g) return [];
      const ref = fieldRef(s, 'zweck');
      const look = ref ? lookOf.get(ref) : undefined;
      const zname = (ref && zweckName.get(ref)) || '';
      const subtitle = [zname, addressOf(s)].filter(Boolean).join(' · ') || undefined;
      return [{ id: s.id, lat: g.lat, long: g.long, title: fieldText(s, 'titel'), subtitle, tone: look?.tone ?? 'default', icon: look?.icon ?? 'map' }];
    }),
    [filtered, lookOf, zweckName],
  );

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(pageNo, pageCount);
  const rows = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const open = standorte.find(s => s.id === openId) ?? null;

  function toggle(id: string) {
    setSelected(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
    setPageNo(1);
  }

  if (loading || !cfg || !page) {
    return <PublicShell loading={loading} unavailable={!loading} />;
  }

  const purposeOf = (s: JourneyRecord) => {
    const ref = fieldRef(s, 'zweck');
    return (ref && zweckName.get(ref)) || '';
  };
  const lookFor = (s: JourneyRecord) => {
    const ref = fieldRef(s, 'zweck');
    return ref ? lookOf.get(ref) : undefined;
  };
  const openGeo = open ? geoOf(open) : null;

  return (
    <PublicShell title={page.title} description={page.description} fullBleed={false} wide>
      <div className="space-y-5">
        <section aria-label={tx('Zweck wählen')} className="space-y-2">
          <p className="text-sm font-medium">{tx('Zweck wählen')}</p>
          <div className="flex flex-wrap gap-2">
            {zwecke.map(z => {
              const active = selected.includes(z.id);
              return (
                <button
                  key={z.id}
                  type="button"
                  aria-pressed={active}
                  className="inline-flex min-h-11 min-w-11 items-center gap-2 rounded-full border bg-background px-4 text-sm hover:bg-muted aria-pressed:border-2 aria-pressed:border-foreground aria-pressed:font-semibold"
                  onClick={() => toggle(z.id)}
                >
                  {lookOf.get(z.id) && <Swatch look={lookOf.get(z.id)!} />}
                  {fieldText(z, 'bezeichnung')}
                </button>
              );
            })}
            {selected.length > 0 && (
              <Button variant="ghost" className="min-h-11" onClick={() => { setSelected([]); setPageNo(1); }}>
                {tx('Auswahl zurücksetzen')}
              </Button>
            )}
          </div>
          {!dataLoading && (
            <p className="text-xs text-muted-foreground">
              {selected.length === 0 ? tx('Alle Zwecke werden angezeigt.') : tx`${selected.length} Zweck(e) ausgewählt.`}
            </p>
          )}
        </section>

        {dataLoading ? (
          <MapSkeleton />
        ) : failed ? (
          <p className="text-sm text-destructive">{tx('Die Standorte konnten nicht geladen werden. Bitte versuche es später erneut.')}</p>
        ) : (
          <>
            {markers.length > 0 ? (
              <div className="overflow-hidden rounded-xl border">
                <MapWidget markers={markers} onMarkerClick={m => setOpenId(m.id)} />
              </div>
            ) : (
              <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">
                {tx('Keine Standorte mit Position für diese Auswahl.')}
              </p>
            )}

            {zwecke.length > 0 && (
              <section aria-label={tx('Legende')} className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                <span className="font-medium">{tx('Legende')}</span>
                {zwecke.map(z => {
                  const look = lookOf.get(z.id);
                  return (
                    <span key={z.id} className="inline-flex items-center gap-1.5">
                      {look && <Swatch look={look} />}
                      {fieldText(z, 'bezeichnung')}
                    </span>
                  );
                })}
              </section>
            )}

            <section aria-label={tx('Liste der Standorte')} className="space-y-3">
              <h2 className="text-base font-semibold">{tx`Standorte (${filtered.length})`}</h2>
              {filtered.length === 0 ? (
                <p className="text-sm text-muted-foreground">{tx('Keine Standorte gefunden.')}</p>
              ) : (
                <ul className="divide-y rounded-xl border">
                  {rows.map(s => (
                    <li key={s.id}>
                      <button
                        type="button"
                        onClick={() => setOpenId(s.id)}
                        className="min-h-11 w-full px-4 py-3 text-left hover:bg-muted"
                      >
                        <span className="block font-medium">{fieldText(s, 'titel')}</span>
                        {purposeOf(s) && (
                          <span className="mt-0.5 flex items-center gap-1.5 text-xs font-medium">
                            {lookFor(s) && <Swatch look={lookFor(s)!} />}
                            {purposeOf(s)}
                          </span>
                        )}
                        {addressOf(s) && <span className="block text-sm text-muted-foreground">{addressOf(s)}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {filtered.length > PAGE_SIZE && (
                <div className="flex items-center justify-between gap-2">
                  <Button variant="outline" className="min-h-11" disabled={current <= 1} onClick={() => setPageNo(current - 1)}>
                    {tx('Zurück')}
                  </Button>
                  <span className="text-sm text-muted-foreground">{tx`Seite ${current} von ${pageCount}`}</span>
                  <Button variant="outline" className="min-h-11" disabled={current >= pageCount} onClick={() => setPageNo(current + 1)}>
                    {tx('Weiter')}
                  </Button>
                </div>
              )}
            </section>
          </>
        )}
      </div>

      <Dialog open={!!open} onOpenChange={o => { if (!o) setOpenId(null); }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          {open && (
            <>
              <DialogHeader>
                <DialogTitle>{fieldText(open, 'titel')}</DialogTitle>
                <DialogDescription className="flex items-center gap-1.5">
                  {lookFor(open) && <Swatch look={lookFor(open)!} />}
                  {purposeOf(open) || tx('Standort')}
                </DialogDescription>
              </DialogHeader>
              <dl className="space-y-3">
                <Row label={tx('Zweck')} value={purposeOf(open)} />
                <Row label={tx('Adresse')} value={addressOf(open)} />
                <Row
                  label={tx('Position')}
                  value={openGeo ? `${openGeo.lat.toFixed(5)}, ${openGeo.long.toFixed(5)}${openGeo.info ? ` (${openGeo.info})` : ''}` : ''}
                />
                <Row label={tx('Notizen')} value={fieldText(open, 'notizen')} />
                <Row label={tx('Entdeckt am')} value={fieldText(open, 'entdeckt_am')} />
              </dl>
            </>
          )}
        </DialogContent>
      </Dialog>
    </PublicShell>
  );
}
