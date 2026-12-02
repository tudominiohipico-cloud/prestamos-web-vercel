import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { createNotification } from "@/lib/notifications";

// GET /api/cron/vencimientos — revisa préstamos por vencer y crea notificaciones
// Se ejecuta diario (vercel cron)
// Avisa a: 3 días, 2 días, 1 día, 0 días (hoy), y 1 día después de vencido

export async function GET(req: any) {
  const authHeader = req.headers.get("authorization");
  const cronToken = req.headers.get("x-cron-token");
  const expectedToken = process.env.CRON_SECRET;
  const isAuthorized = !expectedToken ||
    authHeader === `Bearer ${expectedToken}` ||
    cronToken === expectedToken;
  if (!isAuthorized) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  try {
    // Fecha de hoy en hora Caracas (UTC-4)
    const now = new Date();
    const caracasNow = new Date(now.getTime() - 4 * 60 * 60 * 1000);
    const hoy = caracasNow.toISOString().slice(0, 10);

    let notifsCreadas = 0;

    // Buscar todos los préstamos activos con fecha_fin
    const loansRes = await query(`
      SELECT l.id, l.client_id, l.contract_number, l.fecha_fin, l.status,
             c.name as client_name, c.user_id as client_user_id
      FROM loans l
      LEFT JOIN clients c ON c.id = l.client_id
      WHERE l.status = 'active' AND l.fecha_fin IS NOT NULL
    `);

    for (const loan of loansRes.rows) {
      const fechaFin = loan.fecha_fin;
      const finDate = new Date(fechaFin + "T00:00:00");
      const hoyDate = new Date(hoy + "T00:00:00");
      const diffMs = finDate.getTime() - hoyDate.getTime();
      const diffDias = Math.round(diffMs / (1000 * 60 * 60 * 24));

      let mensaje = "";
      let tipo = "";
      let titulo = "";

      if (diffDias === 3) {
        tipo = "vence_3_dias";
        titulo = `Préstamo vence en 3 días: ${loan.client_name}`;
        mensaje = `Hola ${loan.client_name}, tu préstamo ${loan.contract_number} vence en 3 días (${fechaFin}). Prepárate para cancelarlo.`;
      } else if (diffDias === 2) {
        tipo = "vence_2_dias";
        titulo = `Préstamo vence en 2 días: ${loan.client_name}`;
        mensaje = `Hola ${loan.client_name}, tu préstamo ${loan.contract_number} vence en 2 días (${fechaFin}). Ya casi.`;
      } else if (diffDias === 1) {
        tipo = "vence_1_dia";
        titulo = `Préstamo vence MAÑANA: ${loan.client_name}`;
        mensaje = `Hola ${loan.client_name}, tu préstamo ${loan.contract_number} vence MAÑANA (${fechaFin}). ¡No se te olvide!`;
      } else if (diffDias === 0) {
        tipo = "vence_hoy";
        titulo = `Préstamo VENCE HOY: ${loan.client_name}`;
        mensaje = `Hola ${loan.client_name}, tu préstamo ${loan.contract_number} vence HOY (${fechaFin}). Pága lo antes posible.`;
      } else if (diffDias === -1) {
        tipo = "vencido_ayer";
        titulo = `Préstamo VENCIDO: ${loan.client_name}`;
        mensaje = `El préstamo ${loan.contract_number} de ${loan.client_name} venció AYER (${fechaFin}) y no se ha pagado.`;
      }

      if (mensaje) {
        // Verificar si ya existe una notificación de este tipo para este préstamo hoy
        const existRes = await query(
          `SELECT id FROM notifications
           WHERE client_id = $1 AND tipo = $2 AND created_at::date = CURRENT_DATE`,
          [loan.client_id, tipo]
        );
        if (existRes.rows.length === 0) {
          await createNotification({
            userId: loan.client_user_id,
            clientId: loan.client_id,
            tipo: tipo,
            titulo: titulo,
            mensaje: mensaje,
          });
          notifsCreadas++;
        }
      }
    }

    return NextResponse.json({
      ok: true,
      fecha: hoy,
      prestamos_revisados: loansRes.rows.length,
      notificaciones_creadas: notifsCreadas,
      timestamp: new Date().toISOString(),
    });
  } catch (e: any) {
    console.error("[cron/vencimientos] error:", e);
    return NextResponse.json({ ok: false, error: e.message }, { status: 500 });
  }
}
