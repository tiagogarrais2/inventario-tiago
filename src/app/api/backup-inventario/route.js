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

  const { searchParams } = new URL(request.url);
  const nomeInventario = searchParams.get("inventario");

  if (!nomeInventario) {
    return NextResponse.json(
      { error: "O parâmetro 'inventario' é obrigatório." },
      { status: 400 }
    );
  }

  const ip = obterIP(request);
  const userAgent = request.headers.get("user-agent") || "N/A";

  try {
    // 2. Verificar se o inventário existe
    const inventario = await InventarioService.findByName(nomeInventario);

    if (!inventario) {
      return NextResponse.json(
        { error: "Inventário não encontrado." },
        { status: 404 }
      );
    }

    // 3. Verificar se o usuário é o proprietário/administrador do inventário
    const usuario = await UsuarioService.findOrCreateFromSession(session.user);

    if (inventario.proprietarioId !== usuario.id) {
      // Registrar log de auditoria de tentativa de acesso negado
      await AuditoriaService.log("ACESSO_NEGADO_BACKUP", session.user, {
        ip,
        inventario: nomeInventario,
        motivo: "Usuário não é proprietário do inventário",
        userAgent,
      });

      console.warn(
        `[AUDITORIA SEGURANCA] Acesso negado ao backup do inventario "${nomeInventario}" para o usuario ${session.user.email} (IP: ${ip})`
      );

      return NextResponse.json(
        { error: "Apenas o(a) administrador(a) do inventário tem permissão para baixar este backup." },
        { status: 403 }
      );
    }

    // 4. Gerar o backup completo dos dados do inventário
    const backupData = await InventarioService.gerarBackup(
      nomeInventario,
      session.user.email
    );

    // 5. Sanitizar nome do arquivo para download
    const slug = (backupData.inventario.nomeExibicao || nomeInventario)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "") // remove acentos
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "_")
      .replace(/_+/g, "_")
      .replace(/^_+|_+$/g, "");

    const agora = new Date();
    const dataFormatada = agora
      .toISOString()
      .replace(/T/, "_")
      .replace(/:/g, "-")
      .slice(0, 19);

    const filename = `backup-inventario-${slug}-${dataFormatada}.json`;

    // 6. Registrar log de auditoria de sucesso
    await AuditoriaService.log("BACKUP_INVENTARIO_GERADO", session.user, {
      ip,
      inventario: nomeInventario,
      nomeArquivo: filename,
      totalItens: backupData.estatisticas.totalItens,
      totalInventariados: backupData.estatisticas.totalInventariados,
      totalPendentes: backupData.estatisticas.totalPendentes,
      totalCorrecoes: backupData.estatisticas.totalCorrecoes,
      totalSalas: backupData.estatisticas.totalSalas,
      totalServidores: backupData.estatisticas.totalServidores,
      userAgent,
    });

    console.log(
      `[AUDITORIA] Backup do inventario "${nomeInventario}" gerado por ${session.user.email} (IP: ${ip}, Itens: ${backupData.estatisticas.totalItens})`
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
    console.error("[BACKUP] Erro ao gerar backup do inventário:", error);

    return NextResponse.json(
      { error: `Erro ao gerar backup: ${error.message}` },
      { status: 500 }
    );
  }
}
