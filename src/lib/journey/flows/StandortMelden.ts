/**
 * useStandortMeldenFlow — the plumbing of the flow « Standort melden », generated from the plan.
 *
 * Writes `standorte`: asks `zweck`, `titel`, `position`, `strasse`, `hausnummer`, `postleitzahl`, `ort`, `notizen`, `entdeckt_am`, `melder_vorname`, `melder_nachname`.
 * The hook OWNS: the form(s) with exactly these fields and the plan's required
 * ingredients, one record search per picked field (columns and filter from
 * the plan), and the submit plan with its fixed and derived values. A page
 * that only calls `flow.submit.run()` cannot write a field the plan does not
 * know — there is no way to spell it.
 *
 * YOU decide what a person notices, through the options:
 *   steps     which wizard step asks which field (default: one step per pick,
 *             then one for the typed fields, then "Prüfen" = step 3)
 *   items     how a search hit is displayed per pick (title, subtitle, status …)
 *   initial   prefills for typed fields
 *   messages  the sentence for an empty required field, per field
 *
 *   const flow = useStandortMeldenFlow({
 *     steps: { zweck: 1, titel: 2, position: 2, strasse: 2, hausnummer: 2, postleitzahl: 2, ort: 2, notizen: 2, entdeckt_am: 2, melder_vorname: 2, melder_nachname: 2 },
 *     items: { zweck: r => ({ id: r.id, title: fieldText(r, 'bezeichnung') }) },
 *   });
 *   <IntentWizardShell forms={flow.forms} draftKey={flow.draftKey} …>
 *     <EntitySelectStep {...flow.picks.zweck.select} {...flow.pick('zweck')} />
 *     <Bound form={flow.forms.standorte} name="titel" />
 *     <Bound form={flow.forms.standorte} name="position" />
 *     <Bound form={flow.forms.standorte} name="strasse" />
 *     <Bound form={flow.forms.standorte} name="hausnummer" />
 *     <Bound form={flow.forms.standorte} name="postleitzahl" />
 *     <Bound form={flow.forms.standorte} name="ort" />
 *     <Bound form={flow.forms.standorte} name="notizen" />
 *     <Bound form={flow.forms.standorte} name="entdeckt_am" />
 *     <Bound form={flow.forms.standorte} name="melder_vorname" />
 *     <Bound form={flow.forms.standorte} name="melder_nachname" />
 *     <StepNav onNext={() => flow.validateStep(n)} />
 *     {!flow.submit.done && <SummaryStep forms={flow.formList} submit={flow.submit} variants={flow.actions} />}
 *     {flow.submit.result && <SuccessStep result={flow.submit.result} forms={flow.formList} submit={flow.submit} />}
 *   </IntentWizardShell>
 */
import { useEffect, useRef, useState } from 'react';
import { readJourneyExtra, writeJourneyExtra } from '@/lib/journey/draft';
import { DOOR_PARENTS, nounOne } from '@/config/plan';
import { syncDoorsAfterWrite } from '@/lib/publicDoors';
import {
  useStepForm, useJourneySubmit, useRecordSearch,
  fieldText, fieldLookup, fieldLookups, fieldNumber, fieldDate, fieldRef,
  todayIso, nowIso, isEmptyValue, policyFixedValue, withPickPolicy, usePolicyVersion,  type StepForm, type JourneyRecord, type RefContext, type SelectItemLike, type FormValues, type PlanStep,} from '@/lib/journey';
import { servicePort } from '@/services/journeyPort';
import { pickHint, whereSentence, type PickWhere } from '@/lib/journey/policy';
import { labelOf, optionsOf, type EntityKey } from '@/lib/journey/rules';
import { entityLabel } from '@/lib/journey/rules';

export type StandortMeldenFieldKey = 'entdeckt_am' | 'hausnummer' | 'melder_nachname' | 'melder_vorname' | 'notizen' | 'ort' | 'position' | 'postleitzahl' | 'strasse' | 'titel' | 'zweck';

export interface StandortMeldenForms {
  standorte: StepForm<'standorte'>;
}

// Alias so the option generics stay readable.
type Key = StandortMeldenFieldKey;

