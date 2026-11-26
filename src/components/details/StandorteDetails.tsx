import type { Standorte, Zwecke } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { extractRecordId } from '@/services/livingAppsService';
import {
  RecordSection, RecordField, RecordRelation, RecordAttachments,
} from '@/components/widgets/RecordView';
import { t, appLabel, fieldLabel } from '@/i18n';
import { MapRouteLinks } from '@/components/widgets/MapWidget';
import { usePermissions } from '@/lib/permissions';
import { displayNameOf } from '@/lib/journey/rules';

export interface StandorteDetailsProps {
  /** Der Record — enriched oder roh; alle Felder werden hier gerendert. */
  record: Standorte;
  /** N:1-Ziel „Zwecke": volle Liste (Hook-Array) — der Block löst Name + Schlüsselfelder selbst auf. */
  zweckeList: Zwecke[];
  /** Klick auf die Zwecke-Relation → overlay.push auf dessen Detail. */
  onOpenZwecke?: (record: Zwecke) => void;
}

export function StandorteDetails({
  record,
  zweckeList,
  onOpenZwecke,
}: StandorteDetailsProps) {
  // attachments are a write to this record — read-only without the platform right
  const perms = usePermissions();
  const zweckTarget = zweckeList.find(r => r.record_id === extractRecordId(record.fields.zweck));
  return (
    <>
      <RecordSection title={t('details')} cols={2}>
        <RecordField label={fieldLabel('standorte', 'titel')} value={record.fields.titel} format="text" />
        <RecordField label={fieldLabel('standorte', 'position')}>
          {record.fields.position ? (
            <div className="space-y-1">
              <div>{record.fields.position.info ?? `${record.fields.position.lat}, ${record.fields.position.long}`}</div>
              {/* Directions links — the map popup is hover-fleeting; the overlay
                  is the only mobile-reachable place for navigation. */}
              <MapRouteLinks lat={record.fields.position.lat} long={record.fields.position.long} />
            </div>
          ) : '—'}
        </RecordField>
        <RecordField label={fieldLabel('standorte', 'strasse')} value={record.fields.strasse} format="text" />
        <RecordField label={fieldLabel('standorte', 'hausnummer')} value={record.fields.hausnummer} format="text" />
        <RecordField label={fieldLabel('standorte', 'postleitzahl')} value={record.fields.postleitzahl} format="text" />
        <RecordField label={fieldLabel('standorte', 'ort')} value={record.fields.ort} format="text" />
        <RecordField label={fieldLabel('standorte', 'notizen')} value={record.fields.notizen} format="longtext" className="md:col-span-2" />
        <RecordField label={fieldLabel('standorte', 'entdeckt_am')} value={record.fields.entdeckt_am} format="date" />
        <RecordField label={fieldLabel('standorte', 'melder_vorname')} value={record.fields.melder_vorname} format="text" />
        <RecordField label={fieldLabel('standorte', 'melder_nachname')} value={record.fields.melder_nachname} format="text" />
      </RecordSection>

      {/* N:1 — verknüpfte Records: IMMER klickbar, nie eine Text-Sackgasse. */}
      <RecordSection title={t('relations')} cols={1}>
        <RecordRelation
          label={fieldLabel('standorte', 'zweck')}
          name={zweckTarget ? (displayNameOf('zwecke', zweckTarget.fields as Record<string, unknown>) || '—') : '—'}
          meta={undefined}
          onClick={zweckTarget && onOpenZwecke ? () => onOpenZwecke!(zweckTarget!) : undefined}
        />
      </RecordSection>

      <RecordAttachments appId={APP_IDS.STANDORTE} recordId={record.record_id} readOnly={!perms.canWrite('standorte')} />
    </>
  );
}
