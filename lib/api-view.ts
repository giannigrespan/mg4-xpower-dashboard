import type { Bill, Charge, LegacyMonth, MoneyEntry, ServiceReminder, Store, Trip } from "./types";
import type { RangeDeletion } from "./ops";

function chargeRecord(charge: Charge) {
  return {
    id: charge.id,
    data: charge.at,
    km: charge.odometerKm,
    kwh: charge.kwh,
    prezzo: charge.pricePerKwh,
    totale: charge.totalEur,
    luogo: charge.location,
    posto: charge.place,
    note: charge.notes,
    tipoRicarica: charge.chargeType ?? null,
    batteriaIniziale: charge.batteryStart ?? null,
    batteriaFinale: charge.batteryEnd ?? null,
    durataMinuti: charge.durationMin ?? null,
    distanza: charge.distanceKm ?? null,
    conducente: charge.driver ?? "",
    pagamento: charge.paymentMethod ?? "",
    motivo: charge.reason ?? "",
    pieno: charge.fullCharge ?? null,
    consumo: charge.declaredConsumption ?? null,
    fonte: charge.source,
  };
}

function billRecord(bill: Bill) {
  return {
    id: bill.id,
    mese: bill.month,
    kwh: bill.totalKwh,
    totale: bill.totalEur,
    fissi: bill.fixedEur,
    provvisoria: bill.provisional,
    note: bill.notes,
  };
}

function moneyRecord(entry: MoneyEntry) {
  return {
    id: entry.id,
    veicolo: entry.vehicle,
    data: entry.at,
    km: entry.odometerKm,
    totale: entry.totalEur,
    categoria: entry.category,
    luogo: entry.place,
    conducente: entry.driver,
    pagamento: entry.paymentMethod,
    motivo: entry.reason,
    note: entry.notes,
  };
}

function reminderRecord(item: ServiceReminder) {
  return {
    id: item.id,
    veicolo: item.vehicle,
    tipo: item.kind,
    data: item.dueOn,
    km: item.odometerKm,
  };
}

function legacyRecord(item: LegacyMonth) {
  return {
    mese: item.month,
    km: item.km,
    kwh: item.kwh,
    kwh100: item.kwh100,
    costo: item.costEur,
    euroKm: item.euroPerKm,
    kwhGratuiti: item.freeKwh,
    sessioni: item.sessions,
    fonte: item.source,
    bolletta: item.billEur,
    temp: item.tempC,
    provvisoria: item.provisional,
  };
}

function tripRecord(trip: Trip) {
  return {
    id: trip.id,
    inizio: trip.startedAt,
    fine: trip.endedAt,
    durataMinuti: trip.durationMin,
    km: trip.km,
    partenza: trip.fromLabel,
    arrivo: trip.toLabel,
    latPartenza: trip.fromLat,
    lonPartenza: trip.fromLon,
    latArrivo: trip.toLat,
    lonArrivo: trip.toLon,
    socPartenza: trip.socStart,
    socArrivo: trip.socEnd,
    kwh: trip.kwh,
    inaffidabile: trip.unreliable,
    motivo: trip.reason,
    veicolo: trip.vehicle,
    fonte: trip.source,
  };
}

/** Corpo di GET /api/v1/export. Nessun limite sulle ricariche. */
export function archiveRecords(store: Store) {
  return {
    ricariche: store.charges.map(chargeRecord),
    bollette: store.bills.map(billRecord),
    spese: store.expenses.map(moneyRecord),
    manutenzioni: store.maintenance.map(moneyRecord),
    promemoria: store.serviceReminders.map(reminderRecord),
    viaggi: store.trips.map(tripRecord),
    storico: store.legacyMonths.map(legacyRecord),
  };
}

/** Stesse forme di archiveRecords, solo per gli id che l'intervallo cancellerebbe. */
export function recordsForDeletion(store: Store, ids: RangeDeletion["ids"]) {
  const want = {
    ricariche: new Set(ids.ricariche),
    bollette: new Set(ids.bollette),
    spese: new Set(ids.spese),
    manutenzioni: new Set(ids.manutenzioni),
    promemoria: new Set(ids.promemoria),
    viaggi: new Set(ids.viaggi),
  };
  return {
    ricariche: store.charges.filter((item) => want.ricariche.has(item.id)).map(chargeRecord),
    bollette: store.bills.filter((item) => want.bollette.has(item.id)).map(billRecord),
    spese: store.expenses.filter((item) => want.spese.has(item.id)).map(moneyRecord),
    manutenzioni: store.maintenance.filter((item) => want.manutenzioni.has(item.id)).map(moneyRecord),
    promemoria: store.serviceReminders.filter((item) => want.promemoria.has(item.id)).map(reminderRecord),
    viaggi: store.trips.filter((item) => want.viaggi.has(item.id)).map(tripRecord),
  };
}
