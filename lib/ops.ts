import { buildCharge, chargeInputFromApi, chargeInputFromForm, sameCharge, type ChargeInput } from "./charges";
import { buildLegacyMonth, buildMoney, buildServiceReminder, sameMoney, sameReminder, vehiclePatch } from "./entries";
import { AppError, type Bill, type Charge, type ChargeSource, type MoneyEntry, type Reminder, type Store, type Vehicle, type WallboxSession } from "./types";
import { parseFlexibleDate, round } from "./format";
import { sampleStore } from "./sample";

export type Operation =
  | { op: "add-charge"; input: unknown; source?: ChargeSource }
  | { op: "update-charge"; id: string; input: unknown }
  | { op: "delete-charge"; id: string }
  | { op: "add-wallbox"; input: unknown }
  | { op: "update-wallbox"; id: string; input: unknown }
  | { op: "delete-wallbox"; id: string }
  | { op: "add-bill"; input: unknown }
  | { op: "update-bill"; id: string; input: unknown }
  | { op: "delete-bill"; id: string }
  | { op: "set-reminder"; reminder: Reminder }
  | { op: "set-vehicle"; vehicle: Partial<Vehicle> }
  | { op: "set-month"; month: string; avgTempC: number | null }
  | { op: "import-charges"; charges: Charge[] }
  | { op: "import-wallbox"; sessions: WallboxSession[] }
  | { op: "import-bills"; bills: Bill[] }
  | { op: "import-expenses"; items: unknown[] }
  | { op: "import-maintenance"; items: unknown[] }
  | { op: "import-reminders"; items: unknown[] }
  | { op: "import-legacy"; months: unknown[] }
  | { op: "add-expense"; input: unknown }
  | { op: "update-expense"; id: string; input: unknown }
  | { op: "delete-expense"; id: string }
  | { op: "add-maintenance"; input: unknown }
  | { op: "update-maintenance"; id: string; input: unknown }
  | { op: "delete-maintenance"; id: string }
  | { op: "add-service-reminder"; input: unknown }
  | { op: "update-service-reminder"; id: string; input: unknown }
  | { op: "delete-service-reminder"; id: string }
  | { op: "load-sample"; replace?: boolean };

export type ApplyResult = {
  store: Store;
  changed: boolean;
  info: Record<string, unknown>;
};

function touch(store: Store): Store {
  return { ...store, updatedAt: new Date().toISOString() };
}

export function applyOp(store: Store, operation: Operation): ApplyResult {
  switch (operation.op) {
    case "add-charge":
      return addCharge(store, chargeInputFromApi(operation.input, operation.source ?? "manuale"));
    case "update-charge":
      return updateCharge(store, operation.id, chargeInputFromForm(operation.input));
    case "delete-charge":
      return removeById(store, "charges", operation.id, "Ricarica non trovata.");
    case "add-wallbox":
      return addWallbox(store, operation.input);
    case "update-wallbox":
      return updateWallbox(store, operation.id, operation.input);
    case "delete-wallbox":
      return removeById(store, "wallbox", operation.id, "Sessione non trovata.");
    case "add-bill":
      return addBill(store, operation.input);
    case "update-bill":
      return updateBill(store, operation.id, operation.input);
    case "delete-bill":
      return removeById(store, "bills", operation.id, "Bolletta non trovata.");
    case "set-reminder":
      return setReminder(store, operation.reminder);
    case "set-vehicle":
      return setVehicle(store, operation.vehicle);
    case "set-month":
      return setMonth(store, operation.month, operation.avgTempC);
    case "import-charges":
      return importCharges(store, operation.charges);
    case "import-wallbox":
      return importWallbox(store, operation.sessions);
    case "import-bills":
      return importBills(store, operation.bills);
    case "import-expenses":
      return importMoneyList(store, "expenses", operation.items);
    case "import-maintenance":
      return importMoneyList(store, "maintenance", operation.items);
    case "import-reminders":
      return importReminderList(store, operation.items);
    case "import-legacy":
      return importLegacy(store, operation.months);
    case "add-expense":
      return addMoney(store, "expenses", operation.input);
    case "update-expense":
      return updateMoney(store, "expenses", operation.id, operation.input);
    case "delete-expense":
      return removeById(store, "expenses", operation.id, "Spesa non trovata.");
    case "add-maintenance":
      return addMoney(store, "maintenance", operation.input);
    case "update-maintenance":
      return updateMoney(store, "maintenance", operation.id, operation.input);
    case "delete-maintenance":
      return removeById(store, "maintenance", operation.id, "Manutenzione non trovata.");
    case "add-service-reminder":
      return addServiceReminder(store, operation.input);
    case "update-service-reminder":
      return updateServiceReminder(store, operation.id, operation.input);
    case "delete-service-reminder":
      return removeById(store, "serviceReminders", operation.id, "Promemoria non trovato.");
    case "load-sample":
      return loadSample(store, Boolean(operation.replace));
    default:
      throw new AppError(400, "Operazione sconosciuta.");
  }
}

