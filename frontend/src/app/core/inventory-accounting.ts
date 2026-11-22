import { stockValue } from './accounts';
import { StockItem, StockMovement } from './models';

export function applyMovement(
  item: StockItem,
  movement: StockMovement,
  cost = item.unitCost,
  batch = item.batch,
  expiry = item.expiry,
): StockItem {
  const { delta } = movement;
  if (!Number.isSafeInteger(delta) || !delta || !movement.note.trim())
    throw new Error('Enter a positive whole quantity and a movement reason.');
  if (delta + item.onHand < 0) throw new Error('Stock out cannot exceed the available quantity.');
  const onHand = item.onHand + delta;
  const previousValue = stockValue(item);
  const value = delta < 0 ? Math.round((previousValue * -delta) / item.onHand) : cost * delta;
  const valueFils = previousValue + (delta < 0 ? -value : value);
  if (!Number.isSafeInteger(valueFils) || !Number.isSafeInteger(onHand))
    throw new Error('Check the quantities and costs.');
  const lots = (item.lots ?? [{ batch: item.batch, expiry: item.expiry, quantity: item.onHand }])
    .map((l) => ({ ...l }))
    .sort((a, b) => a.expiry.localeCompare(b.expiry));
  if (delta > 0) {
    const lot = lots.find((l) => l.batch === batch && l.expiry === expiry);
    if (lot) lot.quantity += delta;
    else lots.push({ batch, expiry, quantity: delta });
  } else {
    let remaining = -delta;
    for (const lot of lots) {
      const used = Math.min(remaining, lot.quantity);
      lot.quantity -= used;
      remaining -= used;
    }
  }
  const available = lots
    .filter((l) => l.quantity > 0)
    .sort((a, b) => a.expiry.localeCompare(b.expiry));
  return {
    ...item,
    onHand,
    lots: available,
    batch: available[0]?.batch ?? batch,
    expiry: available[0]?.expiry ?? expiry,
    unitCost: onHand ? Math.round(valueFils / onHand) : item.unitCost,
    valueFils,
    movements: [
      { ...movement, cost: value },
      ...item.movements.map((m) =>
        m.delta < 0 && m.cost === undefined ? { ...m, cost: -m.delta * item.unitCost } : m,
      ),
    ],
  };
}
