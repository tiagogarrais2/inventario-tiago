import prisma from "./db.js";
import nodemailer from "nodemailer";
import { isAdminEmail } from "./admin.js";

function sortByNomePtBr(items) {
  return items.sort((itemA, itemB) =>
    itemA.nome.localeCompare(itemB.nome, "pt-BR", {
      sensitivity: "base",
      numeric: true,
    }),
  );
}

// Service para gerenciar usuários
class UsuarioService {
  static async findOrCreateFromSession(sessionUser) {
    const email = sessionUser.email;

    let usuario = await prisma.usuario.findUnique({
      where: { email },
    });

    if (!usuario) {
      usuario = await prisma.usuario.create({
        data: {
          email,
          nome: sessionUser.name || email.split("@")[0],
        },
      });
    } else {
      // Atualizar o nome se temos um nome melhor do NextAuth
      if (
        sessionUser.name &&
        sessionUser.name !== usuario.nome &&
        sessionUser.name !== email.split("@")[0]
      ) {
        usuario = await prisma.usuario.update({
          where: { email },
          data: { nome: sessionUser.name },
        });
      }
    }

    return usuario;
  }

  static async findByEmail(email) {
    return await prisma.usuario.findUnique({
      where: { email },
    });
  }
}

// Service para gerenciar inventários
class InventarioService {
  static async findByName(nome) {
    try {
      return await prisma.inventario.findUnique({
        where: { nome },
        include: {
          proprietario: {
            select: { email: true, nome: true },
          },
        },
      });
    } catch (error) {
      console.error(`Erro em findByName:`, error);
      throw error;
    }
  }

  static async create(
    nome,
    nomeExibicao = null,
    userEmail = null,
    importMetadata = {},
  ) {
    let proprietarioId = null;

    if (userEmail) {
      const proprietario = await UsuarioService.findOrCreateFromSession({
        email: userEmail,
        name: userEmail.split("@")[0],
      });
      proprietarioId = proprietario.id;
    }

    return await prisma.inventario.create({
      data: {
        nome,
        nomeExibicao: nomeExibicao || nome,
        proprietarioId,
        importFormat: importMetadata.format || undefined,
        importMapping: importMetadata.mapping || undefined,
      },
    });
  }

  static async isOwner(nomeInventario, userEmail) {
    const inventario = await this.findByName(nomeInventario);
    if (!inventario) return false;

    const usuario = await UsuarioService.findByEmail(userEmail);
    if (!usuario) return false;

    return inventario.proprietarioId === usuario.id;
  }

  static async checkPermissions(nomeInventario, userEmail) {
    const inventario = await this.findByName(nomeInventario);
    if (!inventario) {
      return { hasAccess: false, isOwner: false, inventario: null };
    }

    const usuario = await UsuarioService.findByEmail(userEmail);
    if (!usuario) {
      return { hasAccess: false, isOwner: false, inventario: null };
    }

    const isOwner = inventario.proprietarioId === usuario.id;
    if (isOwner) {
      return { hasAccess: true, isOwner: true, inventario };
    }

    const permissao = await prisma.permissao.findUnique({
      where: {
        inventarioId_usuarioId: {
          inventarioId: inventario.id,
          usuarioId: usuario.id,
        },
      },
    });

    return {
      hasAccess: permissao?.ativa === true,
      isOwner: false,
      inventario,
    };
  }

