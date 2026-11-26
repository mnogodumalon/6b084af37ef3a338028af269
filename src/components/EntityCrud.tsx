/**
 * EntityCrud — pre-generated CRUD + overlay plumbing for the dashboard.
 * Compose it; NEVER re-roll dialog state, submit handlers, an overlay stack
 * or a RecordOverlayHost in the page — this file owns all of it.
 *
 * API at a glance:
 *   const data = useDashboardData();
 *   const crud = useEntityCrud(data, {
 *     // optional — the ONE semantic slot on the overlay: the record's next
 *     // workflow step. Return undefined for types without one.
 *     footer: (top) => top.type === 'zwecke'
 *       ? { label: …, onClick: () => … }
 *       : undefined,
 *   });
 *
 *   `top.type` is the SAME camelCase key as `crud.<entity>` — one spelling
 *   per entity, everywhere in this API.
 *   …
 *   crud.zwecke.openCreate({ …defaults })   // create dialog, prefilled — defaults are
 *                                       // shape-tolerant: bare lookup keys / record ids are fine
 *   crud.zwecke.openEdit(record)            // edit dialog (recordId + defaults wired)
 *   crud.zwecke.openDetail(record)          // record overlay — pass the RAW record,
 *                                       // enrichment is resolved inside
 *   crud.overlay                         // RecordOverlayStack<OverlayItem> for drills:
 *                                       // push / pop / replace / close
 *   crud.enriched.zwecke              // the display-ready array for EVERY entity —
 *                                       // Enriched* where relations exist, the raw array
 *                                       // otherwise. Reuse these; never call enrich*()
 *                                       // in the page, and never guess which entity has
 *                                       // one: they all do.
 *   {crud.surfaces}                      // render ONCE at the end of the page JSX:
 *                                       // all entity dialogs + the overlay host
 *
 * Built in (do NOT re-implement): optimistic update + Rückgängig counter-write
 * on edit, fetchAll-on-error, edit-from-overlay, and per-entity overlay bodies
 * (RecordHeader + <{Entity}Details> with every relation reachable and the
 * contextual "+" prefilled; list-field back-references additionally get a
 * "choose existing" picker that links an EXISTING record — built in, do not
 * re-roll). Drag writes (onEventDrop/onCardMove) stay YOURS:
 * optimistic setter first, PATCH in background, undoToast with counter-write.
 *
 * Overlay content per entity (the host renders these — you never compose
 * Details blocks yourself):
 *   zwecke: bezeichnung, beschreibung, erfassungshinweise  ·  ← standorte (list + contextual +)
 *   standorte: zweck, titel, position, strasse, hausnummer, postleitzahl, ort, notizen, …  ·  → zwecke
 */
import { useState, useMemo, type ReactNode } from 'react';
import type { Zwecke, Standorte } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { LivingAppsService, createRecordUrl } from '@/services/livingAppsService';
import { enrichStandorte } from '@/lib/enrich';
import type { EnrichedStandorte } from '@/types/enriched';
import { useDashboardData } from '@/hooks/useDashboardData';
import {
  useRecordOverlayStack, RecordOverlayHost, RecordHeader,
  type RecordOverlayStack,
} from '@/components/widgets/RecordView';
import { ZweckeDialog, type ZweckeDialogDefaults } from '@/components/dialogs/ZweckeDialog';
import { ZweckeDetails } from '@/components/details/ZweckeDetails';
import { StandorteDialog, type StandorteDialogDefaults } from '@/components/dialogs/StandorteDialog';
import { StandorteDetails } from '@/components/details/StandorteDetails';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { t, appLabel } from '@/i18n';
import { undoToast } from '@/lib/polish';
import { usePermissions } from '@/lib/permissions';
import { toast } from 'sonner';
import { syncDoorsAfterWrite } from '@/lib/publicDoors';
import { displayNameOf, displayPart } from '@/lib/journey/rules';
import { formatDate } from '@/lib/formatters';

// The overlay union — one branch per entity, `record` typed the way the data
// flows: Enriched* where enrichment exists, the raw record type otherwise.
// The host resolves enrichment itself; pages pass raw records everywhere.
export type OverlayItem =
  | { type: 'zwecke'; record: Zwecke }
  | { type: 'standorte'; record: EnrichedStandorte };

/** The useDashboardData() return — pass it in, never re-fetch inside. */
export type EntityCrudData = ReturnType<typeof useDashboardData>;