function addCharge(store: Store, input: ChargeInput, sourceKeep?: Charge["source"]): ApplyResult {
  if (store.charges.length >= 5000) throw new AppError(400, "Hai raggiunto il limite di 5000 ricariche.");
  const charge = buildCharge(
    { ...input, source: sourceKeep ?? input.source ?? "manuale" },
    { defaultPrice: store.vehicle.defaultPricePerKwh },
  );
  const existing = store.charges.find((item) => sameCharge(item, charge));
  if (existing) return { store, changed: false, info: { charge: existing, duplicate: true } };
  return { store: touch({ ...store, charges: [...store.charges, charge] }), changed: true, info: { charge, duplicate: false } };
}

function updateCharge(store: Store, id: string, input: ChargeInput): ApplyResult {
  const current = store.charges.find((item) => item.id === id);
  if (!current) throw new AppError(404, "Ricarica non trovata.");
  const charge = buildCharge(
    { ...input, source: current.source === "api" || current.source === "drivvo" ? current.source : input.source ?? current.source },
    { id, defaultPrice: store.vehicle.defaultPricePerKwh },
  );
  return {
    store: touch({ ...store, charges: store.charges.map((item) => (item.id === id ? charge : item)) }),
    changed: true,
    info: { charge },
  };
}

function addWallbox(store: Store, input: unknown): ApplyResult {
  const session = normalizeWallbox(input);
  if (store.wallbox.some((item) => sameSession(item, session))) {
    return { store, changed: false, info: { session, duplicate: true } };
  }
  return { store: touch({ ...store, wallbox: [...store.wallbox, session] }), changed: true, info: { session, duplicate: false } };
}

function updateWallbox(store: Store, id: string, input: unknown): ApplyResult {
  if (!store.wallbox.some((item) => item.id === id)) throw new AppError(404, "Sessione non trovata.");
  const session = normalizeWallbox(input, id);
  return {
    store: touch({ ...store, wallbox: store.wallbox.map((item) => (item.id === id ? session : item)) }),
    changed: true,
    info: { session },
  };
}

function addBill(store: Store, input: unknown): ApplyResult {
  const bill = normalizeBill(input);
  const others = store.bills.filter((item) => item.month !== bill.month);
  return { store: touch({ ...store, bills: [...others, bill] }), changed: true, info: { bill } };
}

function updateBill(store: Store, id: string, input: unknown): ApplyResult {
  if (!store.bills.some((item) => item.id === id)) throw new AppError(404, "Bolletta non trovata.");
  const bill = normalizeBill(input, id);
  const withoutMonth = store.bills.filter((item) => item.id === id || item.month !== bill.month);
  return {
    store: touch({ ...store, bills: withoutMonth.map((item) => (item.id === id ? bill : item)) }),
    changed: true,
    info: { bill },
  };
}

function removeById(
  store: Store,
  key: "charges" | "wallbox" | "bills" | "expenses" | "maintenance" | "serviceReminders",
  id: string,
  missing: string,
): ApplyResult {
  const list = store[key];
  if (!list.some((item) => item.id === id)) throw new AppError(404, missing);
  return {
    store: touch({ ...store, [key]: list.filter((item) => item.id !== id) }),
    changed: true,
    info: {},
  };
}

