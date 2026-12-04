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
};

export type Store = {
  version: 1;
  vehicle: Vehicle;
  charges: Charge[];
  wallbox: WallboxSession[];
  bills: Bill[];
  months: MonthMeta[];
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
