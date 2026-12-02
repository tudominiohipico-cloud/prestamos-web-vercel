import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireRole } from "@/lib/guard";
import { sanitize, getIp } from "@/lib/auth";
import { logAudit } from "@/lib/audit";

// GET /api/loans?status=active  →  lista todos los préstamos
// GET /api/loans?client_id=1   →  lista préstamos de un cliente
export async function GET(req: NextRequest) {
  const user = requireRole(req, ["owner", "admin", "collector"]);
  if (user instanceof NextResponse) return user;
  const url = new URL(req.url);
  const status = url.searchParams.get("status");
  const clientId = url.searchParams.get("client_id");
  try {
    if (clientId) {
      const res = await query("SELECT * FROM loans WHERE client_id = $1 ORDER BY id DESC", [clientId]);
      return NextResponse.json(res.rows);
    }
    if (status) {
      const res = await query("SELECT * FROM loans WHERE status = $1 ORDER BY id DESC", [status]);
      return NextResponse.json(res.rows);
    }
    const res = await query("SELECT * FROM loans ORDER BY id DESC");
    return NextResponse.json(res.rows);
  } catch (e: any) {
    return NextResponse.json({ error: "Error del servidor" }, { status: 500 });
  }
}

// POST /api/loans - Crear préstamo (contrato automático + días)
export async function POST(req: NextRequest) {
  const user = requireRole(req, ["owner", "admin", "collector"]);
  if (user instanceof NextResponse) return user;
  let body: any;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }
  const clientId = Number(body.client_id);
  const amount = Number(body.amount);
  const interestRate = Number(body.interest_rate);
  const currency = sanitize(body.currency || "VES").slice(0, 10) || "VES";
  const diasPlazo = Number(body.dias_plazo) || 0;

  if (!Number.isFinite(clientId) || clientId < 1)
    return NextResponse.json({ error: "client_id inválido" }, { status: 422 });
  if (!Number.isFinite(amount) || amount <= 0)
    return NextResponse.json({ error: "amount inválido" }, { status: 422 });
  if (!Number.isFinite(interestRate) || interestRate < 0)
    return NextResponse.json({ error: "interest_rate inválido" }, { status: 422 });
  if (!Number.isFinite(diasPlazo) || diasPlazo < 1)
    return NextResponse.json({ error: "Días de plazo requerido (mínimo 1)" }, { status: 422 });

  // Calcular fecha de fin (sumando días naturales)
  const fechaInicioStr = new Date().toISOString().slice(0, 10);
  const inicioDate = new Date(fechaInicioStr + "T00:00:00");
  inicioDate.setDate(inicioDate.getDate() + diasPlazo);
  const fechaFin = inicioDate.toISOString().slice(0, 10);

  // Calcular total a cobrar = amount + (amount * interest_rate / 100)
  const totalACobrar = amount + (amount * interestRate / 100);

  try {
    // === Generar número de contrato correlativo global ===
    await query("UPDATE contract_counter SET last_number = last_number + 1 WHERE id = 1");
    const counterRes = await query("SELECT last_number FROM contract_counter WHERE id = 1");
    const numeroContrato = String(counterRes.rows[0].last_number).padStart(6, "0");
    const contractNumber = `PST-${numeroContrato}`;

    const res = await query(
      `INSERT INTO loans (client_id, contract_number, amount, interest_rate, currency, dias_plazo, fecha_inicio, fecha_fin, total_a_cobrar, creado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id, contract_number`,
      [clientId, contractNumber, amount, interestRate, currency, diasPlazo, fechaInicioStr, fechaFin, totalACobrar, user.id]
    );
    await logAudit({
      userId: user.id, action: "create_loan", entity: "loan",
      entityId: res.rows[0].id, ip: getIp(req),
      details: { client_id: clientId, contract_number: contractNumber, amount, currency, dias_plazo: diasPlazo },
    });
    return NextResponse.json({
      ...res.rows[0],
      message: `Préstamo creado. Contrato: ${contractNumber}`,
    });
  } catch (e: any) {
    return NextResponse.json({ error: "Error del servidor: " + e.message }, { status: 500 });
  }
}