function setReminder(store: Store, reminder: Reminder): ApplyResult {
  const everyDays = reminder.everyDays === null || reminder.everyDays === undefined ? null : Number(reminder.everyDays);
  const everyKm = reminder.everyKm === null || reminder.everyKm === undefined ? null : Number(reminder.everyKm);
  if (everyDays !== null && (!Number.isFinite(everyDays) || everyDays < 1 || everyDays > 90)) {
    throw new AppError(400, "I giorni del promemoria devono essere tra 1 e 90.");
  }
  if (everyKm !== null && (!Number.isFinite(everyKm) || everyKm < 20 || everyKm > 5000)) {
    throw new AppError(400, "I chilometri del promemoria devono essere tra 20 e 5000.");
  }
  if (reminder.enabled && everyDays === null && everyKm === null) {
    throw new AppError(400, "Indica ogni quanti giorni oppure ogni quanti chilometri.");
  }
  return {
    store: touch({
      ...store,
      reminder: { enabled: Boolean(reminder.enabled), everyDays, everyKm },
    }),
    changed: true,
    info: {},
  };
}

function setVehicle(store: Store, patch: Partial<Vehicle>): ApplyResult {
  const normalized = vehiclePatch(patch);
  const name = (normalized.name ?? store.vehicle.name).trim().slice(0, 80);
  const plate = (normalized.plate ?? store.vehicle.plate).trim().slice(0, 20);
  const battery = Number(normalized.batteryKwh ?? store.vehicle.batteryKwh);
  const price = Number(normalized.defaultPricePerKwh ?? store.vehicle.defaultPricePerKwh);
  if (!name) throw new AppError(400, "Il nome del veicolo è obbligatorio.");
  if (!Number.isFinite(battery) || battery < 1 || battery > 200) throw new AppError(400, "Capacità batteria non valida.");
  if (!Number.isFinite(price) || price < 0 || price > 5) throw new AppError(400, "Il prezzo predefinito deve essere tra 0 e 5 euro.");
  const year = normalized.year === undefined ? store.vehicle.year ?? null : normalized.year;
  return {
    store: touch({
      ...store,
      vehicle: {
        ...store.vehicle,
        ...normalized,
        name,
        plate,
        batteryKwh: round(battery, 1),
        defaultPricePerKwh: round(price, 4),
        year: year == null ? null : Math.round(year),
      },
    }),
    changed: true,
    info: {},
  };
}

function setMonth(store: Store, month: string, avgTempC: number | null): ApplyResult {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new AppError(400, "Mese non valido.");
  if (avgTempC !== null && (!Number.isFinite(avgTempC) || avgTempC < -30 || avgTempC > 50)) {
    throw new AppError(400, "Temperatura non valida.");
  }
  const months = store.months.filter((item) => item.month !== month);
  if (avgTempC !== null) months.push({ month, avgTempC: round(avgTempC, 1), manual: true });
  return { store: touch({ ...store, months }), changed: true, info: {} };
}

function importCharges(store: Store, incoming: Charge[]): ApplyResult {
  let added = 0;
  let duplicates = 0;
  let enriched = 0;
  const charges = [...store.charges];
  for (const raw of incoming) {
    const charge = buildCharge(raw, { id: raw.id || crypto.randomUUID(), defaultPrice: store.vehicle.defaultPricePerKwh });
    const index = charges.findIndex((item) => sameCharge(item, charge));
    if (index >= 0) {
      const next = fillCharge(charges[index], charge);
      if (JSON.stringify(next) !== JSON.stringify(charges[index])) {
        charges[index] = next;
        enriched++;
      } else duplicates++;
      continue;
    }
    charges.push(charge);
    added++;
    if (charges.length > 5000) throw new AppError(400, "Importazione oltre il limite di 5000 ricariche.");
  }
  const changed = added > 0 || enriched > 0;
  return {
    store: changed ? touch({ ...store, charges }) : store,
    changed,
    info: { added, duplicates, enriched },
  };
}

function fillCharge(current: Charge, incoming: Charge): Charge {
  const keep = (value: string | undefined, next: string | undefined) => (value && value.trim() ? value : next);
  return {
    ...current,
    place: keep(current.place, incoming.place) || current.place,
    notes: keep(current.notes, incoming.notes) || "",
    chargeType: current.chargeType || incoming.chargeType,
    batteryStart: current.batteryStart ?? incoming.batteryStart,
    batteryEnd: current.batteryEnd ?? incoming.batteryEnd,
    durationMin: current.durationMin ?? incoming.durationMin,
    driver: keep(current.driver, incoming.driver),
    paymentMethod: keep(current.paymentMethod, incoming.paymentMethod),
    reason: keep(current.reason, incoming.reason),
    fullCharge: current.fullCharge ?? incoming.fullCharge,
    declaredConsumption: current.declaredConsumption ?? incoming.declaredConsumption,
    distanceKm: current.distanceKm ?? incoming.distanceKm,
  };
}

