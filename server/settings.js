export function getSettings(db) {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const out = {};
  for (const row of rows) out[row.key] = row.value;
  return {
    serviceChargePct: Number(out.service_charge_pct ?? 10),
    vatPct: Number(out.vat_pct ?? 13),
    currency: out.currency || 'NPR',
    invoicePrefix: out.invoice_prefix || 'INV',
  };
}

export function setSetting(db, key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, String(value));
}
