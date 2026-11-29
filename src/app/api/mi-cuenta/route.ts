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

    // Calcular días para vencimiento de cada préstamo
    const hoy = new Date().toISOString().slice(0, 10);
    const hoyDate = new Date(hoy + "T00:00:00");
    const prestamosConVencimiento = prestamos.map((p: any) => {
      let diasParaVencer = null;
      let estadoVencimiento = "";
      if (p.fecha_fin && p.status === "active") {
        const finDate = new Date(p.fecha_fin + "T00:00:00");
        const diffMs = finDate.getTime() - hoyDate.getTime();
        diasParaVencer = Math.round(diffMs / (1000 * 60 * 60 * 24));
        if (diasParaVencer < 0) estadoVencimiento = "vencido";
        else if (diasParaVencer === 0) estadoVencimiento = "hoy";
        else if (diasParaVencer === 1) estadoVencimiento = "manana";
        else if (diasParaVencer <= 3) estadoVencimiento = "proximo";
      }
      return { ...p, dias_para_vencer: diasParaVencer, estado_vencimiento: estadoVencimiento };
    });

    const totalACobrar = prestamosConVencimiento.reduce((s: number, p: any) => s + Number(p.total_a_cobrar), 0);
    const totalPagado = prestamosConVencimiento.reduce((s: number, p: any) => s + Number(p.total_pagado), 0);

    return NextResponse.json({
      client_name: clientRes.rows[0].name,
      prestamos: prestamosConVencimiento,
      total_a_cobrar: totalACobrar,
      total_pagado: totalPagado,
      hoy: hoy,
    });
  } catch (e: any) {
    console.error("[mi-cuenta] error:", e);
    return NextResponse.json({ error: "Error del servidor" }, { status: 500 });
  }
}
