import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireRole } from "@/lib/guard";

// GET /api/loans/all — lista TODOS los préstamos con info del cliente y total pagado
export async function GET(req: NextRequest) {
  const user = requireRole(req, ["owner", "admin", "collector"]);
  if (user instanceof NextResponse) return user;
  try {
    const res = await query(`
      SELECT l.id, l.contract_number, l.amount, l.total_a_cobrar, l.interest_rate,
             l.currency, l.dias_plazo, l.fecha_inicio, l.fecha_fin, l.status,
             l.tipo, l.cuota_diaria,
             c.name as client_name,
             COALESCE((SELECT SUM(amount) FROM payments p WHERE p.loan_id = l.id), 0)::float as total_pagado
      FROM loans l
      LEFT JOIN clients c ON c.id = l.client_id
      ORDER BY c.name, l.id DESC
    `);
    return NextResponse.json(res.rows);
  } catch (e: any) {
    console.error("[loans/all] error:", e);
    return NextResponse.json({ error: "Error del servidor" }, { status: 500 });
  }
}
