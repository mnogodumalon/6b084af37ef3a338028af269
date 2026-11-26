/**
 * Standort melden — 5-Schritt-Wizard + Prüfen.
 * Steps: 1) Zweck wählen → 2) Titel & Position → 3) Adresse → 4) Notizen & Entdeckungsdatum → 5) Melder → 6) Prüfen & melden.
 * Reads: zwecke. Writes: standorte (one create, via useStandortMeldenFlow).
 * Composes: IntentWizardShell, EntitySelectStep, Bound, Field, GeoMapPicker, StepNav, SummaryStep, SuccessStep.
 */
import { useEffect, useState } from 'react';
import { IconCurrentLocation } from '@tabler/icons-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { GeoMapPicker } from '@/components/GeoMapPicker';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Bound } from '@/components/blocks/Bound';
import { Field } from '@/components/blocks/Field';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { fieldText, todayIso } from '@/lib/journey';
import { useStandortMeldenFlow } from '@/lib/journey/flows/StandortMelden';
import { tx } from '@/i18n';

// Mitte Deutschlands als Startansicht, solange noch nichts gesetzt ist.
const DEFAULT_CENTER = { lat: 51.1657, long: 10.4515 };

interface GeoValue {
  lat: number;
  long: number;
  info: string;
}

function isGeo(v: unknown): v is GeoValue {
  return typeof v === 'object' && v !== null && typeof (v as GeoValue).lat === 'number' && typeof (v as GeoValue).long === 'number';
}

// Der Wert wird als Objekt geschrieben; toString sorgt dafür, dass die Prüfen-Seite Koordinaten statt „[object Object]“ zeigt.
function makeGeo(lat: number, long: number): GeoValue {
  const rLat = Math.round(lat * 1e6) / 1e6;
  const rLong = Math.round(long * 1e6) / 1e6;
  const rounded = { lat: rLat, long: rLong, info: `${rLat.toFixed(5)}, ${rLong.toFixed(5)}` };
  return Object.defineProperty({ ...rounded }, 'toString', {
    value: () => `${rounded.lat.toFixed(5)}, ${rounded.long.toFixed(5)}`,
    enumerable: false,
  });
}

