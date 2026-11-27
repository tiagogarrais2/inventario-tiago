import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "../auth/[...nextauth]/route";
import { obterIP } from "../../lib/auditoria";
import {
  UsuarioService,
  InventarioService,
  AuditoriaService,
} from "../../../lib/services.js";

export async function GET(request) {
  // 1. Verificar autenticação
  const session = await getServerSession(authOptions);

  if (!session || !session.user) {
    return NextResponse.json(
      { error: "Acesso negado. Usuário não autenticado." },
      { status: 401 }
    );
  }

  const ip = obterIP(request);
  const userAgent = request.headers.get("user-agent") || "N/A";

  try {
    const usuario = await UsuarioService.findOrCreateFromSession(session.user);

    // 2. Gerar o backup global de todos os inventários
    const backupData = await InventarioService.gerarBackupGlobal(
      session.user.email
    );

    const agora = new Date();
    const dataFormatada = agora
      .toISOString()
      .replace(/T/, "_")
      .replace(/:/g, "-")
      .slice(0, 19);

    const filename = `backup-global-completo-${dataFormatada}.json`;

    // 3. Registrar log de auditoria de sucesso para o backup global
    await AuditoriaService.log("BACKUP_GLOBAL_GERADO", session.user, {
      ip,
      nomeArquivo: filename,
      totalInventarios: backupData.estatisticasGlobais.totalInventarios,
      totalItens: backupData.estatisticasGlobais.totalItens,
      totalInventariados: backupData.estatisticasGlobais.totalInventariados,
      totalPendentes: backupData.estatisticasGlobais.totalPendentes,
      totalCorrecoes: backupData.estatisticasGlobais.totalCorrecoes,
      totalSalas: backupData.estatisticasGlobais.totalSalas,
      totalServidores: backupData.estatisticasGlobais.totalServidores,
      userAgent,
    });

    console.log(
      `[AUDITORIA] Backup global do sistema gerado por ${session.user.email} (IP: ${ip}, Inventarios: ${backupData.estatisticasGlobais.totalInventarios}, Itens: ${backupData.estatisticasGlobais.totalItens})`
    );

    const jsonConteudo = JSON.stringify(backupData, null, 2);

    return new NextResponse(jsonConteudo, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    });
  } catch (error) {
    console.error("[BACKUP GLOBAL] Erro ao gerar backup global:", error);

    return NextResponse.json(
      { error: `Erro ao gerar backup global: ${error.message}` },
      { status: 500 }
    );
  }
}
