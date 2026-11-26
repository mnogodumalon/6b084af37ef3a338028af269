import type { Zwecke, Standorte } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { extractRecordId } from '@/services/livingAppsService';
import {
  RecordSection, RecordField, RecordRelation, RecordAttachments,
} from '@/components/widgets/RecordView';
import { t, appLabel, fieldLabel } from '@/i18n';
import { SatelliteSection } from '@/components/SatelliteSection';
import { usePermissions } from '@/lib/permissions';
import { displayNameOf, displayPart } from '@/lib/journey/rules';

export interface ZweckeDetailsProps {
  /** Der Record — enriched oder roh; alle Felder werden hier gerendert. */
  record: Zwecke;
  /** 1:N „Standorte" (zweck): VOLLE Liste — der Block filtert auf diesen Record. */
  standorteList: Standorte[];
  /** Zeilen-Klick → overlay.push auf das Standorte-Detail (nie der Edit-Dialog). */
  onOpenStandorte: (record: Standorte) => void;
  /** Kontextuelles „+": öffnet den Standorte-Dialog mit diesem Record vorgesetzt. */
  onAddStandorte?: () => void;
}

export function ZweckeDetails({
  record,
  standorteList,
  onOpenStandorte,
  onAddStandorte,
}: ZweckeDetailsProps) {
  // attachments are a write to this record — read-only without the platform right
  const perms = usePermissions();
  return (
    <>
      <RecordSection title={t('details')} cols={2}>
        <RecordField label={fieldLabel('zwecke', 'bezeichnung')} value={record.fields.bezeichnung} format="text" />
        <RecordField label={fieldLabel('zwecke', 'beschreibung')} value={record.fields.beschreibung} format="longtext" className="md:col-span-2" />
        <RecordField label={fieldLabel('zwecke', 'erfassungshinweise')} value={record.fields.erfassungshinweise} format="longtext" className="md:col-span-2" />
      </RecordSection>

      <SatelliteSection
        title={appLabel('standorte')}
        items={standorteList.filter(r => extractRecordId(r.fields.zweck) === record.record_id)}
        map={r => ({ name: displayNameOf('standorte', r.fields as Record<string, unknown>) || appLabel('standorte'), meta: displayPart(r.fields.entdeckt_am) })}
        onOpen={onOpenStandorte}
        onAdd={onAddStandorte}
        getKey={r => r.record_id}
      />

      <RecordAttachments appId={APP_IDS.ZWECKE} recordId={record.record_id} readOnly={!perms.canWrite('zwecke')} />
    </>
  );
}