  static async listUserInventarios(userEmail) {
    const usuario = await UsuarioService.findByEmail(userEmail);
    if (!usuario) return [];

    // Buscar inventários onde o usuário é proprietário
    const inventariosProprietario = await prisma.inventario.findMany({
      where: { proprietarioId: usuario.id },
      select: {
        id: true,
        nome: true,
        nomeExibicao: true,
        createdAt: true,
        proprietario: {
          select: {
            nome: true,
            email: true,
          },
        },
        _count: {
          select: { itens: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    // Buscar inventários onde o usuário tem permissão
    const permissoes = await prisma.permissao.findMany({
      where: {
        usuarioId: usuario.id,
        ativa: true,
      },
      include: {
        inventario: {
          select: {
            id: true,
            nome: true,
            nomeExibicao: true,
            createdAt: true,
            proprietario: {
              select: {
                nome: true,
                email: true,
              },
            },
            _count: {
              select: { itens: true },
            },
          },
        },
      },
    });

    const inventariosComPermissao = permissoes
      .map((p) => p.inventario)
      .filter((inv) => inv !== null);

    // Combinar e remover duplicatas
    const todosInventarios = [
      ...inventariosProprietario,
      ...inventariosComPermissao,
    ];
    const inventariosUnicos = todosInventarios.filter(
      (inventario, index, self) =>
        inventario &&
        index === self.findIndex((i) => i && i.id === inventario.id),
    );

    return inventariosUnicos;
  }

  static async excluirCompleto(inventarioId) {
    // Excluir em cascata todos os dados relacionados ao inventário
    try {
      // 1. Excluir correções relacionadas
      await prisma.correcaoItem.deleteMany({
        where: { inventarioId: inventarioId },
      });

      // 2. Excluir itens do inventário
      await prisma.itemInventario.deleteMany({
        where: { inventarioId: inventarioId },
      });

      // 3. Excluir salas do inventário
      await prisma.sala.deleteMany({
        where: { inventarioId: inventarioId },
      });

      // 4. Excluir cabeçalhos do inventário
      await prisma.cabecalhoInventario.deleteMany({
        where: { inventarioId: inventarioId },
      });

      // 5. Excluir permissões do inventário
      await prisma.permissao.deleteMany({
        where: { inventarioId: inventarioId },
      });

      // 6. Excluir auditorias relacionadas
      await prisma.auditLog.deleteMany({
        where: { inventarioId: inventarioId },
      });

      // 7. Excluir servidores do inventário
      await prisma.servidor.deleteMany({
        where: { inventarioId: inventarioId },
      });

      // 8. Excluir logs de e-mail do inventário
      await prisma.emailLog.deleteMany({
        where: { inventarioId: inventarioId },
      });

      // 9. Excluir templates de e-mail do inventário
      await prisma.emailTemplate.deleteMany({
        where: { inventarioId: inventarioId },
      });

      // 10. Por último, excluir o inventário
      await prisma.inventario.delete({
        where: { id: inventarioId },
      });

      console.log(
        `[EXCLUSAO] Inventário ${inventarioId} e todos os dados relacionados excluídos com sucesso`,
      );

      return true;
    } catch (error) {
      console.error(
        `[EXCLUSAO] Erro ao excluir inventário ${inventarioId}:`,
        error,
      );
      throw error;
    }
  }

  static async findByOwner(usuarioId) {
    try {
      return await prisma.inventario.findMany({
        where: { proprietarioId: usuarioId },
        include: {
          _count: {
            select: {
              itens: true,
              correcoes: true,
              permissoes: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      });
    } catch (error) {
      console.error(
        "[INVENTARIO] Erro ao buscar inventários do proprietário:",
        error,
      );
      throw error;
    }
  }

  static async findByUser(usuarioId) {
    try {
      return await prisma.inventario.findMany({
        where: {
          OR: [
            { proprietarioId: usuarioId },
            {
              permissoes: {
                some: {
                  usuarioId: usuarioId,
                  ativa: true,
                },
              },
            },
          ],
        },
        include: {
          proprietario: {
            select: { nome: true, email: true },
          },
          _count: {
            select: {
              itens: true,
              correcoes: true,
              permissoes: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      });
    } catch (error) {
      console.error(
        "[INVENTARIO] Erro ao buscar inventários do usuário:",
        error,
      );
      throw error;
    }
  }

  static async getEstatisticasGerais(usuarioId) {
    try {
      // Buscar inventários do usuário
      const inventarios = await this.findByUser(usuarioId);
      const inventarioIds = inventarios.map((inv) => inv.id);

      if (inventarioIds.length === 0) {
        return {
          totalItens: 0,
          itensInventariados: 0,
          itensNaoInventariados: 0,
          totalCorrecoes: 0,
          percentualConcluido: 0,
        };
      }

      // Buscar estatísticas dos itens
      const [totalItens, itensInventariados, totalCorrecoes] =
        await Promise.all([
          prisma.itemInventario.count({
            where: { inventarioId: { in: inventarioIds } },
          }),
          prisma.itemInventario.count({
            where: {
              inventarioId: { in: inventarioIds },
              dataInventario: { not: null },
            },
          }),
          prisma.correcaoItem.count({
            where: { inventarioId: { in: inventarioIds } },
          }),
        ]);

      const itensNaoInventariados = totalItens - itensInventariados;
      const percentualConcluido =
        totalItens > 0
          ? Math.round((itensInventariados / totalItens) * 100)
          : 0;

      return {
        totalItens,
        itensInventariados,
        itensNaoInventariados,
        totalCorrecoes,
        percentualConcluido,
      };
    } catch (error) {
      console.error("[INVENTARIO] Erro ao buscar estatísticas gerais:", error);
      throw error;
    }
  }

  static async getEstatisticasInventario(inventarioId) {
    try {
      // Datas para cálculo do ritmo diário e recente
      const agora = new Date();
      const inicioHoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
      const inicioOntem = new Date(inicioHoje);
      inicioOntem.setDate(inicioOntem.getDate() - 1);
      const inicio7Dias = new Date(inicioHoje);
      inicio7Dias.setDate(inicio7Dias.getDate() - 6); // últimos 7 dias incluindo hoje
      const inicio30Dias = new Date(inicioHoje);
      inicio30Dias.setDate(inicio30Dias.getDate() - 29); // últimos 30 dias incluindo hoje

      // Buscar estatísticas gerais e recortes temporais
      const [
        totalItens,
        itensInventariados,
        totalCorrecoes,
        totalSalas,
        itensHoje,
        itensOntem,
        itensUltimos7Dias,
        itensUltimos30Dias,
        itensRecentesPorData,
      ] = await Promise.all([
        prisma.itemInventario.count({
          where: { inventarioId },
        }),
        prisma.itemInventario.count({
          where: {
            inventarioId,
            dataInventario: { not: null },
          },
        }),
        prisma.correcaoItem.count({
          where: { inventarioId },
        }),
        prisma.sala.count({
          where: { inventarioId },
        }),
        prisma.itemInventario.count({
          where: {
            inventarioId,
            dataInventario: { gte: inicioHoje },
          },
        }),
        prisma.itemInventario.count({
          where: {
            inventarioId,
            dataInventario: {
              gte: inicioOntem,
              lt: inicioHoje,
            },
          },
        }),
        prisma.itemInventario.count({
          where: {
            inventarioId,
            dataInventario: { gte: inicio7Dias },
          },
        }),
        prisma.itemInventario.count({
          where: {
            inventarioId,
            dataInventario: { gte: inicio30Dias },
          },
        }),
        // Buscar itens dos últimos 7 dias para compor o histórico dia a dia
        prisma.itemInventario.findMany({
          where: {
            inventarioId,
            dataInventario: {
              gte: new Date(inicioHoje.getTime() - 6 * 24 * 60 * 60 * 1000),
            },
          },
          select: {
            dataInventario: true,
          },
        }),
      ]);

      // Agrupar contagem por dia para os últimos 7 dias
      const contagemPorDiaMap = {};
      for (let i = 6; i >= 0; i--) {
        const d = new Date(inicioHoje.getTime() - i * 24 * 60 * 60 * 1000);
        const chaveDia = d.toISOString().split("T")[0]; // YYYY-MM-DD
        contagemPorDiaMap[chaveDia] = 0;
      }

      itensRecentesPorData.forEach((item) => {
        if (item.dataInventario) {
          const d = new Date(item.dataInventario);
          const chaveDia = d.toISOString().split("T")[0];
          if (contagemPorDiaMap[chaveDia] !== undefined) {
            contagemPorDiaMap[chaveDia]++;
          }
        }
      });

      const historicoDias = Object.keys(contagemPorDiaMap)
        .sort()
        .map((dataIso) => {
          const [ano, mes, dia] = dataIso.split("-");
          return {
            data: dataIso,
            dataFormatada: `${dia}/${mes}`,
            quantidade: contagemPorDiaMap[dataIso],
          };
        });

      const itensNaoInventariados = totalItens - itensInventariados;
      const percentualConcluido =
        totalItens > 0
          ? Math.round((itensInventariados / totalItens) * 100)
          : 0;

      return {
        totalItens,
        itensInventariados,
        itensNaoInventariados,
        totalCorrecoes,
        totalSalas,
        percentualConcluido,
        ritmo: {
          hoje: itensHoje,
          ontem: itensOntem,
          ultimos7Dias: itensUltimos7Dias,
          ultimos30Dias: itensUltimos30Dias,
          historicoDias,
        },
      };
    } catch (error) {
      console.error(
        "[INVENTARIO] Erro ao buscar estatísticas do inventário:",
        error,
      );
      throw error;
    }
  }

  static async getEstatisticasPorSala(inventarioId) {
    try {
      // Buscar todas as salas com estatísticas
      const salasRaw = await prisma.sala.findMany({
        where: { inventarioId },
        select: { nome: true },
      });
      const salas = sortByNomePtBr(salasRaw);

      const estatisticasSalas = await Promise.all(
        salas.map(async (sala) => {
          const [totalItens, itensInventariados] = await Promise.all([
            prisma.itemInventario.count({
              where: {
                inventarioId,
                sala: sala.nome,
              },
            }),
            prisma.itemInventario.count({
              where: {
                inventarioId,
                sala: sala.nome,
                dataInventario: { not: null },
              },
            }),
          ]);

          const percentual =
            totalItens > 0
              ? Math.round((itensInventariados / totalItens) * 100)
              : 0;

          return {
            nome: sala.nome,
            totalItens,
            itensInventariados,
            itensNaoInventariados: totalItens - itensInventariados,
            percentual,
          };
        }),
      );

      return estatisticasSalas;
    } catch (error) {
      console.error(
        "[INVENTARIO] Erro ao buscar estatísticas por sala:",
        error,
      );
      throw error;
    }
  }

  static async getResumoCorrecoes(inventarioId) {
    try {
      const correcoes = await prisma.correcaoItem.findMany({
        where: { inventarioId },
        include: {
          inventariante: {
            select: { nome: true },
          },
        },
        orderBy: { dataCorrecao: "desc" },
        take: 10,
      });

      const totalCorrecoes = await prisma.correcaoItem.count({
        where: { inventarioId },
      });

      const correcoesPorUsuario = await prisma.correcaoItem.groupBy({
        by: ["inventarianteId"],
        where: { inventarioId },
        _count: {
          id: true,
        },
        orderBy: {
          _count: {
            id: "desc",
          },
        },
      });

      return {
        total: totalCorrecoes,
        recentes: correcoes,
        porUsuario: correcoesPorUsuario,
      };
    } catch (error) {
      console.error("[INVENTARIO] Erro ao buscar resumo de correções:", error);
      throw error;
    }
  }

  static async updateCargoProprietario(nomeInventario, cargo) {
    return await prisma.inventario.update({
      where: { nome: nomeInventario },
      data: { cargoProprietario: cargo },
    });
  }

  static async duplicar(nomeInventarioOrigem, novoNomeExibicao, userEmail) {
    const usuario = await UsuarioService.findByEmail(userEmail);
    if (!usuario) {
      throw new Error("Usuário não encontrado.");
    }

    const inventarioOrigem = await prisma.inventario.findUnique({
      where: { nome: nomeInventarioOrigem },
      include: {
        itens: true,
        salas: true,
        servidores: true,
        cabecalhos: true,
        emailTemplates: true,
      },
    });

    if (!inventarioOrigem) {
      throw new Error("Inventário de origem não encontrado.");
    }

    if (inventarioOrigem.proprietarioId !== usuario.id) {
      throw new Error("Apenas o proprietário do inventário pode duplicá-lo.");
    }

    const userPrefix = userEmail.split("@")[0].replace(/[^a-zA-Z0-9]/g, "");
    const novoNomeSlug = `inventario-${Date.now()}-${userPrefix}`;

    const novoInventario = await prisma.$transaction(
      async (tx) => {
        // 1. Criar novo inventário
        const criado = await tx.inventario.create({
          data: {
            nome: novoNomeSlug,
            nomeExibicao:
              novoNomeExibicao || `${inventarioOrigem.nomeExibicao} (Cópia)`,
            proprietarioId: usuario.id,
            cargoProprietario: inventarioOrigem.cargoProprietario,
            importFormat: inventarioOrigem.importFormat,
            importMapping: inventarioOrigem.importMapping || undefined,
          },
        });

        // 2. Duplicar Salas
        if (inventarioOrigem.salas.length > 0) {
          await tx.sala.createMany({
            data: inventarioOrigem.salas.map((sala) => ({
              inventarioId: criado.id,
              nome: sala.nome,
            })),
          });
        }

        // 3. Duplicar Servidores
        if (inventarioOrigem.servidores.length > 0) {
          await tx.servidor.createMany({
            data: inventarioOrigem.servidores.map((srv) => ({
              inventarioId: criado.id,
              nome: srv.nome,
              email: srv.email,
            })),
          });
        }

        // 4. Duplicar Cabeçalhos
        if (inventarioOrigem.cabecalhos.length > 0) {
          await tx.cabecalhoInventario.createMany({
            data: inventarioOrigem.cabecalhos.map((cab) => ({
              inventarioId: criado.id,
              campo: cab.campo,
              ordem: cab.ordem,
            })),
          });
        }

        // 5. Duplicar Templates de E-mail
        if (inventarioOrigem.emailTemplates.length > 0) {
          await tx.emailTemplate.createMany({
            data: inventarioOrigem.emailTemplates.map((tpl) => ({
              inventarioId: criado.id,
              autorId: usuario.id,
              titulo: tpl.titulo,
              assunto: tpl.assunto,
              mensagem: tpl.mensagem,
              tipo: tpl.tipo,
            })),
          });
        }

        // 6. Duplicar Itens do Inventário
        if (inventarioOrigem.itens.length > 0) {
          const itemsData = inventarioOrigem.itens.map((item) => ({
            inventarioId: criado.id,
            numero: item.numero,
            status: item.status,
            ed: item.ed,
            contaContabil: item.contaContabil,
            descricao: item.descricao,
            rotulos: item.rotulos,
            cargaAtual: item.cargaAtual,
            setorResponsavel: item.setorResponsavel,
            campusCarga: item.campusCarga,
            cargaContabil: item.cargaContabil,
            valorAquisicao: item.valorAquisicao,
            valorDepreciado: item.valorDepreciado,
            numeroNotaFiscal: item.numeroNotaFiscal,
            numeroSerie: item.numeroSerie,
            dataEntrada: item.dataEntrada,
            dataCarga: item.dataCarga,
            fornecedor: item.fornecedor,
            marca: item.marca,
            modelo: item.modelo,
            sala: item.sala,
            setor: item.setor,
            estadoConservacao: item.estadoConservacao,
            dadosExtras: item.dadosExtras || undefined,
            dataInventario: item.dataInventario,
            inventarianteId: item.inventarianteId,
            salaEncontrada: item.salaEncontrada,
            statusInventario: item.statusInventario,
            observacoesInventario: item.observacoesInventario,
            cadastradoDuranteInventario: item.cadastradoDuranteInventario,
          }));

          await tx.itemInventario.createMany({
            data: itemsData,
          });
        }

        // 7. Log de Auditoria
        await tx.auditLog.create({
          data: {
            acao: "DUPLICAR_INVENTARIO",
            usuarioId: usuario.id,
            inventarioId: criado.id,
            detalhes: {
              inventarioOrigem: nomeInventarioOrigem,
              novoNomeExibicao: criado.nomeExibicao,
              totalItensDuplicados: inventarioOrigem.itens.length,
            },
          },
        });

        return criado;
      },
      {
        timeout: 60000,
      }
    );

    return novoInventario;
  }

  static async gerarBackup(nomeInventario, userEmail) {
    const usuario = await UsuarioService.findByEmail(userEmail);
    if (!usuario) {
      throw new Error("Usuário não encontrado.");
    }

    const inventario = await prisma.inventario.findUnique({
      where: { nome: nomeInventario },
      include: {
        proprietario: {
          select: { email: true, nome: true },
        },
        cabecalhos: {
          orderBy: { ordem: "asc" },
        },
        salas: {
          orderBy: { nome: "asc" },
        },
        servidores: {
          orderBy: { nome: "asc" },
        },
        permissoes: {
          include: {
            usuario: { select: { email: true, nome: true } },
          },
        },
        itens: {
          include: {
            inventariante: { select: { email: true, nome: true } },
          },
          orderBy: { numero: "asc" },
        },
        correcoes: {
          include: {
            inventariante: { select: { email: true, nome: true } },
          },
          orderBy: { createdAt: "desc" },
        },
        emailTemplates: true,
        emailLogs: {
          include: {
            remetente: { select: { email: true, nome: true } },
          },
          orderBy: { createdAt: "desc" },
        },
      },
    });

    if (!inventario) {
      throw new Error("Inventário não encontrado.");
    }

    if (inventario.proprietarioId !== usuario.id) {
      throw new Error("Apenas o proprietário do inventário pode gerar o backup.");
    }

    const totalItens = inventario.itens.length;
    const totalInventariados = inventario.itens.filter((i) => !!i.dataInventario).length;
    const totalPendentes = totalItens - totalInventariados;

    return {
      versaoBackup: "1.0",
      sistema: "Sistema Informatizado de Inventário Patrimonial (IFCE)",
      geradoEm: new Date().toISOString(),
      geradoPor: {
        nome: usuario.nome,
        email: usuario.email,
      },
      estatisticas: {
        totalItens,
        totalInventariados,
        totalPendentes,
        totalSalas: inventario.salas.length,
        totalServidores: inventario.servidores.length,
        totalCorrecoes: inventario.correcoes.length,
        totalTemplatesEmail: inventario.emailTemplates.length,
        totalEmailsEnviados: inventario.emailLogs.length,
      },
      inventario: {
        id: inventario.id,
        nome: inventario.nome,
        nomeExibicao: inventario.nomeExibicao,
        importFormat: inventario.importFormat,
        importMapping: inventario.importMapping,
        cargoProprietario: inventario.cargoProprietario,
        createdAt: inventario.createdAt,
        updatedAt: inventario.updatedAt,
        proprietario: inventario.proprietario,
        cabecalhos: inventario.cabecalhos,
        salas: inventario.salas,
        servidores: inventario.servidores,
        permissoes: inventario.permissoes,
        itens: inventario.itens,
        correcoes: inventario.correcoes,
        emailTemplates: inventario.emailTemplates,
        emailLogs: inventario.emailLogs,
      },
    };
  }

  static async gerarBackupGlobal(userEmail) {
    if (!isAdminEmail(userEmail)) {
      throw new Error(
        "Acesso negado. Apenas Administradores Gerais podem gerar o backup global."
      );
    }

    const usuario = await UsuarioService.findByEmail(userEmail);
    if (!usuario) {
      throw new Error("Usuário não encontrado.");
    }

    // Buscar todos os inventários com todos os dados relacionados
    const inventarios = await prisma.inventario.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        proprietario: {
          select: { email: true, nome: true },
        },
        cabecalhos: {
          orderBy: { ordem: "asc" },
        },
        salas: {
          orderBy: { nome: "asc" },
        },
        servidores: {
          orderBy: { nome: "asc" },
        },
        permissoes: {
          include: {
            usuario: { select: { email: true, nome: true } },
          },
        },
        itens: {
          include: {
            inventariante: { select: { email: true, nome: true } },
          },
          orderBy: { numero: "asc" },
        },
        correcoes: {
          include: {
            inventariante: { select: { email: true, nome: true } },
          },
          orderBy: { createdAt: "desc" },
        },
        emailTemplates: true,
        emailLogs: {
          include: {
            remetente: { select: { email: true, nome: true } },
          },
          orderBy: { createdAt: "desc" },
        },
      },
    });

    let totalItensGeral = 0;
    let totalInventariadosGeral = 0;
    let totalCorrecoesGeral = 0;
    let totalSalasGeral = 0;
    let totalServidoresGeral = 0;

    for (const inv of inventarios) {
      totalItensGeral += inv.itens.length;
      totalInventariadosGeral += inv.itens.filter((i) => !!i.dataInventario).length;
      totalCorrecoesGeral += inv.correcoes.length;
      totalSalasGeral += inv.salas.length;
      totalServidoresGeral += inv.servidores.length;
    }

    return {
      versaoBackup: "1.0-FULL",
      tipo: "DISASTER_RECOVERY_GLOBAL",
      sistema: "Sistema Informatizado de Inventário Patrimonial (IFCE)",
      geradoEm: new Date().toISOString(),
      geradoPor: {
        nome: usuario.nome,
        email: usuario.email,
      },
      estatisticasGlobais: {
        totalInventarios: inventarios.length,
        totalItens: totalItensGeral,
        totalInventariados: totalInventariadosGeral,
        totalPendentes: totalItensGeral - totalInventariadosGeral,
        totalSalas: totalSalasGeral,
        totalServidores: totalServidoresGeral,
        totalCorrecoes: totalCorrecoesGeral,
      },
      inventarios,
    };
  }
}

// Service para gerenciar itens de inventário
class ItemInventarioService {
  static async findByNumero(nomeInventario, numero) {
    try {
      const inventario = await InventarioService.findByName(nomeInventario);

      if (!inventario) {
        return null;
      }

      return await prisma.itemInventario.findFirst({
        where: {
          inventarioId: inventario.id,
          numero: numero.toString(),
        },
        include: {
          inventariante: {
            select: { nome: true, email: true },
          },
        },
      });
    } catch (error) {
      console.error(`Erro em findByNumero:`, error);
      throw error;
    }
  }

  static async findBySerie(nomeInventario, numeroSerie) {
    try {
      const inventario = await InventarioService.findByName(nomeInventario);

      if (!inventario) {
        return null;
      }

      return await prisma.itemInventario.findFirst({
        where: {
          inventarioId: inventario.id,
          numeroSerie: numeroSerie.toString(),
        },
        include: {
          inventariante: {
            select: { nome: true, email: true },
          },
        },
      });
    } catch (error) {
      console.error(`Erro em findBySerie:`, error);
      throw error;
    }
  }

  static async findByDescricao(nomeInventario, termoBusca) {
    try {
      const inventario = await InventarioService.findByName(nomeInventario);

      if (!inventario) {
        return null;
      }

      return await prisma.itemInventario.findMany({
        where: {
          inventarioId: inventario.id,
          descricao: {
            contains: termoBusca,
            mode: "insensitive",
          },
        },
        include: {
          inventariante: {
            select: { nome: true, email: true },
          },
        },
        orderBy: { numero: "asc" },
      });
    } catch (error) {
      console.error(`Erro em findByDescricao:`, error);
      throw error;
    }
  }

  static async listBySalaPreview(nomeInventario, nomeSala) {
    try {
      const inventario = await InventarioService.findByName(nomeInventario);
      if (!inventario) {
        return null;
      }

      return await prisma.itemInventario.findMany({
        where: {
          inventarioId: inventario.id,
          OR: [
            { salaEncontrada: nomeSala },
            { AND: [{ salaEncontrada: null }, { sala: nomeSala }] },
            { AND: [{ salaEncontrada: "" }, { sala: nomeSala }] },
          ],
        },
        select: {
          numero: true,
          descricao: true,
          sala: true,
          salaEncontrada: true,
          dataInventario: true,
          status: true,
          estadoConservacao: true,
          cargaAtual: true,
          observacoesInventario: true,
        },
        orderBy: { numero: "asc" },
      });
    } catch (error) {
      console.error(`Erro em listBySalaPreview:`, error);
      throw error;
    }
  }

  static async create(nomeInventario, dados, dadosExtras = null) {
    const inventario = await InventarioService.findByName(nomeInventario);
    if (!inventario) throw new Error("Inventário não encontrado");

    // Mapear os campos do Excel para os campos do Prisma
    const itemData = {
      inventarioId: inventario.id,
      numero: dados.NUMERO?.toString() || "",
      status: dados.STATUS || "",
      ed: dados.ED || "",
      contaContabil: dados["CONTA CONTABIL"] || "",
      descricao: dados.DESCRICAO || "",
      rotulos: dados.RÓTULOS || "",
      cargaAtual: dados["CARGA ATUAL"] || "",
      setorResponsavel: dados["SETOR DO RESPONSÁVEL"] || "",
      campusCarga: dados["CAMPUS DA CARGA"] || "",
      cargaContabil: dados["CARGA CONTÁBIL"] || "",
      valorAquisicao: dados["VALOR AQUISIÇÃO"] || "",
      valorDepreciado: dados["VALOR DEPRECIADO"] || "",
      numeroNotaFiscal: dados["NUMERO NOTA FISCAL"] || "",
      numeroSerie: dados["NÚMERO DE SÉRIE"] || "",
      dataEntrada: dados["DATA DA ENTRADA"] || "",
      dataCarga: dados["DATA DA CARGA"] || "",
      fornecedor: dados.FORNECEDOR || "",
      sala: dados.SALA || "",
      estadoConservacao: dados["ESTADO DE CONSERVAÇÃO"] || "",
      dadosExtras: dadosExtras || undefined,
    };

    return await prisma.itemInventario.create({
      data: itemData,
    });
  }

  static async update(id, dados) {
    // Mapear os campos do Excel para os campos do Prisma
    const itemData = {
      numero: dados.NUMERO?.toString() || "",
      status: dados.STATUS || "",
      ed: dados.ED || "",
      contaContabil: dados["CONTA CONTABIL"] || "",
      descricao: dados.DESCRICAO || "",
      rotulos: dados.RÓTULOS || "",
      cargaAtual: dados["CARGA ATUAL"] || "",
      setorResponsavel: dados["SETOR DO RESPONSÁVEL"] || "",
      campusCarga: dados["CAMPUS DA CARGA"] || "",
      cargaContabil: dados["CARGA CONTÁBIL"] || "",
      valorAquisicao: dados["VALOR AQUISIÇÃO"] || "",
      valorDepreciado: dados["VALOR DEPRECIADO"] || "",
      numeroNotaFiscal: dados["NUMERO NOTA FISCAL"] || "",
      numeroSerie: dados["NÚMERO DE SÉRIE"] || "",
      dataEntrada: dados["DATA DA ENTRADA"] || "",
      dataCarga: dados["DATA DA CARGA"] || "",
      fornecedor: dados.FORNECEDOR || "",
      sala: dados.SALA || "",
      estadoConservacao: dados["ESTADO DE CONSERVAÇÃO"] || "",
    };

    return await prisma.itemInventario.update({
      where: { id },
      data: itemData,
    });
  }

  // Método específico para atualização de inventário por número
  static async updateInventario(
    nomeInventario,
    numero,
    updateData,
    userEmail = null,
  ) {
    const inventario = await InventarioService.findByName(nomeInventario);
    if (!inventario) throw new Error("Inventário não encontrado");

    // Buscar o item pelo número no inventário específico
    const item = await prisma.itemInventario.findFirst({
      where: {
        inventarioId: inventario.id,
        numero: numero.toString(),
      },
    });

    if (!item) {
      throw new Error(
        `Item ${numero} não encontrado no inventário ${nomeInventario}`,
      );
    }

    // Preparar dados para atualização
    const itemData = {
      ...updateData,
      updatedAt: new Date(),
    };

    // Se tem informações de inventariante, adicionar
    if (userEmail) {
      const usuario = await UsuarioService.findByEmail(userEmail);
      if (usuario) {
        itemData.inventarianteId = usuario.id;
      }
    }

    return await prisma.itemInventario.update({
      where: { id: item.id },
      data: itemData,
    });
  }

  static async salvarJustificativa(
    nomeInventario,
    numero,
    justificativaData,
    sessionUser = null,
  ) {
    const inventario = await InventarioService.findByName(nomeInventario);
    if (!inventario) throw new Error("Inventário não encontrado");

    const item = await prisma.itemInventario.findFirst({
      where: {
        inventarioId: inventario.id,
        numero: numero.toString(),
      },
    });

    if (!item) {
      throw new Error(
        `Item ${numero} não encontrado no inventário ${nomeInventario}`,
      );
    }

    const existingExtras =
      item.dadosExtras && typeof item.dadosExtras === "object"
        ? item.dadosExtras
        : {};

    const justificativaCompleta = {
      motivo: justificativaData.motivo,
      condicaoEstimada: justificativaData.condicaoEstimada,
      relevanciaAtual: justificativaData.relevanciaAtual,
      detalhes: justificativaData.detalhes || "",
      usuarioEmail: sessionUser?.email || "",
      usuarioNome: sessionUser?.name || sessionUser?.email || "",
      dataJustificativa: new Date().toISOString(),
    };

    const novosDadosExtras = {
      ...existingExtras,
      justificativa: justificativaCompleta,
    };

    const itemAtualizado = await prisma.itemInventario.update({
      where: { id: item.id },
      data: {
        dadosExtras: novosDadosExtras,
        updatedAt: new Date(),
      },
    });

    return {
      ...itemAtualizado,
      justificativa: justificativaCompleta,
    };
  }

  static async delete(id) {
    return await prisma.itemInventario.delete({
      where: { id },
    });
  }

  static async findByInventario(nomeInventario) {
    const inventario = await InventarioService.findByName(nomeInventario);
    if (!inventario) return [];

    return await prisma.itemInventario.findMany({
      where: { inventarioId: inventario.id },
      include: {
        inventariante: {
          select: { nome: true, email: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  // Alias para compatibilidade com API routes
  static async listByInventario(nomeInventario) {
    return await this.findByInventario(nomeInventario);
  }

  // Busca o próximo número sequencial para bens sem etiqueta (prefixo 99999)
  static async findProximoNumeroSemEtiqueta(nomeInventario) {
    const inventario = await InventarioService.findByName(nomeInventario);
    if (!inventario) throw new Error("Inventário não encontrado");

    const itensSemEtiqueta = await prisma.itemInventario.findMany({
      where: {
        inventarioId: inventario.id,
        numero: { startsWith: "99999" },
      },
      select: { numero: true },
    });

    if (itensSemEtiqueta.length === 0) {
      return "999991";
    }

    let maxSufixo = 0;
    for (const item of itensSemEtiqueta) {
      const sufixo = parseInt(item.numero.slice(5), 10);
      if (!isNaN(sufixo) && sufixo > maxSufixo) {
        maxSufixo = sufixo;
      }
    }

    return "99999" + (maxSufixo + 1);
  }
}

// Service para gerenciar salas
class SalaService {
  static async findByInventario(nomeInventario) {
    const inventario = await InventarioService.findByName(nomeInventario);
    if (!inventario) return [];

    const salas = await prisma.sala.findMany({
      where: { inventarioId: inventario.id },
    });

    return sortByNomePtBr(salas);
  }

  static async create(nomeInventario, dados) {
    const inventario = await InventarioService.findByName(nomeInventario);
    if (!inventario) throw new Error("Inventário não encontrado");

    return await prisma.sala.create({
      data: {
        inventarioId: inventario.id,
        ...dados,
      },
    });
  }

  static async createMany(nomeInventario, salas) {
    console.log(
      `[SalaService] Criando ${salas.length} salas para ${nomeInventario}`,
    );

    const inventario = await InventarioService.findByName(nomeInventario);
    if (!inventario) {
      console.log(
        `[SalaService] ERRO: Inventário ${nomeInventario} não encontrado`,
      );
      throw new Error("Inventário não encontrado");
    }

    // Remover duplicatas e criar dados únicos
    const salasUnicas = [
      ...new Set(salas.filter((sala) => sala && sala.trim() !== "")),
    ];

    const salasData = salasUnicas.map((nome) => ({
      inventarioId: inventario.id,
      nome: nome.trim(),
    }));

    console.log(
      `[SalaService] Dados preparados para ${salasData.length} salas únicas`,
    );

    if (salasData.length === 0) {
      console.log(`[SalaService] Nenhuma sala válida para criar`);
      return [];
    }

    return await prisma.sala.createMany({
      data: salasData,
      skipDuplicates: true, // Ignora duplicatas no banco
    });
  }

  // Alias para compatibilidade com API routes
  static async listByInventario(nomeInventario) {
    return await this.findByInventario(nomeInventario);
  }
}

// Service para gerenciar servidores
class ServidorService {
  static async findByInventario(nomeInventario) {
    const inventario = await InventarioService.findByName(nomeInventario);
    if (!inventario) return [];

    const servidores = await prisma.servidor.findMany({
      where: { inventarioId: inventario.id },
    });

    return sortByNomePtBr(servidores);
  }

  static async create(nomeInventario, dados) {
    const inventario = await InventarioService.findByName(nomeInventario);
    if (!inventario) throw new Error("Inventário não encontrado");

    return await prisma.servidor.create({
      data: {
        inventarioId: inventario.id,
        ...dados,
      },
    });
  }

  static async createMany(nomeInventario, servidores) {
    console.log(
      `[ServidorService] Criando ${servidores.length} servidores para ${nomeInventario}`,
    );

    const inventario = await InventarioService.findByName(nomeInventario);
    if (!inventario) {
      console.log(
        `[ServidorService] ERRO: Inventário ${nomeInventario} não encontrado`,
      );
      throw new Error("Inventário não encontrado");
    }

    // Remover duplicatas e criar dados únicos
    const servidoresUnicos = [
      ...new Set(
        servidores.filter((servidor) => servidor && servidor.trim() !== ""),
      ),
    ];

    const servidoresData = servidoresUnicos.map((nome) => ({
      inventarioId: inventario.id,
      nome: nome.trim(),
    }));

    console.log(
      `[ServidorService] Dados preparados para ${servidoresData.length} servidores únicos`,
    );

    if (servidoresData.length === 0) {
      console.log(`[ServidorService] Nenhum servidor válido para criar`);
      return [];
    }

    return await prisma.servidor.createMany({
      data: servidoresData,
      skipDuplicates: true, // Ignora duplicatas no banco
    });
  }

  // Alias para compatibilidade com API routes
  static async listByInventario(nomeInventario) {
    return await this.findByInventario(nomeInventario);
  }

  static async listByInventarioComEmail(nomeInventario) {
    const inventario = await InventarioService.findByName(nomeInventario);
    if (!inventario) return [];

    const servidores = await prisma.servidor.findMany({
      where: { inventarioId: inventario.id },
      select: { nome: true, email: true },
    });

    return sortByNomePtBr(servidores);
  }

  static async updateEmail(nomeInventario, servidorNome, email) {
    const inventario = await InventarioService.findByName(nomeInventario);
    if (!inventario) throw new Error("Inventário não encontrado");

    return await prisma.servidor.update({
      where: {
        inventarioId_nome: {
          inventarioId: inventario.id,
          nome: servidorNome,
        },
      },
      data: { email: email || null },
    });
  }

  static async updateEmailsBatch(nomeInventario, emailsMap) {
    const inventario = await InventarioService.findByName(nomeInventario);
    if (!inventario) throw new Error("Inventário não encontrado");

    const operations = Object.entries(emailsMap).map(([nome, email]) =>
      prisma.servidor.update({
        where: {
          inventarioId_nome: {
            inventarioId: inventario.id,
            nome,
          },
        },
        data: { email: email || null },
      }),
    );

    return await prisma.$transaction(operations);
  }
}

// Service para gerenciar cabeçalhos
class CabecalhoService {
  static async findByInventario(nomeInventario) {
    const inventario = await InventarioService.findByName(nomeInventario);
    if (!inventario) return [];

    return await prisma.cabecalhoInventario.findMany({
      where: { inventarioId: inventario.id },
      orderBy: { ordem: "asc" },
    });
  }

  static async create(nomeInventario, dados) {
    const inventario = await InventarioService.findByName(nomeInventario);
    if (!inventario) throw new Error("Inventário não encontrado");

    return await prisma.cabecalhoInventario.create({
      data: {
        inventarioId: inventario.id,
        ...dados,
      },
    });
  }

  static async createMany(nomeInventario, headers) {
    console.log(
      `[CabecalhoService] Criando ${headers.length} cabeçalhos para ${nomeInventario}`,
    );

    const inventario = await InventarioService.findByName(nomeInventario);
    if (!inventario) {
      console.log(
        `[CabecalhoService] ERRO: Inventário ${nomeInventario} não encontrado`,
      );
      throw new Error("Inventário não encontrado");
    }

    const cabecalhosData = headers.map((header, index) => ({
      inventarioId: inventario.id,
      campo: header,
      ordem: index + 1,
    }));

    console.log(`[CabecalhoService] Dados preparados:`, cabecalhosData);

    return await prisma.cabecalhoInventario.createMany({
      data: cabecalhosData,
    });
  }

  // Alias para compatibilidade com API routes
  static async listByInventario(nomeInventario) {
    return await this.findByInventario(nomeInventario);
  }
}

// Service para gerenciar permissões
class PermissaoService {
  static async listByInventario(nomeInventario) {
    const inventario = await InventarioService.findByName(nomeInventario);
    if (!inventario) return [];

    const permissoes = await prisma.permissao.findMany({
      where: { inventarioId: inventario.id },
      include: {
        usuario: {
          select: { nome: true, email: true },
        },
      },
    });

    return permissoes.sort((a, b) => {
      const nomeA = a.usuario?.nome || a.usuario?.email || "";
      const nomeB = b.usuario?.nome || b.usuario?.email || "";
      return nomeA.localeCompare(nomeB, "pt-BR", { sensitivity: "base" });
    });
  }

  static async canAccessInventario(userEmail, nomeInventario) {
    const inventario = await InventarioService.findByName(nomeInventario);
    if (!inventario) return false;

    const usuario = await UsuarioService.findByEmail(userEmail);
    if (!usuario) return false;

    // Verifica se é o proprietário
    if (inventario.proprietarioId === usuario.id) {
      return true;
    }

    // Verifica se tem permissão específica
    const permissao = await prisma.permissao.findUnique({
      where: {
        inventarioId_usuarioId: {
          inventarioId: inventario.id,
          usuarioId: usuario.id,
        },
      },
    });

    return permissao?.ativa === true;
  }

  static async findByUserAndInventario(usuarioId, inventarioId) {
    return await prisma.permissao.findUnique({
      where: {
        inventarioId_usuarioId: {
          inventarioId,
          usuarioId,
        },
      },
    });
  }

  static async create(data) {
    return await prisma.permissao.create({
      data: {
        inventarioId: data.inventarioId,
        usuarioId: data.usuarioId,
        ativa: true,
        cargo: data.cargo || "Servidor(a)",
      },
    });
  }

  static async updateCargo(permissaoId, cargo) {
    return await prisma.permissao.update({
      where: { id: permissaoId },
      data: { cargo },
    });
  }

  static async delete(permissaoId) {
    return await prisma.permissao.delete({
      where: { id: permissaoId },
    });
  }
}

// Service para gerenciar auditoria
class AuditoriaService {
  static async log(acao, sessionUser, detalhes = {}, inventario = null) {
    try {
      const usuario = await UsuarioService.findOrCreateFromSession(sessionUser);

      // Buscar o inventário se fornecido como string
      let inventarioId = null;
      if (inventario) {
        const inventarioObj = await InventarioService.findByName(inventario);
        inventarioId = inventarioObj?.id || null;
      }

      return await prisma.auditLog.create({
        data: {
          acao,
          usuarioId: usuario.id,
          inventarioId,
          detalhes,
        },
      });
    } catch (error) {
      console.error("Erro ao registrar auditoria:", error);
    }
  }

  static async getAtividadeRecente(usuarioId, limite = 10) {
    try {
      return await prisma.auditLog.findMany({
        where: { usuarioId },
        orderBy: { timestamp: "desc" },
        take: limite,
        select: {
          acao: true,
          timestamp: true,
          detalhes: true,
        },
      });
    } catch (error) {
      console.error("[AUDITORIA] Erro ao buscar atividade recente:", error);
      throw error;
    }
  }

  static async getAtividadeRecenteInventario(inventarioId, limite = 15) {
    try {
      return await prisma.auditLog.findMany({
        where: { inventarioId },
        include: {
          usuario: {
            select: { nome: true, email: true },
          },
        },
        orderBy: { timestamp: "desc" },
        take: limite,
      });
    } catch (error) {
      console.error(
        "[AUDITORIA] Erro ao buscar atividade recente do inventário:",
        error,
      );
      throw error;
    }
  }
}

// Service para gerenciar correções de itens
class CorrecaoService {
  /**
   * Lista todas as correções de um inventário
   */
  static async listByInventario(nomeInventario) {
    const inventario = await InventarioService.findByName(nomeInventario);
    if (!inventario) return [];

    return await prisma.correcaoItem.findMany({
      where: {
        inventarioId: inventario.id,
      },
      include: {
        inventariante: {
          select: { nome: true, email: true },
        },
      },
      orderBy: {
        dataCorrecao: "desc",
      },
    });
  }

  /**
   * Busca correções de um item específico
   */
  static async findByNumeroOriginal(nomeInventario, numeroOriginal) {
    const inventario = await InventarioService.findByName(nomeInventario);
    if (!inventario) return [];

    return await prisma.correcaoItem.findMany({
      where: {
        inventarioId: inventario.id,
        numeroItemOriginal: numeroOriginal.toString(),
      },
      include: {
        inventariante: {
          select: { nome: true, email: true },
        },
      },
      orderBy: {
        dataCorrecao: "asc",
      },
    });
  }

  /**
   * Busca uma correção específica por ID
   */
  static async findById(correcaoId) {
    return await prisma.correcaoItem.findUnique({
      where: {
        id: correcaoId,
      },
      include: {
        inventariante: {
          select: { nome: true, email: true },
        },
        inventario: {
          select: { nome: true, nomeExibicao: true },
        },
      },
    });
  }

  /**
   * Conta o número de correções por inventário
   */
  static async countByInventario(nomeInventario) {
    const inventario = await InventarioService.findByName(nomeInventario);
    if (!inventario) return 0;

    return await prisma.correcaoItem.count({
      where: {
        inventarioId: inventario.id,
      },
    });
  }

  /**
   * Verifica se um item específico tem correções
   */
  static async hasCorrections(nomeInventario, numeroItem) {
    const inventario = await InventarioService.findByName(nomeInventario);
    if (!inventario) return false;

    const count = await prisma.correcaoItem.count({
      where: {
        inventarioId: inventario.id,
        numeroItemOriginal: numeroItem.toString(),
      },
    });

    return count > 0;
  }

  /**
   * Obter estatísticas de correções para um inventário
   */
  static async getInventoryStats(nomeInventario) {
    const inventario = await InventarioService.findByName(nomeInventario);
    if (!inventario) return { totalCorrecoes: 0, itensComCorrecao: 0 };

    const totalCorrecoes = await prisma.correcaoItem.count({
      where: {
        inventarioId: inventario.id,
      },
    });

    const itensComCorrecao = await prisma.correcaoItem.groupBy({
      by: ["numeroItemOriginal"],
      where: {
        inventarioId: inventario.id,
      },
    });

    return {
      totalCorrecoes,
      itensComCorrecao: itensComCorrecao.length,
    };
  }
}

// Service para envio e registro de emails
class EmailService {
  static getTransporter() {
    return nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT || "587"),
      secure: false,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
  }

  static async sendBCC(bccList, subject, mensagemTexto) {
    const BATCH_SIZE = 50;
    const transporter = this.getTransporter();
    const resultados = [];

    // Garantir que a mensagem é tratada como texto puro
    const textoPuro = String(mensagemTexto || "");

    // Escapar caracteres especiais para montar uma visualização HTML segura equivalente
    const htmlSeguro = textoPuro
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;")
      .replace(/\r\n|\r|\n/g, "<br />");

    const htmlEnvelopado = `
      <div style="font-family: Arial, Helvetica, sans-serif; font-size: 14px; line-height: 1.6; color: #222; white-space: pre-wrap;">${htmlSeguro}</div>
    `.trim();

    for (let i = 0; i < bccList.length; i += BATCH_SIZE) {
      const lote = bccList.slice(i, i + BATCH_SIZE);

      const mailOptions = {
        from: `"Comissão de Inventário Limoeiro do Norte" <${process.env.SMTP_USER}>`,
        to: process.env.SMTP_USER,
        bcc: lote.join(", "),
        subject,
        text: textoPuro, // Texto puro nativo (respeita quebras de linha em qualquer leitor)
        html: htmlEnvelopado, // Versão HTML segura com quebras convertidas e pre-wrap
      };

      const resultado = await transporter.sendMail(mailOptions);
      resultados.push(resultado);
    }

    return resultados;
  }

  static async logEnvio(inventarioNome, remetenteEmail, dados) {
    const inventario = await InventarioService.findByName(inventarioNome);
    if (!inventario) throw new Error("Inventário não encontrado");

    const usuario = await UsuarioService.findByEmail(remetenteEmail);
    if (!usuario) throw new Error("Usuário não encontrado");

    return await prisma.emailLog.create({
      data: {
        inventarioId: inventario.id,
        remetenteId: usuario.id,
        assunto: dados.assunto,
        mensagem: dados.mensagem,
        destinatarios: dados.destinatarios,
        filtroMin: dados.filtroMin,
        filtroMax: dados.filtroMax,
        totalEnviados: dados.totalEnviados,
        status: dados.status || "enviado",
        erroDetalhes: dados.erroDetalhes || null,
      },
    });
  }

  static async listarEnvios(inventarioNome) {
    const inventario = await InventarioService.findByName(inventarioNome);
    if (!inventario) return [];

    return await prisma.emailLog.findMany({
      where: { inventarioId: inventario.id },
      include: {
        remetente: { select: { nome: true, email: true } },
      },
      orderBy: { createdAt: "desc" },
    });
  }
}

class EmailTemplateService {
  static async listarPorInventario(inventarioNome, tipo = null) {
    const inventario = await InventarioService.findByName(inventarioNome);
    if (!inventario) return [];

    const where = { inventarioId: inventario.id };
    if (tipo) where.tipo = tipo;

    return await prisma.emailTemplate.findMany({
      where,
      include: {
        autor: { select: { nome: true, email: true } },
      },
      orderBy: { updatedAt: "desc" },
    });
  }

  static async criar(inventarioNome, autorEmail, dados) {
    const inventario = await InventarioService.findByName(inventarioNome);
    if (!inventario) throw new Error("Inventário não encontrado");

    const usuario = await UsuarioService.findByEmail(autorEmail);
    if (!usuario) throw new Error("Usuário não encontrado");

    return await prisma.emailTemplate.create({
      data: {
        inventarioId: inventario.id,
        autorId: usuario.id,
        titulo: dados.titulo,
        assunto: dados.assunto,
        mensagem: dados.mensagem,
        tipo: dados.tipo || "template",
      },
    });
  }

  static async atualizar(id, dados) {
    return await prisma.emailTemplate.update({
      where: { id },
      data: {
        titulo: dados.titulo,
        assunto: dados.assunto,
        mensagem: dados.mensagem,
        tipo: dados.tipo,
      },
    });
  }

  static async excluir(id) {
    return await prisma.emailTemplate.delete({ where: { id } });
  }

  static async buscarPorId(id) {
    return await prisma.emailTemplate.findUnique({
      where: { id },
      include: {
        inventario: { select: { nome: true } },
        autor: { select: { nome: true, email: true } },
      },
    });
  }
}

export {
  UsuarioService,
  InventarioService,
  ItemInventarioService,
  SalaService,
  ServidorService,
  CabecalhoService,
  PermissaoService,
  AuditoriaService,
  CorrecaoService,
  EmailService,
  EmailTemplateService,
};
