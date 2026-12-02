import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireRole } from "@/lib/guard";

// GET /api/capital - resumen de capital de la casa (TODOS los préstamos)
export async function GET(req: NextRequest) {
  const user = requireRole(req, ["owner", "admin"]);
  if (user instanceof NextResponse) return user;
  try {
    // Capital en calle: suma de (total_a_cobrar - pagado) de TODOS los préstamos activos
    // Si total_a_cobrar es 0 o NULL (préstamo normal), usar amount + interés calculado
    const calleRes = await query(`
      SELECT COALESCE(SUM(
        COALESCE(l.total_a_cobrar, l.amount + (l.amount * l.interest_rate / 100))
        - COALESCE((SELECT SUM(amount) FROM payments p WHERE p.loan_id = l.id), 0)
      ), 0)::float as capital_calle
      FROM loans l
      WHERE l.status = 'active'
    `);
    const capitalCalle = calleRes.rows[0].capital_calle;

    // Cobrado hoy (por fecha de pago = hoy)
    const hoy = new Date().toISOString().slice(0, 10);
    const cobradoRes = await query(`
      SELECT COALESCE(SUM(amount), 0)::float as total
      FROM payments
      WHERE payment_date = $1
    `, [hoy]);
    const cobradoHoy = cobradoRes.rows[0].total;

    // Total prestado histórico (TODOS los préstamos)
    const prestadoRes = await query(`
      SELECT COALESCE(SUM(amount), 0)::float as total
      FROM loans
    `);
    const totalPrestado = prestadoRes.rows[0].total;

    // Total a cobrar histórico (TODOS los préstamos)
    const totalCobrarRes = await query(`
      SELECT COALESCE(SUM(COALESCE(l.total_a_cobrar, l.amount + (l.amount * l.interest_rate / 100))), 0)::float as total
      FROM loans l
    `);
    const totalACobrarHist = totalCobrarRes.rows[0].total;

    // Total cobrado (acumulado, TODOS los préstamos)
    const cobradoTotalRes = await query(`
      SELECT COALESCE(SUM(amount), 0)::float as total
      FROM payments
    `);
    const cobradoTotal = cobradoTotalRes.rows[0].total;

    // Ganancia = total cobrado - capital prestado (lo que se ha recuperado de capital)
    const ganancia = cobradoTotal - totalPrestado;

    return NextResponse.json({
      capital_calle: capitalCalle,
      cobrado_hoy: cobradoHoy,
      total_prestado: totalPrestado,
      total_a_cobrar_hist: totalACobrarHist,
      cobrado_total: cobradoTotal,
      ganancia: ganancia,
      fecha: hoy,
    });
  } catch (e: any) {
    console.error("[capital GET] error:", e);
    return NextResponse.json({ error: "Error del servidor" }, { status: 500 });
  }
}