export interface StandortMeldenFlowOptions {
  /** field → wizard step that asks it; drives „Ändern“ links and answer chips. */
  steps?: Partial<Record<Key, number>>;
  initial?: Partial<Record<Key, unknown>>;
  messages?: Partial<Record<Key, string>>;
  /** How a search hit reads — the card's title/subtitle/status per pick. */
  items?: {
    zweck?: (record: JourneyRecord, ctx: RefContext) => SelectItemLike;
  };
  /** A page-side narrowing per pick, on top of the plan's filter (J-3): the
   *  questions of the picked event, the open ones — `r => fieldRef(r, 'veranstaltung') === eventId`. */
  where?: {
    zweck?: (record: JourneyRecord) => boolean;
  };
}

const DEFAULT_STEPS: Record<string, number> = {"entdeckt_am": 2, "hausnummer": 2, "melder_nachname": 2, "melder_vorname": 2, "notizen": 2, "ort": 2, "position": 2, "postleitzahl": 2, "strasse": 2, "titel": 2, "zweck": 1};
export const STANDORTMELDEN_REVIEW_STEP = 3;
// a label of the plan in the page's language
function labelIn(m: Record<string, string>): string {
  const l = (typeof document !== 'undefined' ? document.documentElement.lang : '') || 'de';
  return m[l.slice(0, 2)] ?? m.de ?? Object.values(m)[0] ?? '';
}
// the ways this flow may END (plan: success.actions) — the review shows one
// button per entry, the chosen one sets these values on the primary record
const ACTION_SETS: Record<string, FormValues> = { 'melden': {}, 'melden-und-weiter': {} };

