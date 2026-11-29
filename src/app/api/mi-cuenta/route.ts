import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { getUserFromRequest } from "@/lib/auth";

// GET /api/mi-cuenta — devuelve los préstamos del cliente logueado
export async function GET(req: NextRequest) {
  const user = getUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  if (user.role !== "client") {
    return NextResponse.json({ error: "Esta página es solo para clientes" }, { status: 403 });
  }
  try {
    // Buscar el cliente
    const clientRes = await query("SELECT id, name FROM clients WHERE user_id = $1", [user.id]);
    if (clientRes.rows.length === 0) {
      return NextResponse.json({ error: "Cliente no encontrado" }, { status: 404 });
    }
    const clientId = clientRes.rows[0].id;

    // Obtener préstamos del cliente
    const loansRes = await query(`
      SELECT l.id, l.contract_number, l.amount, l.total_a_cobrar, l.cuota_diaria,
             l.fecha_inicio, l.fecha_fin, l.status,
             COALESCE((SELECT SUM(amount) FROM payments p WHERE p.loan_id = l.id), 0)::float as total_pagado
      FROM loans l
      WHERE l.client_id = $1
      ORDER BY l.id DESC
    `, [clientId]);

    const prestamos = loansRes.rows.map((l: any) => ({
      ...l,
      saldo: Number(l.total_a_cobrar) - Number(l.total_pagado),
    }));

    const totalACobrar = prestamos.reduce((s: number, p: any) => s + Number(p.total_a_cobrar), 0);
    const totalPagado = prestamos.reduce((s: number, p: any) => s + Number(p.total_pagado), 0);

    return NextResponse.json({
      client_name: clientRes.rows[0].name,
      prestamos,
      total_a_cobrar: totalACobrar,
      total_pagado: totalPagado,
    });
  } catch (e: any) {
    console.error("[mi-cuenta] error:", e);
    return NextResponse.json({ error: "Error del servidor" }, { status: 500 });
  }
}
