import { NextResponse } from "next/server";
import { query } from "@/lib/db";

// GET /api/setup-v3 — agrega relación entre clients y users + contador de contratos
export async function GET() {
  try {
    // 1. Relación: clients.user_id → users.id
    await query(`ALTER TABLE clients ADD COLUMN IF NOT EXISTS user_id INTEGER`);
    await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS client_id INTEGER`);

    // 2. Tabla para el contador de contratos (correlativo global)
    await query(`
      CREATE TABLE IF NOT EXISTS contract_counter (
        id SERIAL PRIMARY KEY,
        last_number INTEGER DEFAULT 0
      );
    `);
    // Inicializar si está vacía
    const counterRes = await query("SELECT last_number FROM contract_counter WHERE id = 1");
    if (counterRes.rows.length === 0) {
      await query("INSERT INTO contract_counter (id, last_number) VALUES (1, 0) ON CONFLICT DO NOTHING");
    }

    return NextResponse.json({
      ok: true,
      message: "Setup v3: relación clients↔users + contador de contratos",
    });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e.message }, { status: 500 });
  }
}