function importWallbox(store: Store, incoming: WallboxSession[]): ApplyResult {
  let added = 0;
  let duplicates = 0;
  const wallbox = [...store.wallbox];
  for (const raw of incoming) {
    const session = normalizeWallbox(raw, raw.id);
    if (wallbox.some((item) => sameSession(item, session))) {
      duplicates++;
      continue;
    }
    wallbox.push(session);
    added++;
  }
  return {
    store: added ? touch({ ...store, wallbox }) : store,
    changed: added > 0,
    info: { added, duplicates },
  };
}

function importBills(store: Store, incoming: Bill[]): ApplyResult {
  const bills = [...store.bills];
  let added = 0;
  for (const raw of incoming) {
    const bill = normalizeBill(raw, raw.id);
    const index = bills.findIndex((item) => item.month === bill.month);
    if (index >= 0) bills[index] = { ...bill, id: bills[index].id };
    else bills.push(bill);
    added++;
  }
  return { store: added ? touch({ ...store, bills }) : store, changed: added > 0, info: { added } };
}

function importMoneyList(store: Store, key: "expenses" | "maintenance", items: unknown[]): ApplyResult {
  let added = 0;
  let duplicates = 0;
  const list = [...store[key]];
  for (const raw of items) {
    const item = buildMoney(raw);
    if (list.some((current) => sameMoney(current, item))) {
      duplicates++;
      continue;
    }
    list.push(item);
    added++;
    if (list.length > 2000) throw new AppError(400, "Troppe voci.");
  }
  return {
    store: added ? touch({ ...store, [key]: list }) : store,
    changed: added > 0,
    info: { added, duplicates },
  };
}

function addMoney(store: Store, key: "expenses" | "maintenance", input: unknown): ApplyResult {
  const item = buildMoney(input);
  if (store[key].some((current) => sameMoney(current, item))) {
    return { store, changed: false, info: { item, duplicate: true } };
  }
  return { store: touch({ ...store, [key]: [...store[key], item] }), changed: true, info: { item, duplicate: false } };
}

function updateMoney(store: Store, key: "expenses" | "maintenance", id: string, input: unknown): ApplyResult {
  if (!store[key].some((item) => item.id === id)) throw new AppError(404, "Voce non trovata.");
  const item = buildMoney(input, id);
  return {
    store: touch({ ...store, [key]: store[key].map((current) => (current.id === id ? item : current)) }),
    changed: true,
    info: { item },
  };
}

function importReminderList(store: Store, items: unknown[]): ApplyResult {
  let added = 0;
  let duplicates = 0;
  const list = [...store.serviceReminders];
  for (const raw of items) {
    const item = buildServiceReminder(raw);
    if (list.some((current) => sameReminder(current, item))) {
      duplicates++;
      continue;
    }
    list.push(item);
    added++;
  }
  return {
    store: added ? touch({ ...store, serviceReminders: list }) : store,
    changed: added > 0,
    info: { added, duplicates },
  };
}

function addServiceReminder(store: Store, input: unknown): ApplyResult {
  const item = buildServiceReminder(input);
  if (store.serviceReminders.some((current) => sameReminder(current, item))) {
    return { store, changed: false, info: { item, duplicate: true } };
  }
  return { store: touch({ ...store, serviceReminders: [...store.serviceReminders, item] }), changed: true, info: { item, duplicate: false } };
}

function updateServiceReminder(store: Store, id: string, input: unknown): ApplyResult {
  if (!store.serviceReminders.some((item) => item.id === id)) throw new AppError(404, "Promemoria non trovato.");
  const item = buildServiceReminder(input, id);
  return {
    store: touch({ ...store, serviceReminders: store.serviceReminders.map((current) => (current.id === id ? item : current)) }),
    changed: true,
    info: { item },
  };
}

