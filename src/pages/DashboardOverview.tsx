import { useMemo, useState } from 'react';
import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import { IconMapPin, IconPlus, IconSparkles, IconTool, IconTags, IconSend } from '@tabler/icons-react';
import type { DashboardData } from '@/hooks/useDashboardData';
import { useEntityCrud } from '@/components/EntityCrud';
import type { EnrichedStandorte } from '@/types/enriched';
import { extractRecordId } from '@/services/livingAppsService';
import { reverseGeocodeDetailed } from '@/lib/ai';
import { formatDate } from '@/lib/formatters';
import { appLabel, tx } from '@/i18n';
import { countOf } from '@/config/plan';
import { gruss, namen, useClock } from '@/lib/polish';
import { DashboardGrid } from '@/components/DashboardGrid';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import { WorkList } from '@/components/WorkList';
import { Button } from '@/components/ui/button';
import { MapWidget, type MapMarker } from '@/components/widgets/MapWidget';
import { ChartWidget, type ChartRow } from '@/components/widgets/ChartWidget';

type MapFilter = 'all' | 'neu' | 'pflege';

const NEW_DAYS = 7;

export default function DashboardOverview({ data }: { data: DashboardData }) {
  const { zwecke, standorte } = data;
  const crud = useEntityCrud(data);
  const enrichedStandorte = crud.enriched.standorte;
  const clock = useClock();
  const [filter, setFilter] = useState<MapFilter>('all');
  const [selectedZwecke, setSelectedZwecke] = useState<string[]>([]);

  const ageDays = (s: EnrichedStandorte): number => {
    const raw = s.createdat || s.fields.entdeckt_am;
    if (!raw) return 9999;
    try {
      return differenceInCalendarDays(clock, parseISO(raw));
    } catch {
      return 9999;
    }
  };
  const needsCare = (s: EnrichedStandorte) => !s.fields.strasse?.trim() || !s.fields.ort?.trim();
  const titleOf = (s: EnrichedStandorte) => s.fields.titel || tx('Ohne Titel');

  const neu = useMemo(
    () => enrichedStandorte.filter(s => ageDays(s) <= NEW_DAYS).sort((a, b) => String(b.createdat ?? '').localeCompare(String(a.createdat ?? ''))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enrichedStandorte, format(clock, 'yyyy-MM-dd')],
  );
  const pflege = useMemo(() => enrichedStandorte.filter(needsCare), [enrichedStandorte]);

  const byFilter = filter === 'neu' ? neu : filter === 'pflege' ? pflege : enrichedStandorte;
  const shown = selectedZwecke.length === 0
    ? byFilter
    : byFilter.filter(s => selectedZwecke.includes(extractRecordId(s.fields.zweck) ?? ''));
  const toggleZweck = (id: string) =>
    setSelectedZwecke(cur => (cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id]));

  const markers: MapMarker[] = shown.flatMap(s => {
    const geo = s.fields.position;
    if (!geo) return [];
    return [{
      id: `standort:${s.record_id}`,
      lat: geo.lat,
      long: geo.long,
      title: titleOf(s),
      subtitle: s.zweckName || geo.info,
      tone: needsCare(s) ? 'warning' : 'primary',
    }];
  });

  const rows: ChartRow<EnrichedStandorte>[] = enrichedStandorte.map(s => ({ id: `standort:${s.record_id}`, data: s }));

  const openStandort = (id: string) => {
    const rec = standorte.find(s => s.record_id === id);
    if (rec) crud.standorte.openDetail(rec);
  };

  const countsByZweck = useMemo(() => {
    const m = new Map<string, number>();
    standorte.forEach(s => {
      const id = extractRecordId(s.fields.zweck);
      if (id) m.set(id, (m.get(id) ?? 0) + 1);
    });
    return m;
  }, [standorte]);

  const missingText = (s: EnrichedStandorte) => {
    if (!s.fields.strasse?.trim() && !s.fields.ort?.trim()) return tx('Straße und Ort fehlen');
    return !s.fields.strasse?.trim() ? tx('Straße fehlt') : tx('Ort fehlt');
  };

  const sentence = (() => {
    if (standorte.length === 0) return tx('Noch keine Standorte — melde den ersten oder teile das Meldeformular.');
    if (neu.length > 0) {
      const names = namen(neu.map(s => titleOf(s)));
      return pflege.length > 0
        ? tx`Neu gemeldet: ${names} — ${countOf('standorte', pflege.length, appLabel('standorte'))} brauchen noch Adressdaten.`
        : tx`Neu gemeldet: ${names} — alle Adressen sind vollständig.`;
    }
    if (pflege.length > 0) {
      const names = namen(pflege.map(s => titleOf(s)));
      return tx`Zur Nachpflege: ${names} — Straße oder Ort fehlen.`;
    }
    return tx('Alles gepflegt — keine neuen Meldungen in den letzten Tagen.');
  })();

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{gruss(clock)}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{sentence}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <a href="#/intents/standort-melden">
              <IconSend size={16} className="shrink-0" />
              {tx('Standort melden')}
            </a>
          </Button>
          {crud.standorte.canWrite && (
            <Button onClick={() => crud.standorte.openCreate({})}>
              <IconPlus size={16} className="shrink-0" />
              {tx('Standort erfassen')}
            </Button>
          )}
        </div>
      </header>

      {zwecke.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={appLabel('zwecke')}>
          <span className="text-sm font-medium text-muted-foreground">{tx('Zwecke auf der Karte')}</span>
          {zwecke.map(z => {
            const active = selectedZwecke.includes(z.record_id);
            return (
              <Button
                key={z.record_id}
                size="sm"
                variant={active ? 'default' : 'outline'}
                aria-pressed={active}
                onClick={() => toggleZweck(z.record_id)}
                className="max-w-full"
              >
                <span className="truncate">{z.fields.bezeichnung ?? tx('Ohne Bezeichnung')}</span>
                <span className="opacity-70">{countsByZweck.get(z.record_id) ?? 0}</span>
              </Button>
            );
          })}
          {selectedZwecke.length > 0 && (
            <Button size="sm" variant="ghost" onClick={() => setSelectedZwecke([])}>
              {tx('Alle anzeigen')}
            </Button>
          )}
        </div>
      )}

      <DashboardGrid
        variant="wide"
        kpis={
          <StatStrip>
            <StatStripItem
              title={tx('Neu (7 Tage)')}
              value={neu.length}
              icon={<IconSparkles size={16} className="text-muted-foreground" />}
              tone={neu.length > 0 ? 'primary' : 'default'}
              onClick={() => setFilter(f => (f === 'neu' ? 'all' : 'neu'))}
              active={filter === 'neu'}
            />
            <StatStripItem
              title={tx('Zur Nachpflege')}
              value={pflege.length}
              icon={<IconTool size={16} className="text-muted-foreground" />}
              tone={pflege.length > 0 ? 'warning' : 'default'}
              onClick={() => setFilter(f => (f === 'pflege' ? 'all' : 'pflege'))}
              active={filter === 'pflege'}
            />
          </StatStrip>
        }
        primary={
          <MapWidget
            markers={markers}
            legend={[
              { label: tx('Vollständig'), tone: 'primary' },
              { label: tx('Adresse unvollständig'), tone: 'warning' },
            ]}
            onMarkerClick={m => openStandort(m.id.split(':')[1] ?? '')}
            onMapPointClick={
              crud.standorte.canWrite
                ? async ({ lat, long }) => {
                    const addr = await reverseGeocodeDetailed(lat, long);
                    crud.standorte.openCreate({
                      position: { lat, long, info: addr.display },
                      strasse: addr.road,
                      hausnummer: addr.houseNumber,
                      postleitzahl: addr.postcode,
                      ort: addr.city,
                      entdeckt_am: format(clock, 'yyyy-MM-dd'),
                    });
                  }
                : undefined
            }
          />
        }
        aside={
          <>
            <WorkList
              title={tx('Neu gemeldet')}
              icon={<IconSparkles size={14} />}
              items={neu.map(s => ({
                id: s.record_id,
                title: titleOf(s),
                secondLine: (
                  <>
                    <span className="font-medium text-primary">{s.zweckName || tx('Ohne Zweck')}</span>
                    <span className="text-muted-foreground"> · {formatDate(s.createdat)}</span>
                  </>
                ),
              }))}
              onItemClick={openStandort}
              empty={{ text: tx('Keine neuen Meldungen in den letzten 7 Tagen.') }}
            />
            <WorkList
              title={tx('Zur Nachpflege')}
              icon={<IconMapPin size={14} />}
              items={pflege.map(s => ({
                id: s.record_id,
                title: titleOf(s),
                secondLine: <span className="font-medium text-amber-600">{missingText(s)}</span>,
                action: crud.standorte.canWrite
                  ? { label: tx('Ergänzen'), onClick: () => crud.standorte.openEdit(s) }
                  : undefined,
              }))}
              onItemClick={openStandort}
              empty={{ text: tx('Alle Standorte haben Straße und Ort.') }}
            />
            <ChartWidget<EnrichedStandorte>
              title={tx('Standorte je Zweck')}
              rows={rows}
              dimension={{ kind: 'category', accessor: r => r.data.zweckName, label: tx('Zweck') }}
            />
            <WorkList
              title={appLabel('zwecke')}
              icon={<IconTags size={14} />}
              max={8}
              items={zwecke.map(z => ({
                id: z.record_id,
                title: z.fields.bezeichnung ?? tx('Ohne Bezeichnung'),
                secondLine: (
                  <span className="text-muted-foreground">
                    {countOf('standorte', countsByZweck.get(z.record_id) ?? 0, appLabel('standorte'))}
                  </span>
                ),
                action: crud.zwecke.canWrite
                  ? { label: tx('Bearbeiten'), onClick: () => crud.zwecke.openEdit(z) }
                  : undefined,
              }))}
              onItemClick={id => {
                const z = zwecke.find(r => r.record_id === id);
                if (z) crud.zwecke.openDetail(z);
              }}
              empty={{
                text: tx('Noch kein Zweck angelegt.'),
                action: crud.zwecke.canWrite ? { label: tx('Zweck anlegen'), onClick: () => crud.zwecke.openCreate({}) } : undefined,
              }}
            />
          </>
        }
      />
      {crud.surfaces}
    </div>
  );
}
