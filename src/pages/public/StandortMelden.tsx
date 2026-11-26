import { useEffect, useMemo, useState } from 'react';
import { IconCurrentLocation, IconMapPin } from '@tabler/icons-react';
import { PublicShell } from '@/components/PublicShell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Bound } from '@/components/blocks/Bound';
import { ChoiceGroup } from '@/components/blocks/ChoiceGroup';
import { Field } from '@/components/blocks/Field';
import { FieldErrorSummary } from '@/components/blocks/FieldErrorSummary';
import { LoadProblem } from '@/components/blocks/LoadProblem';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import {
  loadPublicPagesConfig, prepareChallenge,
  type PublicPagesConfig, type PublicPageConfig,
} from '@/lib/publicClient';
import {
  useStepForm, useJourneySubmit, useLiveList, fieldText, fieldRef,
} from '@/lib/journey';
import { createPublicPort } from '@/lib/journey/publicPort';
import { tx } from '@/i18n';

const SLUG = 'standort-melden';

function GeoInput({ value, onChange, invalid }: {
  value: { lat: number; long: number } | undefined;
  onChange: (v: { lat: number; long: number } | undefined) => void;
  invalid: boolean;
}) {
  const [lat, setLat] = useState(value ? String(value.lat) : '');
  const [long, setLong] = useState(value ? String(value.long) : '');
  const [hint, setHint] = useState<string | null>(null);

  const commit = (la: string, lo: string) => {
    const a = parseFloat(la.replace(',', '.'));
    const b = parseFloat(lo.replace(',', '.'));
    if (Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180) onChange({ lat: a, long: b });
    else onChange(undefined);
  };

  const locate = () => {
    setHint(null);
    if (!navigator.geolocation) { setHint(tx('Dein Gerät kann den Standort nicht bestimmen.')); return; }
    navigator.geolocation.getCurrentPosition(
      p => {
        const la = p.coords.latitude.toFixed(6);
        const lo = p.coords.longitude.toFixed(6);
        setLat(la); setLong(lo); commit(la, lo);
      },
      () => setHint(tx('Der Standort konnte nicht ermittelt werden. Gib die Koordinaten bitte von Hand ein.')),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  return (
    <div className="space-y-3">
      <Button type="button" variant="outline" className="w-full min-h-11" onClick={locate}>
        <IconCurrentLocation size={18} className="shrink-0" />
        {tx('Meinen aktuellen Standort verwenden')}
      </Button>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="geo-lat" className="text-xs text-muted-foreground">{tx('Breitengrad')}</Label>
          <Input id="geo-lat" inputMode="decimal" value={lat} aria-invalid={invalid || undefined}
            onChange={e => { setLat(e.target.value); commit(e.target.value, long); }} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="geo-long" className="text-xs text-muted-foreground">{tx('Längengrad')}</Label>
          <Input id="geo-long" inputMode="decimal" value={long} aria-invalid={invalid || undefined}
            onChange={e => { setLong(e.target.value); commit(lat, e.target.value); }} />
        </div>
      </div>
      {hint ? <p className="text-sm text-muted-foreground" role="status">{hint}</p> : null}
    </div>
  );
}

export default function StandortMelden() {
  const [cfg, setCfg] = useState<PublicPagesConfig | null>(null);
  const [page, setPage] = useState<PublicPageConfig | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadPublicPagesConfig(SLUG).then(c => {
      setCfg(c);
      setPage(c?.pages[SLUG] ?? null);
      setLoading(false);
    });
  }, []);

  const port = useMemo(() => (cfg && page ? createPublicPort(cfg, page) : null), [cfg, page]);

  const f = useStepForm('standorte', {
    fields: ['zweck', 'titel', 'position', 'strasse', 'hausnummer', 'postleitzahl', 'ort', 'notizen', 'entdeckt_am', 'melder_vorname', 'melder_nachname'],
    autoComplete: true,
  });
  const submit = useJourneySubmit(
    port ?? PENDING,
    [{ key: 'standort', entity: 'standorte', form: f, primary: true }],
    { draftKey: SLUG },
  );

  const zwecke = useLiveList(port, 'zwecke', { intervalMs: 0 });
  const standorte = useLiveList(port, 'standorte', { intervalMs: 30000 });

  const zweckName = useMemo(() => {
    const m = new Map<string, string>();
    for (const z of zwecke.records) m.set(z.id, fieldText(z, 'bezeichnung'));
    return m;
  }, [zwecke.records]);

  useEffect(() => {
    for (const [id, name] of zweckName) f.remember(id, name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zweckName]);

  useEffect(() => {
    if (submit.result) void standorte.reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submit.result]);

  if (loading || !cfg || !page || !port) {
    return <PublicShell loading={loading} unavailable={!loading} />;
  }

  const zweckRec = f.record('zweck');
  const zweckId = zweckRec.value;
  const picked = zweckId ? zwecke.records.find(z => z.id === zweckId) : undefined;
  const hinweis = picked ? fieldText(picked, 'erfassungshinweise') : '';
  const beschreibung = picked ? fieldText(picked, 'beschreibung') : '';
  const geo = f.get('position') as { lat: number; long: number } | undefined;

  const list = standorte.records;

  const listBlock = (
    <section className="mt-8 pt-6 border-t border-border space-y-3">
      <h2 className="text-lg font-semibold">{tx('Gemeldete Standorte')}</h2>
      {!standorte.loaded && standorte.error ? (
        <LoadProblem onRetry={standorte.reload} />
      ) : list.length === 0 ? (
        <p className="text-sm text-muted-foreground">{tx('Noch wurde kein Standort gemeldet. Sei die erste Person!')}</p>
      ) : (
        <ul className="space-y-2">
          {list.map(r => {
            const zid = fieldRef(r, 'zweck');
            const adresse = [
              [fieldText(r, 'strasse'), fieldText(r, 'hausnummer')].filter(Boolean).join(' '),
              fieldText(r, 'ort'),
            ].filter(Boolean).join(', ');
            const datum = fieldText(r, 'entdeckt_am');
            return (
              <li key={r.id} className="rounded-xl border border-border p-3 flex gap-3 overflow-hidden">
                <IconMapPin size={20} className="shrink-0 mt-0.5 text-muted-foreground" />
                <div className="min-w-0">
                  <p className="font-medium break-words">{fieldText(r, 'titel')}</p>
                  <p className="text-sm text-muted-foreground break-words">
                    {[zid ? zweckName.get(zid) : '', adresse, datum].filter(Boolean).join(' · ')}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );

  if (submit.result) {
    return (
      <PublicShell title={page.title} description={page.description}>
        <div data-journey-success="">
          <SuccessStep
            result={submit.result}
            forms={[f]}
            title={tx('Danke für deine Meldung!')}
            whatHappensNext={tx('Dein Standort erscheint jetzt in der Liste unten.')}
            next={[{ label: tx('Weiteren Standort melden'), onClick: () => { submit.reset(); f.reset(); } }]}
          />
        </div>
        {listBlock}
      </PublicShell>
    );
  }

  const send = async () => {
    if (!f.validate()) return;
    await submit.run();
  };

  return (
    <PublicShell title={page.title} description={page.description}>
      <form
        className="space-y-5"
        noValidate
        onSubmit={e => { e.preventDefault(); void send(); }}
        onFocusCapture={() => prepareChallenge(cfg, page, 'POST', `/apps/${page.endpoints?.find(ep => ep.op === 'create')?.app_id ?? page.app_id}/records`)}
      >
        <FieldErrorSummary forms={[f]} />

        <Field form={f} name="zweck">
          {!zwecke.loaded && zwecke.error ? (
            <LoadProblem onRetry={zwecke.reload} />
          ) : (
            <ChoiceGroup
              id={zweckRec.id}
              value={zweckRec.value}
              onChange={id => f.set('zweck', id ?? undefined, id ? zweckName.get(id) : undefined)}
              options={zwecke.records.map(z => ({ key: z.id, label: fieldText(z, 'bezeichnung') }))}
              required
              invalid={zweckRec.invalid}
            />
          )}
        </Field>
        {beschreibung || hinweis ? (
          <div className="rounded-lg bg-muted/50 p-3 text-sm space-y-1">
            {beschreibung ? <p>{beschreibung}</p> : null}
            {hinweis ? <p className="text-muted-foreground">{hinweis}</p> : null}
          </div>
        ) : null}

        <Bound form={f} name="titel" />

        <Field form={f} name="position">
          <GeoInput
            value={geo}
            invalid={Boolean(f.error('position'))}
            onChange={v => f.set('position', v)}
          />
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2"><Bound form={f} name="strasse" /></div>
          <Bound form={f} name="hausnummer" />
          <Bound form={f} name="postleitzahl" />
          <div className="sm:col-span-2"><Bound form={f} name="ort" /></div>
        </div>

        <Bound form={f} name="notizen" />
        <Bound form={f} name="entdeckt_am" />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Bound form={f} name="melder_vorname" />
          <Bound form={f} name="melder_nachname" />
        </div>

        {submit.offline ? (
          <p className="text-sm text-muted-foreground" role="status">{tx('Keine Verbindung — deine Eingaben sind gesichert.')}</p>
        ) : submit.error ? (
          <p className="text-sm text-destructive" role="alert">{tx('Das Melden hat nicht geklappt. Bitte versuche es noch einmal.')}</p>
        ) : null}

        <Button type="submit" className="w-full min-h-11" disabled={submit.submitting}>
          {submit.submitting ? tx('Wird gesendet …') : tx('Standort melden')}
        </Button>
      </form>
      {listBlock}
    </PublicShell>
  );
}

// Until the config is loaded there is no door; the hook still needs a port object.
const PENDING = {
  door: 'public',
  list: async () => [],
  count: async () => null,
  get: async () => null,
  create: async () => { throw new Error(tx('not ready')); },
  ref: (appId: string, id: string) => `/apps/${appId}/records/${id}`,
} as const;