function fromPick<T>(pick: { recordOf(id: string): JourneyRecord | undefined }, form: StepForm, field: string, read: (r: JourneyRecord) => T): T | undefined {
  const id = form.get(field);
  const rec = typeof id === 'string' && id ? pick.recordOf(id) : undefined;
  return rec ? read(rec) : undefined;
}
// local calendar day — the ISO-string of a Date is UTC and flips the date in the evening (J-7)
function isoDaysFromToday(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Returns T, not Partial<T>: a Record's index signature is already "maybe
// absent", and Partial<Record<string, string>> does not assign to the
// Record<string, string> useStepForm wants (tsc, live 23.09.2026 — eight
// errors, one per hook, caught only in the sandbox build).
function only<T extends Record<string, unknown>>(obj: T | undefined, keys: string[]): T | undefined {
  if (!obj) return undefined;
  const out: Record<string, unknown> = {};
  for (const k of keys) if (k in obj) out[k] = obj[k];
  return out as T;
}

function hasValues(form: StepForm): boolean {
  return form.keys.some(k => !isEmptyValue(form.values[k]));
}

export function useStandortMeldenFlow(options: StandortMeldenFlowOptions = {}) {
  const steps = { ...DEFAULT_STEPS, ...(options.steps ?? {}) } as Record<string, number>;
  const variantRef = useRef<string | null>(null);   // the end action the person chose (PV-14)
  const standorte = useStepForm('standorte', {
    fields: ["zweck", "titel", "position", "strasse", "hausnummer", "postleitzahl", "ort", "notizen", "entdeckt_am", "melder_vorname", "melder_nachname"],
    steps: only(steps, ["zweck", "titel", "position", "strasse", "hausnummer", "postleitzahl", "ort", "notizen", "entdeckt_am", "melder_vorname", "melder_nachname"]) as Record<string, number>,
    initial: only(options.initial as FormValues | undefined, ["zweck", "titel", "position", "strasse", "hausnummer", "postleitzahl", "ort", "notizen", "entdeckt_am", "melder_vorname", "melder_nachname"]),
    messages: only(options.messages as Record<string, string> | undefined, ["zweck", "titel", "position", "strasse", "hausnummer", "postleitzahl", "ort", "notizen", "entdeckt_am", "melder_vorname", "melder_nachname"]),
  });
  const forms: StandortMeldenForms = { standorte };
  // the editor of a list is not a record of its own: the review and the success
  // page read the entries (PlanStep.review), never the half-filled editor
  const formList: StepForm[] = [standorte];
  // The owner's rules after the build (intent-policies.json): a fixed value
  // for a field this flow sets itself, a narrower or wider pick — read at
  // render time, so a change works on the running application.
  usePolicyVersion();
  const searches = {
    zweck: useRecordSearch(servicePort, 'zwecke', withPickPolicy('zweck', {
      searchFields: ["bezeichnung", "beschreibung", "erfassungshinweise"] as never,
      where: options.where?.zweck,
      toItem: options.items?.zweck as never,
      claim: 'standorte.zweck',
    })),
  };
  // Whether a pick offers „Neu anlegen“ is the plan's call: off for the record
  // this flow changes, for multi picks, for a catalogue entity and for an
  // entity with its own flow. The page spreads `.select` and writes no `create=`.
  // what the person sees under the search field: the rule that narrows the
  // pick (the owner's, else the plan's) — and the link that changes it
  const hintFor = (key: string, entity: EntityKey, planned: PickWhere | null) => pickHint(key, planned,
    w => whereSentence(w, f => labelOf(entity, f), (f, v) => optionsOf(entity, f).find(o => o.key === String(v))?.label ?? String(v)),
    `#/verwaltung/anwendung?line=intent:standort-melden:read:${entity}`);
  const picks = {
    zweck: { ...searches.zweck, select: { ...searches.zweck.select, create: false as boolean, hint: hintFor('zweck', 'zwecke', null as PickWhere | null) } },
  };

  const plan: PlanStep[] = [
    {
      key: 'standorte', entity: 'standorte', form: standorte, label: nounOne('standorte', entityLabel('standorte')), primary: true,
      values: (): FormValues => ({
        ...(variantRef.current ? ACTION_SETS[variantRef.current] ?? {} : {}),
      }),
    },
  ];

  const submit = useJourneySubmit(servicePort, plan, { draftKey: 'standort-melden', onSuccess: (r) => {
    // EF-51: a created or changed parent record keeps its pair of doors in step (made, closed, reopened)
    for (const [k, rec] of Object.entries(r.records)) {
      const ent = plan.find(s => s.key === k)?.entity;
      if (ent && Object.values(DOOR_PARENTS).some(d => d.entity === ent)) void syncDoorsAfterWrite(ent, rec.id, rec.fields);
    }
  } });

  // A typed field the plan prefills from the picked record (`user:from_pick`),
  // still the person's to change: filled once, only while empty (PV-12)
  const prefillFrom = (pickKey: string, rec: JourneyRecord) => {
    void pickKey; void rec;
  };

  // Opened with `?<field>=<value>` for a field this flow asks — a dashboard
  // link that pre-picks the event, a form that hands the question on (J-2):
  // a typed field takes the value while it is empty (a draft wins), a pick
  // loads the record, takes it into the pick and selects it WITH its name.
  // `initial` with a bare record id gets its name the same way.
  const [linkedParams] = useState(() => new URLSearchParams(window.location.hash.split('?')[1] ?? ''));
  useEffect(() => {
    let on = true;
    const coerce = (form: StepForm, key: string, raw: string): unknown => {
      const kind = form.rules[key]?.kind;
      if (kind === 'number') { const n = Number(raw); return Number.isFinite(n) ? n : raw; }
      if (kind === 'bool') return raw === 'true' || raw === '1' || raw === 'ja';
      return raw;
    };
    { const v = linkedParams.get('titel'); if (v !== null && isEmptyValue(standorte.get('titel'))) (standorte.set as (k: string, v: unknown) => void)('titel', coerce(standorte, 'titel', v)); }
    { const v = linkedParams.get('position'); if (v !== null && isEmptyValue(standorte.get('position'))) (standorte.set as (k: string, v: unknown) => void)('position', coerce(standorte, 'position', v)); }
    { const v = linkedParams.get('strasse'); if (v !== null && isEmptyValue(standorte.get('strasse'))) (standorte.set as (k: string, v: unknown) => void)('strasse', coerce(standorte, 'strasse', v)); }
    { const v = linkedParams.get('hausnummer'); if (v !== null && isEmptyValue(standorte.get('hausnummer'))) (standorte.set as (k: string, v: unknown) => void)('hausnummer', coerce(standorte, 'hausnummer', v)); }
    { const v = linkedParams.get('postleitzahl'); if (v !== null && isEmptyValue(standorte.get('postleitzahl'))) (standorte.set as (k: string, v: unknown) => void)('postleitzahl', coerce(standorte, 'postleitzahl', v)); }
    { const v = linkedParams.get('ort'); if (v !== null && isEmptyValue(standorte.get('ort'))) (standorte.set as (k: string, v: unknown) => void)('ort', coerce(standorte, 'ort', v)); }
    { const v = linkedParams.get('notizen'); if (v !== null && isEmptyValue(standorte.get('notizen'))) (standorte.set as (k: string, v: unknown) => void)('notizen', coerce(standorte, 'notizen', v)); }
    { const v = linkedParams.get('entdeckt_am'); if (v !== null && isEmptyValue(standorte.get('entdeckt_am'))) (standorte.set as (k: string, v: unknown) => void)('entdeckt_am', coerce(standorte, 'entdeckt_am', v)); }
    { const v = linkedParams.get('melder_vorname'); if (v !== null && isEmptyValue(standorte.get('melder_vorname'))) (standorte.set as (k: string, v: unknown) => void)('melder_vorname', coerce(standorte, 'melder_vorname', v)); }
    { const v = linkedParams.get('melder_nachname'); if (v !== null && isEmptyValue(standorte.get('melder_nachname'))) (standorte.set as (k: string, v: unknown) => void)('melder_nachname', coerce(standorte, 'melder_nachname', v)); }
    {
      const cur = forms.standorte.get('zweck');
      const fromLink = linkedParams.get('zweck');
      const unnamed = typeof cur === 'string' && cur !== '' && !forms.standorte.labels[cur] ? cur : null;
      const id = fromLink && isEmptyValue(cur) ? fromLink : unnamed;
      if (id) void servicePort.get('zwecke', id).then(rec => {
        if (!on || !rec) return;
        picks.zweck.adopt(rec);
        const name = picks.zweck.labelOf(rec.id) ?? rec.id;
        (forms.standorte.set as (k: string, v: unknown, l?: string) => void)('zweck', rec.id, name);
        prefillFrom('zweck', rec);
      }).catch(() => undefined);
    }
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per link
  }, []);

  /** Props for a single-record pick step: {...flow.picks.x.select} {...flow.pick('x')} */
  const pick = (field: StandortMeldenFieldKey) => {
    const owner = formList.find(f => f.keys.includes(field)) ?? formList[0];
    const search = (picks as Record<string, { labelOf(id: string): string | undefined; recordOf?(id: string): JourneyRecord | undefined }>)[field];
    return {
      selectedId: (typeof owner.get(field) === 'string' ? (owner.get(field) as string) : null) || null,
      // `field as never` collapsed the conditional SetArgs<E, never> to never and
      // no argument was assignable any more (tsc, live 23.09.2026); widen `set`
      // itself instead — the label stays a required third argument.
      onSelect: (id: string) => {
        (owner.set as (k: string, v: unknown, l?: string) => void)(field, id, search?.labelOf(id));
        const rec = search?.recordOf?.(id);
        if (rec) prefillFrom(field, rec);
      },
    };
  };
  /** Props for a multi-record pick step: {...flow.picks.x.select} {...flow.pickMany('x')} */
  const pickMany = (field: StandortMeldenFieldKey) => {
    const owner = formList.find(f => f.keys.includes(field)) ?? formList[0];
    const search = (picks as Record<string, { labelOf(id: string): string | undefined }>)[field];
    return owner.records(field, id => search?.labelOf(id));
  };
  /** Validate every field the wizard asks in step `n` — for StepNav.onNext. */
  const validateStep = (n: number): boolean =>
    formList.every(f => f.validate(f.keys.filter(k => steps[k] === n)));
  const reset = () => { submit.reset(); formList.forEach(f => f.reset()); };

  /** The ways this flow may end — spread as `variants={flow.actions}` onto <SummaryStep> (PV-14). */
  const flowActions = [
    { id: 'melden', label: labelIn({"de": "Standort melden", "en": "Report location"}), confirm: () => { variantRef.current = 'melden'; return submit.run(); } },
    { id: 'melden-und-weiter', label: labelIn({"de": "Melden und n\u00e4chsten erfassen", "en": "Report and add next"}), confirm: () => { variantRef.current = 'melden-und-weiter'; return submit.run(); } },
  ];
  return {
    slug: 'standort-melden' as const,
    draftKey: 'standort-melden' as const,    actions: flowActions,    entity: 'standorte' as const,
    form: standorte,
    forms, formList, picks, submit, steps,    reviewStep: STANDORTMELDEN_REVIEW_STEP,
    pick, pickMany, validateStep, reset,    // the door the hook reads through — for what it does not own: availability
    // (useOccupancy(flow.port, …)), a count (useRecordCount(flow.port, …)). A page
    // importing servicePort next to the hook fails gate 3 (fewo 05.10.2026: the
    // gate taught useOccupancy(servicePort, …) and forbade servicePort at once)
    port: servicePort,
  };
}

export type StandortMeldenFlow = ReturnType<typeof useStandortMeldenFlow>;