function importLegacy(store: Store, months: unknown[]): ApplyResult {
  const legacyMonths = [...store.legacyMonths];
  const bills = [...store.bills];
  let added = 0;
  for (const raw of months) {
    const month = buildLegacyMonth(raw);
    const index = legacyMonths.findIndex((item) => item.month === month.month);
    if (index >= 0) legacyMonths[index] = month;
    else legacyMonths.push(month);
    added++;
    if (month.billEur !== null && !bills.some((bill) => bill.month === month.month)) {
      bills.push({
        id: crypto.randomUUID(),
        month: month.month,
        totalKwh: 0,
        totalEur: month.billEur,
        fixedEur: 0,
        provisional: month.provisional,
        notes: "Importo della dashboard precedente. I kWh della bolletta non erano indicati.",
      });
    }
  }
  return {
    store: added ? touch({ ...store, legacyMonths, bills }) : store,
    changed: added > 0,
    info: { added, bills: bills.length },
  };
}

function loadSample(store: Store, replace: boolean): ApplyResult {
  const hasData = store.charges.length + store.wallbox.length + store.bills.length + store.expenses.length + store.maintenance.length > 0;
  if (hasData && !replace) throw new AppError(409, "Ci sono già dei dati. Conferma la sostituzione.");
  const sample = sampleStore();
  sample.updatedAt = new Date().toISOString();
  return { store: sample, changed: true, info: { sample: true } };
}

function sameSession(a: WallboxSession, b: WallboxSession): boolean {
  return a.startedAt.slice(0, 16) === b.startedAt.slice(0, 16) && Math.abs(a.kwh - b.kwh) < 0.05;
}

function normalizeWallbox(input: unknown, id?: string): WallboxSession {
  if (!input || typeof input !== "object") throw new AppError(400, "Sessione wallbox non valida.");
  const b = input as Partial<WallboxSession>;
  const startedAt = parseFlexibleDate(String(b.startedAt ?? ""));
  if (!startedAt) throw new AppError(400, "Data di inizio della sessione non valida.");
  const kwh = Number(b.kwh);
  if (!Number.isFinite(kwh) || kwh <= 0 || kwh > 300) throw new AppError(400, "kWh della wallbox non validi.");
  const endedAt = b.endedAt ? parseFlexibleDate(String(b.endedAt)) ?? "" : "";
  const durationMin = b.durationMin === undefined || b.durationMin === null ? undefined : Number(b.durationMin);
  const powerKw = b.powerKw === undefined || b.powerKw === null ? undefined : Number(b.powerKw);
  return {
    id: id || b.id || crypto.randomUUID(),
    startedAt,
    endedAt,
    kwh: round(kwh, 3),
    gridKwh: b.gridKwh && Number(b.gridKwh) > 0 ? round(Number(b.gridKwh), 3) : undefined,
    powerKw: powerKw && Number.isFinite(powerKw) && powerKw > 0 ? round(powerKw, 2) : undefined,
    durationMin: durationMin && Number.isFinite(durationMin) && durationMin > 0 ? Math.round(durationMin) : undefined,
    notes: String(b.notes ?? "").slice(0, 300),
  };
}

function normalizeBill(input: unknown, id?: string): Bill {
  if (!input || typeof input !== "object") throw new AppError(400, "Bolletta non valida.");
  const b = input as Partial<Bill>;
  if (!b.month || !/^\d{4}-\d{2}$/.test(b.month)) throw new AppError(400, "Mese della bolletta non valido.");
  const totalKwh = Number(b.totalKwh);
  const totalEur = Number(b.totalEur);
  const fixedEur = Number(b.fixedEur ?? 0);
  if (!Number.isFinite(totalKwh) || totalKwh < 0 || totalKwh > 100000) throw new AppError(400, "kWh bolletta non validi.");
  if (!Number.isFinite(totalEur) || totalEur < 0 || totalEur > 100000) throw new AppError(400, "Importo bolletta non valido.");
  if (!Number.isFinite(fixedEur) || fixedEur < 0) throw new AppError(400, "Costi fissi non validi.");
  return {
    id: id || b.id || crypto.randomUUID(),
    month: b.month,
    totalKwh: round(totalKwh, 1),
    totalEur: round(totalEur, 2),
    fixedEur: round(fixedEur, 2),
    provisional: Boolean(b.provisional),
    notes: String(b.notes ?? "").slice(0, 300),
  };
}
