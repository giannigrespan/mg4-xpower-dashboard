export type LocationKind = "casa" | "pubblica";

export type ChargeSource = "manuale" | "drivvo" | "api" | "esempio";

export type Charge = {
  id: string;
  /** Data e ora locali, senza fuso: YYYY-MM-DDTHH:mm */
  at: string;
  odometerKm: number;
  kwh: number;
  pricePerKwh: number;
  totalEur: number;
  location: LocationKind;
  place: string;
  notes: string;
  chargeType?: string;
  batteryStart?: number;
  batteryEnd?: number;
  /** Distanza dichiarata dal file, usata solo se l'odometro non è crescente. */
  distanceKm?: number;
  durationMin?: number;
  driver?: string;
  paymentMethod?: string;
  reason?: string;
  /** Pieno, come lo segna Drivvo. */
  fullCharge?: boolean;
  /** Consumo dichiarato da Drivvo, nell'unità del file. */
  declaredConsumption?: number;
  source: ChargeSource;
};

export type WallboxSession = {
  id: string;
  startedAt: string;
  endedAt: string;
  kwh: number;
  gridKwh?: number;
  powerKw?: number;
  durationMin?: number;
  notes: string;
};

export type Bill = {
  id: string;
  /** YYYY-MM */
  month: string;
  totalKwh: number;
  totalEur: number;
  fixedEur: number;
  provisional: boolean;
  notes: string;
};

export type MonthMeta = {
  month: string;
  avgTempC: number | null;
  /** Se vero, la media mensile è una correzione e non viene sostituita da Treviso. */
  manual?: boolean;
};

export type DailyTemp = {
  /** YYYY-MM-DD */
  date: string;
  c: number;
};

/** Riga dello storico mensile della dashboard HTML precedente. Non sostituisce i calcoli live. */
export type LegacyMonth = {
  month: string;
  km: number;
  kwh: number;
  kwh100: number | null;
  costEur: number;
  euroPerKm: number | null;
  freeKwh: number;
  sessions: number;
  source: string;
  billEur: number | null;
  tempC: number | null;
  provisional: boolean;
};

export type MoneyEntry = {
  id: string;
  vehicle: string;
  at: string;
  odometerKm: number | null;
  totalEur: number;
  category: string;
  place: string;
  driver: string;
  paymentMethod: string;
  reason: string;
  notes: string;
};

export type ServiceReminder = {
  id: string;
  vehicle: string;
  kind: string;
  /** YYYY-MM-DD, vuoto se Drivvo ha solo l'odometro. */
  dueOn: string;
  odometerKm: number | null;
};

export type Reminder = {
  enabled: boolean;
  everyDays: number | null;
  everyKm: number | null;
};

export type Vehicle = {
  name: string;
  plate: string;
  batteryKwh: number;
  defaultPricePerKwh: number;
  active?: boolean;
  kind?: string;
  brand?: string;
  model?: string;
  year?: number | null;
  vin?: string;
  notes?: string;
};

export type Store = {
  version: 1;
  vehicle: Vehicle;
  charges: Charge[];
  wallbox: WallboxSession[];
  bills: Bill[];
  months: MonthMeta[];
  /** Temperature medie giornaliere già scaricate, per non richiamare la fonte a ogni apertura. */
  dailyTemps: DailyTemp[];
  /** Giorno (Europe/Rome) dell'ultimo tentativo di aggiornamento meteo riuscito. */
  tempSyncedOn: string;
  legacyMonths: LegacyMonth[];
  expenses: MoneyEntry[];
  maintenance: MoneyEntry[];
  serviceReminders: ServiceReminder[];
  reminder: Reminder;
  updatedAt: string;
};

export type StorageMode = "blob" | "local" | "unconfigured";

export class AppError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "AppError";
    this.status = status;
  }
}