export interface EntityCrudOptions {
  /** Per-type overlay footer — the record's next workflow step. */
  /** The action may return a sentence — the reason the step was NOT taken; the overlay shows it under the button. */
  footer?: (top: OverlayItem) => ReactNode | { label: ReactNode; onClick: () => void | string | Promise<void | string> } | undefined;
  placement?: 'side' | 'center';
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

export interface EntityCrudApi<TRecord, TDefaults> {
  /** Open the create dialog, optionally prefilled (shape-tolerant defaults). */
  openCreate: (defaults?: TDefaults) => void;
  /** Open the edit dialog for a record (recordId + defaults are wired). */
  openEdit: (record: TRecord) => void;
  /** Open the record overlay (raw record is fine — enrichment resolved inside). */
  openDetail: (record: TRecord) => void;
  /** May the signed-in user create/change records of this list? (the
   *  platform's rights — show a „+ Neu“ only when true; openCreate/openEdit
   *  refuse with a notice otherwise). */
  canWrite: boolean;
}

export interface EntityCrud {
  /** The overlay stack for drills: push / pop / replace / close. */
  overlay: RecordOverlayStack<OverlayItem>;
  /** Render ONCE at the end of the page JSX — all dialogs + the overlay host. */
  surfaces: ReactNode;
  zwecke: EntityCrudApi<Zwecke, ZweckeDialogDefaults>;
  standorte: EntityCrudApi<Standorte, StandorteDialogDefaults>;
  /** The display-ready array per entity: Enriched* where an enrich function
   *  exists, the raw array otherwise. One key per entity so no page has to
   *  know which is which. Reuse these; never re-enrich in the page. */
  enriched: { zwecke: Zwecke[]; standorte: EnrichedStandorte[] };
}

export function useEntityCrud(data: EntityCrudData, options?: EntityCrudOptions): EntityCrud {
  const overlay = useRecordOverlayStack<OverlayItem>();
  // the platform's rights of the signed-in user (lib/permissions.ts) — unknown = allowed
  const perms = usePermissions();
  const refuse = () => { toast.error(t('perm_denied_title'), { description: t('perm_denied_desc') }); };
  const [zweckeDialog, setZweckeDialog] = useState<{ defaults?: ZweckeDialogDefaults; editing?: Zwecke } | null>(null);
  const [standorteDialog, setStandorteDialog] = useState<{ defaults?: StandorteDialogDefaults; editing?: Standorte } | null>(null);
  const enrichedStandorte = useMemo(() => enrichStandorte(data.standorte, { zweckeMap: data.zweckeMap }), [data.standorte, data.zweckeMap]);

  function detailZwecke(record: Zwecke, push = false) {
    const item: OverlayItem = { type: 'zwecke', record };
    if (push) overlay.push(item); else overlay.replace(item);
  }

  async function submitZwecke(fields: Zwecke['fields']) {
    const editing = zweckeDialog?.editing;
    if (editing) {
      const prev = editing;
      data.setZwecke(list => list.map(r => (r.record_id === editing.record_id ? { ...r, fields } : r)));
      try {
        await LivingAppsService.updateZweckeEntry(editing.record_id, fields);
      } catch (err) {
        data.fetchAll();
        throw err;
      }
      undoToast(`${appLabel('zwecke')} — ${t('crud_updated')}`, async () => {
        data.setZwecke(list => list.map(r => (r.record_id === prev.record_id ? prev : r)));
        try { await LivingAppsService.updateZweckeEntry(prev.record_id, prev.fields); } catch { data.fetchAll(); }
      });
      void syncDoorsAfterWrite('zwecke', editing.record_id, fields as Record<string, unknown>);
    } else {
      const made = await LivingAppsService.createZweckeEntry(fields);
      undoToast(`${appLabel('zwecke')} — ${t('crud_created')}`);
      // EF-51: a new parent record gets its pair of doors right away (the record's own link)
      const madeId = (made as { id?: string; record_id?: string } | undefined)?.id ?? (made as { record_id?: string } | undefined)?.record_id;
      if (madeId) void syncDoorsAfterWrite('zwecke', madeId, fields as Record<string, unknown>).then(r => { if (!r.ok) toast.error(r.message ? `${t('door_failed')}: ${r.message}` : t('door_failed_later')); });
      data.fetchAll();
    }
  }

  function detailStandorte(record: Standorte, push = false) {
    const rec = enrichedStandorte.find(r => r.record_id === record.record_id);
    if (!rec) return;
    const item: OverlayItem = { type: 'standorte', record: rec };
    if (push) overlay.push(item); else overlay.replace(item);
  }

  async function submitStandorte(fields: Standorte['fields']) {
    const editing = standorteDialog?.editing;
    if (editing) {
      const prev = editing;
      data.setStandorte(list => list.map(r => (r.record_id === editing.record_id ? { ...r, fields } : r)));
      try {
        await LivingAppsService.updateStandorteEntry(editing.record_id, fields);
      } catch (err) {
        data.fetchAll();
        throw err;
      }
      undoToast(`${appLabel('standorte')} — ${t('crud_updated')}`, async () => {
        data.setStandorte(list => list.map(r => (r.record_id === prev.record_id ? prev : r)));
        try { await LivingAppsService.updateStandorteEntry(prev.record_id, prev.fields); } catch { data.fetchAll(); }
      });
      void syncDoorsAfterWrite('standorte', editing.record_id, fields as Record<string, unknown>);
    } else {
      const made = await LivingAppsService.createStandorteEntry(fields);
      undoToast(`${appLabel('standorte')} — ${t('crud_created')}`);
      // EF-51: a new parent record gets its pair of doors right away (the record's own link)
      const madeId = (made as { id?: string; record_id?: string } | undefined)?.id ?? (made as { record_id?: string } | undefined)?.record_id;
      if (madeId) void syncDoorsAfterWrite('standorte', madeId, fields as Record<string, unknown>).then(r => { if (!r.ok) toast.error(r.message ? `${t('door_failed')}: ${r.message}` : t('door_failed_later')); });
      data.fetchAll();
    }
  }

  const surfaces = (
    <>
      <ZweckeDialog
        open={zweckeDialog !== null}
        onClose={() => setZweckeDialog(null)}
        onSubmit={submitZwecke}
        defaultValues={zweckeDialog?.defaults}
        recordId={zweckeDialog?.editing?.record_id}
        enablePhotoScan={AI_PHOTO_SCAN['Zwecke']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Zwecke']}
      />
      <StandorteDialog
        open={standorteDialog !== null}
        onClose={() => setStandorteDialog(null)}
        onSubmit={submitStandorte}
        defaultValues={standorteDialog?.defaults}
        recordId={standorteDialog?.editing?.record_id}
        zweckeList={data.zwecke}
        enablePhotoScan={AI_PHOTO_SCAN['Standorte']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Standorte']}
      />
      <RecordOverlayHost
        overlay={overlay}
        placement={options?.placement}
        size={options?.size}
        footer={options?.footer}
        render={(top) => {
          if (top.type === 'zwecke') {
            return (
              <>
                <RecordHeader title={displayNameOf('zwecke', top.record.fields as Record<string, unknown>) || appLabel('zwecke')} subtitle={undefined} />
                <ZweckeDetails
                  record={top.record}
                  standorteList={data.standorte}
                  onOpenStandorte={(r) => detailStandorte(r, true)}
                  onAddStandorte={perms.canWrite('standorte') ? () => setStandorteDialog({ defaults: { zweck: createRecordUrl(APP_IDS.ZWECKE, top.record.record_id) } }) : undefined}
                />
              </>
            );
          }
          if (top.type === 'standorte') {
            return (
              <>
                <RecordHeader title={displayNameOf('standorte', top.record.fields as Record<string, unknown>) || appLabel('standorte')} subtitle={top.record.fields.entdeckt_am ? formatDate(top.record.fields.entdeckt_am) : undefined} />
                <StandorteDetails
                  record={top.record}
                  zweckeList={data.zwecke}
                  onOpenZwecke={(r) => detailZwecke(r, true)}
                />
              </>
            );
          }
          return null;
        }}
        canEdit={(top) => {
          if (top.type === 'zwecke') return perms.canWrite('zwecke');
          if (top.type === 'standorte') return perms.canWrite('standorte');
          return true;
        }}
        onEdit={(top) => {
          overlay.close();
          if (top.type === 'zwecke') setZweckeDialog({ editing: top.record, defaults: top.record.fields });
          if (top.type === 'standorte') setStandorteDialog({ editing: top.record, defaults: top.record.fields });
        }}
      />
    </>
  );

  return {
    overlay,
    surfaces,
    zwecke: {
      openCreate: (defaults?: ZweckeDialogDefaults) => (perms.canWrite('zwecke') ? setZweckeDialog({ defaults }) : refuse()),
      openEdit: (record: Zwecke) => (perms.canWrite('zwecke') ? setZweckeDialog({ editing: record, defaults: record.fields }) : refuse()),
      openDetail: (record: Zwecke) => detailZwecke(record, false),
      canWrite: perms.canWrite('zwecke'),
    },
    standorte: {
      openCreate: (defaults?: StandorteDialogDefaults) => (perms.canWrite('standorte') ? setStandorteDialog({ defaults }) : refuse()),
      openEdit: (record: Standorte) => (perms.canWrite('standorte') ? setStandorteDialog({ editing: record, defaults: record.fields }) : refuse()),
      openDetail: (record: Standorte) => detailStandorte(record, false),
      canWrite: perms.canWrite('standorte'),
    },
    enriched: { zwecke: data.zwecke, standorte: enrichedStandorte },
  };
}