export default function StandortMeldenPage() {
  const [step, setStep] = useState(1);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);

  const flow = useStandortMeldenFlow({
    steps: {
      zweck: 1,
      titel: 2, position: 2,
      strasse: 3, hausnummer: 3, postleitzahl: 3, ort: 3,
      notizen: 4, entdeckt_am: 4,
      melder_vorname: 5, melder_nachname: 5,
    },
    initial: { entdeckt_am: todayIso() },
    items: {
      zweck: r => ({ id: r.id, title: fieldText(r, 'bezeichnung'), subtitle: fieldText(r, 'beschreibung') || undefined }),
    },
  });
  const f = flow.forms.standorte;

  const current = f.get('position');
  const geo = isGeo(current) ? current : null;

  // Koordinaten zusätzlich als Text eingeben: Karte und Felder bleiben im Gleichlauf.
  const [latText, setLatText] = useState(geo ? String(geo.lat) : '');
  const [lngText, setLngText] = useState(geo ? String(geo.long) : '');
  useEffect(() => {
    if (!geo) return;
    if (Number(latText.replace(',', '.')) !== geo.lat) setLatText(String(geo.lat));
    if (Number(lngText.replace(',', '.')) !== geo.long) setLngText(String(geo.long));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geo?.lat, geo?.long]);

  const typeCoords = (nextLat: string, nextLng: string) => {
    setLatText(nextLat);
    setLngText(nextLng);
    const la = Number(nextLat.replace(',', '.'));
    const lo = Number(nextLng.replace(',', '.'));
    if (nextLat.trim() && nextLng.trim() && Number.isFinite(la) && Number.isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180) {
      f.set('position', makeGeo(la, lo));
    }
  };

  const useMyPosition = () => {
    if (!navigator.geolocation) {
      setLocateError(tx('Dein Gerät unterstützt keine Standortbestimmung.'));
      return;
    }
    setLocating(true);
    setLocateError(null);
    navigator.geolocation.getCurrentPosition(
      pos => {
        setLocating(false);
        f.set('position', makeGeo(pos.coords.latitude, pos.coords.longitude));
      },
      () => {
        setLocating(false);
        setLocateError(tx('Position konnte nicht ermittelt werden — tippe stattdessen auf die Karte.'));
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const zweckLabel = f.get('zweck') ? flow.picks.zweck.labelOf(String(f.get('zweck'))) : undefined;

  return (
    <IntentWizardShell
      title={tx('Standort melden')}
      currentStep={step}
      onStepChange={setStep}
      forms={flow.formList}
      draftKey={flow.draftKey}
      intro={{
        description: tx('Erfasse einen entdeckten Standort mit Zweck, Position und Adresse.'),
        needs: [tx('Den Zweck des Standorts'), tx('Die ungefähre Position'), tx('Optional: Adresse und deinen Namen')],
      }}
    >
      <WizardStep label={tx('Zweck')} description={tx('Wofür ist der Standort gedacht?')}>
        <EntitySelectStep
          {...flow.picks.zweck.select}
          {...flow.pick('zweck')}
          searchPlaceholder={tx('Zweck suchen …')}
        />
      </WizardStep>

      <WizardStep label={tx('Position')} description={tx('Gib dem Standort einen Titel und setze ihn auf die Karte.')} needs={['zweck']}>
        <div className="space-y-4">
          {zweckLabel && (
            <p className="text-sm text-muted-foreground">{tx`Zweck: ${zweckLabel}`}</p>
          )}
          <Bound form={f} name="titel" />
          <Field form={f} name="position" hint={tx('Tippe auf die Karte oder verschiebe den Marker.')}>
            <div className="space-y-2" id={f.fieldId('position')}>
              <div className="h-72 w-full overflow-hidden rounded-2xl border">
                <GeoMapPicker
                  lat={geo?.lat ?? DEFAULT_CENTER.lat}
                  lng={geo?.long ?? DEFAULT_CENTER.long}
                  onChange={(lat, lng) => { f.set('position', makeGeo(lat, lng)); setLatText(String(Math.round(lat * 1e6) / 1e6)); setLngText(String(Math.round(lng * 1e6) / 1e6)); }}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={useMyPosition} disabled={locating}>
                  <IconCurrentLocation size={16} className="shrink-0" />
                  {locating ? tx('Suche Position …') : tx('Meine Position nutzen')}
                </Button>
                <span className="min-w-0 truncate text-sm text-muted-foreground">
                  {geo ? `${geo.lat.toFixed(5)}, ${geo.long.toFixed(5)}` : tx('Noch keine Position gesetzt')}
                </span>
              </div>
              {locateError && <p className="text-xs text-destructive">{locateError}</p>}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="standort-lat" className="text-xs text-muted-foreground">{tx('Breitengrad')}</Label>
                  <Input id="standort-lat" inputMode="decimal" value={latText} onChange={e => typeCoords(e.target.value, lngText)} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="standort-lng" className="text-xs text-muted-foreground">{tx('Längengrad')}</Label>
                  <Input id="standort-lng" inputMode="decimal" value={lngText} onChange={e => typeCoords(latText, e.target.value)} />
                </div>
              </div>
            </div>
          </Field>
          <StepNav onBack={() => setStep(1)} onNext={() => flow.validateStep(2)} nextStepLabel={tx('Adresse')} />
        </div>
      </WizardStep>

      <WizardStep label={tx('Adresse')} description={tx('Straße, Hausnummer, Postleitzahl und Ort — was du weißt.')}>
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2"><Bound form={f} name="strasse" /></div>
            <Bound form={f} name="hausnummer" />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Bound form={f} name="postleitzahl" />
            <div className="sm:col-span-2"><Bound form={f} name="ort" /></div>
          </div>
          <StepNav onBack={() => setStep(2)} onNext={() => flow.validateStep(3)} nextStepLabel={tx('Notizen')} />
        </div>
      </WizardStep>

      <WizardStep label={tx('Notizen')} description={tx('Was ist dir aufgefallen, und wann hast du den Standort entdeckt?')}>
        <div className="space-y-4">
          <Bound form={f} name="notizen" rows={4} />
          <Bound form={f} name="entdeckt_am" />
          <StepNav onBack={() => setStep(3)} onNext={() => flow.validateStep(4)} nextStepLabel={tx('Melder')} />
        </div>
      </WizardStep>

      <WizardStep label={tx('Melder')} description={tx('Wer meldet den Standort?')}>
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Bound form={f} name="melder_vorname" />
            <Bound form={f} name="melder_nachname" />
          </div>
          <StepNav onBack={() => setStep(4)} onNext={() => flow.validateStep(5)} nextStepLabel={tx('Prüfen')} />
        </div>
      </WizardStep>

      <WizardStep label={tx('Prüfen')}>
        {!flow.submit.done && (
          <SummaryStep
            forms={flow.formList}
            submit={flow.submit}
            variants={flow.actions}
            whatHappensNext={tx('Der Standort wird angelegt. Anhänge kannst du danach am Standort ergänzen.')}
          />
        )}
      </WizardStep>

      {flow.submit.result && (
        <SuccessStep
          result={flow.submit.result}
          forms={flow.formList}
          submit={flow.submit}
          whatHappensNext={tx('Anhänge ergänzt du jetzt direkt am Standort.')}
          next={[
            { label: tx('Weiteren Standort melden'), href: '#/intents/standort-melden' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
