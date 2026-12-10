import { getServerSession } from "next-auth/next";
import { authOptions } from "../auth/[...nextauth]/route";
import { NextResponse } from "next/server";
import {
  InventarioService,
  ItemInventarioService,
  PermissaoService,
  AuditoriaService,
  CorrecaoService,
} from "../../../lib/services.js";

export async function GET(request) {
  // Verificar autenticação
  const session = await getServerSession(authOptions);

  if (!session) {
    return NextResponse.json(
      { error: "Acesso negado. Usuário não autenticado." },
      { status: 401 }
    );
  }

  const { searchParams } = new URL(request.url);
  const nomeInventario = searchParams.get("inventario");
  const tombo = searchParams.get("tombo");
  const serie = searchParams.get("serie");
  const busca = searchParams.get("busca");
  const sala = searchParams.get("sala");
  const origem = searchParams.get("origem");
  const formato = searchParams.get("formato");
  const isPreview = searchParams.get("preview") === "1";
  const solicitacaoExportacaoJson =
    origem === "relatorios" && formato === "json-completo";

  if (!nomeInventario) {
    return NextResponse.json(
      { error: "Parâmetro 'inventario' é obrigatório." },
      { status: 400 }
    );
  }

  try {
    // Buscar inventário no banco de dados
    const inventario = await InventarioService.findByName(nomeInventario);

    if (!inventario) {
      return NextResponse.json(
        { error: "Inventário não encontrado." },
        { status: 404 }
      );
    }

    // Verificar permissões de acesso ao inventário
    const hasAccess = await PermissaoService.canAccessInventario(
      session.user.email,
      inventario.nome
    );

    if (!hasAccess) {
      return NextResponse.json(
        {
          error:
            "Acesso negado. Você não tem permissão para acessar este inventário.",
        },
        { status: 403 }
      );
    }

    // Se foi solicitado um tombo específico, buscar apenas esse item
    if (tombo) {
      let item;
      try {
        item = await ItemInventarioService.findByNumero(nomeInventario, tombo);

        if (!item) {
          return NextResponse.json(
            { error: "Item não encontrado." },
            { status: 404 }
          );
        }

        // Modo preview (conferência rápida em lote): retorna apenas os dados básicos do item,
        // evitando queries de correções e gravação de AuditLog para cada conferência.
        if (isPreview) {
          return NextResponse.json(item);
        }
      } catch (error) {
        console.error(`Erro ao buscar item:`, error);
        return NextResponse.json(
          { error: `Erro interno: ${error.message}` },
          { status: 500 }
        );
      }

      // Verificar se o item tem correções (mais eficiente)
      const correcoesItem = await CorrecaoService.findByNumeroOriginal(
        inventario.nome,
        tombo
      );

      // Adicionar informações de correção ao item
      const itemComCorrecoes = {
        ...item,
        temCorrecoes: correcoesItem.length > 0,
        totalCorrecoes: correcoesItem.length,
        ultimaCorrecao:
          correcoesItem.length > 0
            ? correcoesItem[correcoesItem.length - 1].dataCorrecao
            : null,
      };

      // Registrar acesso ao item no log de auditoria
      await AuditoriaService.log(
        "search_item",
        session.user,
        { tombo: tombo },
        inventario.nome
      );

      return NextResponse.json(itemComCorrecoes);
    }

    // Se foi solicitado uma série específica, buscar apenas esse item
    if (serie) {
      let item;
      try {
        item = await ItemInventarioService.findBySerie(nomeInventario, serie);

        if (!item) {
          return NextResponse.json(
            { error: "Item não encontrado." },
            { status: 404 }
          );
        }

        // Modo preview (conferência rápida em lote): retorna apenas os dados básicos do item,
        // evitando queries de correções e gravação de AuditLog para cada conferência.
        if (isPreview) {
          return NextResponse.json(item);
        }
      } catch (error) {
        console.error(`Erro ao buscar item por série:`, error);
        return NextResponse.json(
          { error: `Erro interno: ${error.message}` },
          { status: 500 }
        );
      }

      // Verificar se o item tem correções (mais eficiente)
      const correcoesItem = await CorrecaoService.findByNumeroOriginal(
        inventario.nome,
        item.numero
      );

      // Adicionar informações de correção ao item
      const itemComCorrecoes = {
        ...item,
        temCorrecoes: correcoesItem.length > 0,
        totalCorrecoes: correcoesItem.length,
        ultimaCorrecao:
          correcoesItem.length > 0
            ? correcoesItem[correcoesItem.length - 1].dataCorrecao
            : null,
      };

      // Registrar acesso ao item no log de auditoria
      await AuditoriaService.log(
        "search_item_by_serie",
        session.user,
        { serie: serie },
        inventario.nome
      );

      return NextResponse.json(itemComCorrecoes);
    }

    // Se foi solicitada listagem rápida por sala (pré-visualização leve)
    if (sala) {
      const itensSala = await ItemInventarioService.listBySalaPreview(
        nomeInventario,
        sala
      );
      if (itensSala === null) {
        return NextResponse.json(
          { error: "Inventário não encontrado." },
          { status: 404 }
        );
      }
      return NextResponse.json(itensSala);
    }

    // Se foi solicitada busca por descrição
    if (busca) {
      const itensBusca = await ItemInventarioService.findByDescricao(
        nomeInventario,
        busca
      );

      if (itensBusca === null) {
        return NextResponse.json(
          { error: "Inventário não encontrado." },
          { status: 404 }
        );
      }

      // Enriquecer cada item com informações de correção
      const itensEnriquecidos = await Promise.all(
        itensBusca.map(async (item) => {
          const correcoesItem = await CorrecaoService.findByNumeroOriginal(
            inventario.nome,
            item.numero
          );
          return {
            ...item,
            temCorrecoes: correcoesItem.length > 0,
            totalCorrecoes: correcoesItem.length,
            ultimaCorrecao:
              correcoesItem.length > 0
                ? correcoesItem[correcoesItem.length - 1].dataCorrecao
                : null,
            historicoCorrecoes: correcoesItem,
          };
        })
      );

      await AuditoriaService.log(
        "search_by_name",
        session.user,
        { termo: busca, total_encontrados: itensEnriquecidos.length },
        inventario.nome
      );

      return NextResponse.json(itensEnriquecidos);
    }

    // Retornar todos os itens do inventário
    const itens = await ItemInventarioService.listByInventario(inventario.nome);

    // Buscar todas as correções do inventário de uma vez (mais eficiente)
    const todasCorrecoes = await CorrecaoService.listByInventario(
      inventario.nome
    );

    // Agrupar correções por numero do item
    const correcoesPorItem = {};
    todasCorrecoes.forEach((correcao) => {
      const numero = correcao.numeroItemOriginal;
      if (!correcoesPorItem[numero]) {
        correcoesPorItem[numero] = [];
      }
      correcoesPorItem[numero].push(correcao);
    });

    // Adicionar informações de correção para cada item (sem consultas adicionais)
    const itensComCorrecoes = itens.map((item) => {
      const correcoesItem = correcoesPorItem[item.numero] || [];
      const { dadosExtras, ...itemSemExtras } = item;
      return {
        ...itemSemExtras,
        ...(dadosExtras && typeof dadosExtras === "object" ? dadosExtras : {}),
        temCorrecoes: correcoesItem.length > 0,
        totalCorrecoes: correcoesItem.length,
        ultimaCorrecao:
          correcoesItem.length > 0
            ? correcoesItem[correcoesItem.length - 1].dataCorrecao
            : null,
      };
    });

    // Registrar visualizacao comum ou exportacao auditavel de inventario
    await AuditoriaService.log(
      solicitacaoExportacaoJson ? "export_inventory_json" : "view_inventory",
      session.user,
      {
        total_items: itens.length,
        origem: origem || "api",
        formato: solicitacaoExportacaoJson ? "json-completo" : null,
      },
      inventario.nome
    );

    return NextResponse.json(itensComCorrecoes);
  } catch (error) {
    console.error("Erro ao buscar inventário:", error);
    return NextResponse.json(
      { error: "Erro interno do servidor." },
      { status: 500 }
    );
  }
}
