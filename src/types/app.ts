// AUTOMATICALLY GENERATED TYPES - DO NOT EDIT

export type LookupValue = { key: string; label: string };
/** A raw record URL (applookup reference). NEVER render this directly
 *  in JSX — it is a URL, not a display value. Show the enriched `*Name`
 *  field or resolve it via the entity map instead. Assignable to/from
 *  string everywhere; the `& {}` keeps the alias NAME visible in tsc
 *  error messages (a plain primitive alias gets normalized away). */
export type RecordUrl = string & {};
export type GeoLocation = { lat: number; long: number; info?: string };

export type AttachmentType = 'file' | 'note' | 'url' | 'json';
export interface Attachment {
  id: string;
  type: AttachmentType;
  label: string | null;
  value: string | null;
  active: boolean;
  createdat?: string | null;
  updatedat?: string | null;
}

export interface AttachmentInput {
  type: AttachmentType;
  label?: string;
  value: string;
  active?: boolean;
}

export interface Zwecke {
  record_id: string;
  /** The API field. */
  created_at: string;
  updated_at: string | null;
  /** Alias of created_at, filled by the read helpers. The API sends
   *  snake_case only — reading `createdat` off a raw record yields
   *  undefined, which type-checks and then crashes at runtime. */
  createdat: string;
  updatedat: string | null;
  fields: {
    bezeichnung?: string;
    beschreibung?: string;
    erfassungshinweise?: string;
  };
}

export interface Standorte {
  record_id: string;
  /** The API field. */
  created_at: string;
  updated_at: string | null;
  /** Alias of created_at, filled by the read helpers. The API sends
   *  snake_case only — reading `createdat` off a raw record yields
   *  undefined, which type-checks and then crashes at runtime. */
  createdat: string;
  updatedat: string | null;
  fields: {
    zweck?: RecordUrl; // applookup -> URL zu 'Zwecke' Record
    titel?: string;
    position?: GeoLocation; // { lat, long, info }
    strasse?: string;
    hausnummer?: string;
    postleitzahl?: string;
    ort?: string;
    notizen?: string;
    entdeckt_am?: string; // Format: YYYY-MM-DD oder ISO String
    melder_vorname?: string;
    melder_nachname?: string;
  };
}

export const APP_IDS = {
  ZWECKE: '6b084ae595725ddc23f1a7ec',
  STANDORTE: '6b084ae7fb8b7ea8ff64d839',
} as const;


export const LOOKUP_OPTIONS: Record<string, Record<string, {key: string, label: string}[]>> = {};

export const FIELD_TYPES: Record<string, Record<string, string>> = {
  'zwecke': {
    'bezeichnung': 'string/text',
    'beschreibung': 'string/textarea',
    'erfassungshinweise': 'string/textarea',
  },
  'standorte': {
    'zweck': 'applookup/select',
    'titel': 'string/text',
    'position': 'geo',
    'strasse': 'string/text',
    'hausnummer': 'string/text',
    'postleitzahl': 'string/text',
    'ort': 'string/text',
    'notizen': 'string/textarea',
    'entdeckt_am': 'date/date',
    'melder_vorname': 'string/text',
    'melder_nachname': 'string/text',
  },
};

export const HUB_TOPOLOGY: Record<string, { field: string; entity: string }[]> = {
};

type StripLookup<T> = {
  [K in keyof T]: T[K] extends LookupValue | undefined ? string | LookupValue | undefined
    : T[K] extends LookupValue[] | undefined ? string[] | LookupValue[] | undefined
    : T[K];
};

// Helper Types for creating new records (lookup fields as plain strings for API)
export type CreateZwecke = StripLookup<Zwecke['fields']>;
export type CreateStandorte = StripLookup<Standorte['fields']>;