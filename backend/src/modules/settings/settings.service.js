const toSettings = (row) => ({
  deliveryChargePaise: row.delivery_charge_paise,
  reservationMinutes: row.reservation_minutes,
  samePinAreaOnly: row.same_pin_area_only,
  commissionBps: row.commission_bps,
});

/** Reads platform settings. Pass the transaction client when inside a transaction. */
export async function getSettings(db) {
  const { rows } = await db.query('SELECT * FROM platform_settings');
  return toSettings(rows[0]);
}

/** Applies to new orders only. Orders already placed keep their own charges. */
export async function saveSettings(db, settings) {
  const { rows } = await db.query(
    `UPDATE platform_settings SET delivery_charge_paise = $1, reservation_minutes = $2,
       same_pin_area_only = $3, commission_bps = $4 RETURNING *`,
    [
      settings.deliveryChargePaise, settings.reservationMinutes, settings.samePinAreaOnly,
      settings.commissionBps,
    ],
  );
  return toSettings(rows[0]);
}
