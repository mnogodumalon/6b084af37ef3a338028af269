import type { EnrichedStandorte } from '@/types/enriched';
import type { Standorte, Zwecke } from '@/types/app';
import { extractRecordId } from '@/services/livingAppsService';
import { displayPart } from '@/lib/journey/rules';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function resolveDisplay(url: unknown, map: Map<string, any>, ...fields: string[]): string {
  if (!url) return '';
  const id = extractRecordId(url);
  if (!id) return '';
  const r = map.get(id);
  if (!r) return '';
  return fields.map(f => displayPart(r.fields[f])).filter(Boolean).join(' ').trim();
}

interface StandorteMaps {
  zweckeMap: Map<string, Zwecke>;
}

export function enrichStandorte(
  standorte: Standorte[],
  maps: StandorteMaps
): EnrichedStandorte[] {
  return standorte.map(r => ({
    ...r,
    zweckName: resolveDisplay(r.fields.zweck, maps.zweckeMap, 'bezeichnung'),
  }));
}
