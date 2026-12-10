"use client";
import React, { useState, useEffect, useRef } from "react";
import { useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import Button from "../../components/Button";
import { useFocusTrap } from "../../lib/useFocusTrap";

export default function RelatorioPorServidorPage({ params }) {
  const unwrappedParams = React.use(params);
  const [nome, setNome] = useState(unwrappedParams?.nome || "");

  const { data: session, status } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const filtrarMeus = searchParams.get("meus") === "true";
  const [itensPorServidor, setItensPorServidor] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [hasAccess, setHasAccess] = useState(false);
  const [isOwner, setIsOwner] = useState(false);
  const [nomeExibicao, setNomeExibicao] = useState("");
  const [accessLoading, setAccessLoading] = useState(true);
  const [servidoresFiltrados, setServidoresFiltrados] = useState([]);
  const [todosServidores, setTodosServidores] = useState([]);
  const [mostrarTodosServidores, setMostrarTodosServidores] =
    useState(!filtrarMeus);
  const [meusServidoresNomes, setMeusServidoresNomes] = useState([]);
  const [avisoSemServidor, setAvisoSemServidor] = useState(false);
  const [mostrarConfetes, setMostrarConfetes] = useState(false);
  const confetesDisparadosRef = useRef(false);
  const canvasConfetesRef = useRef(null);
  const [modalAberto, setModalAberto] = useState(false);
  const { modalRef: modalInventarioRef } = useFocusTrap({
    isOpen: modalAberto,
    onClose: () => setModalAberto(false),
  });
  const [modalJustificativaAberto, setModalJustificativaAberto] =
    useState(false);
  const { modalRef: modalJustificativaRef } = useFocusTrap({
    isOpen: modalJustificativaAberto,
    onClose: () => setModalJustificativaAberto(false),
  });
  const [modalHistoricoAberto, setModalHistoricoAberto] = useState(false);
  const [itemHistoricoSelecionado, setItemHistoricoSelecionado] = useState(null);
  const { modalRef: modalHistoricoRef } = useFocusTrap({
    isOpen: modalHistoricoAberto,
    onClose: () => setModalHistoricoAberto(false),
  });
  const [salvandoJustificativa, setSalvandoJustificativa] = useState(false);
  const [justificativaForm, setJustificativaForm] = useState({
    motivo: "",
    condicaoEstimada: "",
    relevanciaAtual: "",
    detalhes: "",
  });
  const [itemSelecionado, setItemSelecionado] = useState(null);
  const [salas, setSalas] = useState([]);
  const [filtroInventario, setFiltroInventario] = useState("todos");
  const [buscaTexto, setBuscaTexto] = useState("");
  const [filtroSala, setFiltroSala] = useState("");
  const [ordenacaoItens, setOrdenacaoItens] = useState(
    filtrarMeus ? "pendentes-primeiro" : "padrao"
  );
  const [ordenacao, setOrdenacao] = useState("alfabetica");
  const [ordenacaoDropdown, setOrdenacaoDropdown] = useState("alfabetica");
  const [formData, setFormData] = useState({
    dataInventario: new Date().toISOString().split("T")[0],
    inventariante: "",
    salaEncontrada: "",
    statusInventario: "",
    cargaAtual: "",
    estadoConservacao: "",
    observacoes: "",
  });

  // Lista fixa de status
  const STATUS_OPTIONS = [
    "Em Uso",
    "Ativo",
    "Baixado",
    "Ocioso",
    "Em Manutenção",
    "Recuperável",
    "Em Desfazimento",
    "Extraviado/Desaparecido",
    "Pendente",
  ];

  // Lista fixa de estados de conservação
  const ESTADOS_CONSERVACAO = [
    "Bom",
    "Regular",
    "Ocioso",
    "Recuperável",
    "Antieconômico",
  ];

  // Opções para Justificativa de Bem Não Encontrado
  const MOTIVOS_NAO_LOCALIZACAO = [
    "Não reconheço este bem / Nunca esteve sob minha guarda",
    "Bem sofreu desgaste natural, deterioração ou descarte pelo tempo de uso",
    "Bem enviado para manutenção externa fora do campus",
    "Bem extraviado / desaparecido",
    "Outro motivo",
  ];

  const CONDICOES_ESTIMADAS = [
    "Tecnologicamente defasado / Obsoleto",
    "Provavelmente inservível / Irrecuperável pelo tempo de uso",
    "Antieconômico",
    "Tecnologicamente atualizado / Em condições de uso normal",
    "Não sei avaliar",
  ];

  const RELEVANCIAS_ATUAIS = [
    "Inútil / Sem utilidade atual para o setor",
    "Baixa relevância / Função já suprida por equipamentos mais modernos",
    "Útil, porém não essencial",
    "Relevante / Necessário para as atividades atuais",
  ];

  // Verificar permissões de acesso
  useEffect(() => {
    async function verificarPermissoes() {
      if (status === "loading") return;

      if (status === "unauthenticated") {
        router.push("/");
        return;
      }

      try {
        const response = await fetch(
          `/api/verificar-acesso?inventario=${nome}`
        );
        const data = await response.json();

        if (response.ok) {
          setHasAccess(data.hasAccess);
          setIsOwner(data.isOwner || false);
          if (data.nomeExibicao) setNomeExibicao(data.nomeExibicao);
        } else {
          setHasAccess(false);
          setIsOwner(false);
        }
      } catch (error) {
        console.error("Erro ao verificar permissões:", error);
        setHasAccess(false);
      }

      setAccessLoading(false);
    }

    verificarPermissoes();
  }, [nome, status, router]);

  useEffect(() => {
    if (!hasAccess || accessLoading) return;

    async function fetchRelatorio() {
      try {
        // Buscar todos os servidores, itens, correções e salas em paralelo
        const [servidoresRes, itensRes, correcoesRes, salasRes] =
          await Promise.all([
            fetch(`/api/servidores?inventario=${encodeURIComponent(nome)}`),
            fetch(`/api/inventario?inventario=${encodeURIComponent(nome)}`),
            fetch(`/api/correcoes-todas/${encodeURIComponent(nome)}`),
            fetch(`/api/salas?inventario=${encodeURIComponent(nome)}`),
          ]);

        if (!servidoresRes.ok) {
          const errorData = await servidoresRes.json();
          throw new Error(errorData.error || "Erro ao carregar servidores.");
        }
        if (!itensRes.ok) {
          const errorData = await itensRes.json();
          throw new Error(errorData.error || "Erro ao carregar inventário.");
        }
        if (!correcoesRes.ok) {
          console.warn(
            "Erro ao carregar correções, continuando sem elas:",
            await correcoesRes.text()
          );
        }
        if (!salasRes.ok) {
          console.warn(
            "Erro ao carregar salas, continuando sem elas:",
            await salasRes.text()
          );
        }

        const servidores = await servidoresRes.json();
        const itens = await itensRes.json();
        const correcoesData = correcoesRes.ok
          ? await correcoesRes.json()
          : { correcoesPorItem: {} };
        const correcoesPorItem = correcoesData.correcoesPorItem || {};
        const salasData = salasRes.ok ? await salasRes.json() : [];

        // Coletar salas únicas dos itens
        const salasSet = new Set();
        itens.forEach((item) => {
          if (item.sala) salasSet.add(item.sala);
          if (item.salaEncontrada) salasSet.add(item.salaEncontrada);
        });
        // Adicionar salas da API também
        salasData.forEach((sala) => {
          if (sala.nome) salasSet.add(sala.nome);
        });
        const salasFromItems = Array.from(salasSet)
          .filter((s) => s)
          .sort();

        // Guardar todos os servidores para o filtro
        setTodosServidores(servidores.sort());
        setSalas(salasFromItems);

        // Se ?meus=true, buscar servidores do usuário logado e pré-filtrar
        if (filtrarMeus) {
          try {
            const meusRes = await fetch(
              `/api/servidores/meu?inventario=${encodeURIComponent(nome)}`
            );
            if (meusRes.ok) {
              const meusNomes = await meusRes.json();
              setMeusServidoresNomes(meusNomes);
              if (meusNomes.length > 0) {
                setServidoresFiltrados(meusNomes);
                setMostrarTodosServidores(false);
              } else {
                setServidoresFiltrados(servidores.sort());
                setMostrarTodosServidores(true);
                setAvisoSemServidor(true);
              }
            } else {
              setServidoresFiltrados(servidores.sort());
              setMostrarTodosServidores(true);
            }
          } catch {
            setServidoresFiltrados(servidores.sort());
            setMostrarTodosServidores(true);
          }
        } else {
          setServidoresFiltrados(servidores.sort());
        }

        // Agrupar itens por servidor (cargaAtual)
        const agrupado = {};
        servidores.forEach((servidor) => {
          agrupado[servidor] = [];
        });

        // Agrupar itens por servidor e incluir correções (já carregadas)
        for (const item of itens) {
          const servidor = item.cargaAtual || "Servidor não definido";

          if (!agrupado[servidor]) {
            agrupado[servidor] = [];
          }

          // Adicionar item com suas correções (já carregadas da API)
          agrupado[servidor].push({
            ...item,
            historicoCorrecoes: correcoesPorItem[item.numero] || [],
          });
        }

        setItensPorServidor(agrupado);
      } catch (e) {
        setError(e.message);
      } finally {
        setLoading(false);
      }
    }
    fetchRelatorio();
  }, [nome, hasAccess, accessLoading]);

  // Função auxiliar para obter a lista de conferências do item
  const obterConferenciasItem = (item) => {
    if (!item) return [];
    if (
      Array.isArray(item.historicoConferencias) &&
      item.historicoConferencias.length > 0
    ) {
      return item.historicoConferencias;
    }
    if (item.dataInventario) {
      return [
        {
          ordem: 1,
          data: item.dataInventario,
          inventarianteNome:
            item.inventariante?.nome ||
            item.inventariante?.email ||
            item.inventariante ||
            "Servidor",
          inventarianteEmail: item.inventariante?.email || "",
          salaEncontrada: item.salaEncontrada || item.sala || "N/A",
          status: item.statusInventario || item.status || "N/A",
          estadoConservacao: item.estadoConservacao || "N/A",
          observacoes: item.observacoesInventario || "",
        },
      ];
    }
    return [];
  };

  // Função para abrir modal com linha do tempo de conferências
  const abrirModalHistorico = (item) => {
    setItemHistoricoSelecionado(item);
    setModalHistoricoAberto(true);
  };

  // Função para abrir modal de inventário
  const abrirModalInventario = (item) => {
    setItemSelecionado(item);
    setFormData({
      dataInventario: new Date().toISOString().split("T")[0],
      inventariante: session?.user?.email || "",
      salaEncontrada: item.salaEncontrada || item.sala || "",
      statusInventario: item.statusInventario || item.status || "Em Uso",
      cargaAtual: item.cargaAtual || "",
      estadoConservacao: item.estadoConservacao || "Bom",
      observacoes: item.observacoesInventario || item.observacoes || "",
    });
    setModalAberto(true);
  };

  // Função para enviar dados do inventário
  const enviarInventario = async () => {
    if (!itemSelecionado) return;

    // Validação dos campos obrigatórios
    if (!formData.cargaAtual.trim()) {
      alert('Campo "Carga Atual" é obrigatório.');
      return;
    }
    if (!formData.estadoConservacao) {
      alert('Campo "Estado de Conservação" é obrigatório.');
      return;
    }

    const dataIsoAtual = new Date().toISOString();

    try {
      const response = await fetch("/api/update-inventario", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          nome: nome,
          numero: itemSelecionado.numero,
          salaEncontrada: formData.salaEncontrada,
          sala: itemSelecionado.salaEncontrada || itemSelecionado.sala,
          dataInventario: dataIsoAtual,
          status: formData.statusInventario,
          estadoConservacao: formData.estadoConservacao,
          cargaAtual: formData.cargaAtual,
          inventariante: formData.inventariante,
          observacoes: formData.observacoes,
        }),
      });

      if (response.ok) {
        const resultData = await response.json();
        // Atualizar o estado local
        const novosItensPorServidor = { ...itensPorServidor };
        const servidor = formData.cargaAtual;
        const inventarianteObj = {
          nome: session?.user?.name || "",
          email: session?.user?.email || formData.inventariante,
        };

        const conferenciasPrevias = obterConferenciasItem(itemSelecionado);
        const historicoAtualizado =
          resultData.historicoConferencias || [
            ...conferenciasPrevias,
            {
              ordem: conferenciasPrevias.length + 1,
              data: dataIsoAtual,
              inventarianteNome:
                inventarianteObj.nome || inventarianteObj.email || "Servidor",
              inventarianteEmail: inventarianteObj.email,
              salaEncontrada:
                formData.salaEncontrada || itemSelecionado.sala || "",
              status: formData.statusInventario,
              estadoConservacao: formData.estadoConservacao,
              observacoes: formData.observacoes,
            },
          ];

        // Remover item do servidor antigo se mudou
        if (
          itemSelecionado.cargaAtual &&
          itemSelecionado.cargaAtual !== servidor
        ) {
          const servidorAntigo = itemSelecionado.cargaAtual;
          if (novosItensPorServidor[servidorAntigo]) {
            novosItensPorServidor[servidorAntigo] = novosItensPorServidor[
              servidorAntigo
            ].filter((item) => item.numero !== itemSelecionado.numero);
          }
        }

        // Adicionar ou atualizar no novo servidor
        if (!novosItensPorServidor[servidor]) {
          novosItensPorServidor[servidor] = [];
        }
        const itemIndex = novosItensPorServidor[servidor].findIndex(
          (item) => item.numero === itemSelecionado.numero
        );
        if (itemIndex >= 0) {
          novosItensPorServidor[servidor][itemIndex] = {
            ...novosItensPorServidor[servidor][itemIndex],
            ...formData,
            dataInventario: dataIsoAtual,
            observacoesInventario: formData.observacoes,
            inventariante: inventarianteObj,
            historicoConferencias: historicoAtualizado,
          };
        } else {
          novosItensPorServidor[servidor].push({
            ...itemSelecionado,
            ...formData,
            dataInventario: dataIsoAtual,
            observacoesInventario: formData.observacoes,
            inventariante: inventarianteObj,
            historicoConferencias: historicoAtualizado,
          });
        }

        const eraJaInventariado = !!itemSelecionado.dataInventario;
        setItensPorServidor(novosItensPorServidor);
        setModalAberto(false);
        setItemSelecionado(null);
        alert(
          eraJaInventariado
            ? "Inventário do item atualizado com sucesso!"
            : "Item inventariado com sucesso!"
        );
      } else {
        throw new Error("Erro ao inventariar item");
      }
    } catch (error) {
      console.error("Erro:", error);
      alert("Erro ao inventariar item. Tente novamente.");
    }
  };

  // Função para abrir modal de justificativa de bem não encontrado
  const abrirModalJustificativa = (item) => {
    setItemSelecionado(item);
    const justAtual = item.justificativa || {};
    setJustificativaForm({
      motivo: justAtual.motivo || "",
      condicaoEstimada: justAtual.condicaoEstimada || "",
      relevanciaAtual: justAtual.relevanciaAtual || "",
      detalhes: justAtual.detalhes || "",
    });
    setModalJustificativaAberto(true);
  };

  // Função para salvar justificativa de bem não encontrado
  const enviarJustificativa = async () => {
    if (!itemSelecionado) return;

    if (
      !justificativaForm.motivo ||
      !justificativaForm.condicaoEstimada ||
      !justificativaForm.relevanciaAtual
    ) {
      alert(
        "Por favor, selecione uma opção nos 3 blocos obrigatórios do formulário."
      );
      return;
    }

    if (
      justificativaForm.motivo === "Outro motivo" &&
      !justificativaForm.detalhes.trim()
    ) {
      alert(
        "Ao selecionar 'Outro motivo', o campo de Detalhamento / Observações passa a ser obrigatório."
      );
      return;
    }

    setSalvandoJustificativa(true);
    try {
      const response = await fetch("/api/justificar-item", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          nome: nome,
          numero: itemSelecionado.numero,
          motivo: justificativaForm.motivo,
          condicaoEstimada: justificativaForm.condicaoEstimada,
          relevanciaAtual: justificativaForm.relevanciaAtual,
          detalhes: justificativaForm.detalhes,
        }),
      });

      const data = await response.json();

      if (response.ok) {
        const novosItensPorServidor = { ...itensPorServidor };
        const servidor = itemSelecionado.cargaAtual || "Servidor não definido";

        if (novosItensPorServidor[servidor]) {
          novosItensPorServidor[servidor] = novosItensPorServidor[servidor].map(
            (item) =>
              item.numero === itemSelecionado.numero
                ? { ...item, justificativa: data.justificativa }
                : item
          );
        }

        setItensPorServidor(novosItensPorServidor);
        setModalJustificativaAberto(false);
        setItemSelecionado(null);
        alert("Justificativa registrada com sucesso!");
      } else {
        throw new Error(data.error || "Erro ao registrar justificativa");
      }
    } catch (error) {
      console.error("Erro ao registrar justificativa:", error);
      alert(error.message || "Erro ao registrar justificativa. Tente novamente.");
    } finally {
      setSalvandoJustificativa(false);
    }
  };

  // Contadores gerais (ou apenas do servidor logado quando em "Meu Inventário")
  const totalGeral = filtrarMeus
    ? meusServidoresNomes.flatMap((s) => itensPorServidor[s] || [])
    : Object.values(itensPorServidor).flat();
  const totalInventariados = totalGeral.filter((i) => i.dataInventario).length;
  const totalNaoInventariados = totalGeral.length - totalInventariados;
  const totalJustificados = totalGeral.filter(
    (i) => !i.dataInventario && i.justificativa
  ).length;
  const concluido100Porcento =
    !loading &&
    !accessLoading &&
    status === "authenticated" &&
    hasAccess &&
    filtrarMeus &&
    meusServidoresNomes.length > 0 &&
    totalGeral.length > 0 &&
    totalInventariados === totalGeral.length;

  useEffect(() => {
    if (concluido100Porcento && !confetesDisparadosRef.current) {
      confetesDisparadosRef.current = true;
      setMostrarConfetes(true);
    }
  }, [concluido100Porcento]);

  useEffect(() => {
    if (!mostrarConfetes) return;
    const canvas = canvasConfetesRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const cores = [
      "#28a745",
      "#007bff",
      "#ffc107",
      "#e83e8c",
      "#17a2b8",
      "#fd7e14",
    ];
    const particulas = Array.from({ length: 120 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * -canvas.height * 0.6,
      w: 6 + Math.random() * 6,
      h: 4 + Math.random() * 5,
      vx: (Math.random() - 0.5) * 3,
      vy: 2.5 + Math.random() * 3.5,
      rotacao: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 0.15,
      cor: cores[Math.floor(Math.random() * cores.length)],
    }));

    let animId;
    const inicio = performance.now();
    const DURACAO_MS = 3800;

    const animar = (agora) => {
      const decorrido = agora - inicio;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const alpha =
        decorrido > DURACAO_MS - 800
          ? Math.max(0, (DURACAO_MS - decorrido) / 800)
          : 1;
      ctx.globalAlpha = alpha;

      for (const p of particulas) {
        p.x += p.vx;
        p.y += p.vy;
        p.rotacao += p.vRot;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotacao);
        ctx.fillStyle = p.cor;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }

      if (decorrido < DURACAO_MS) {
        animId = requestAnimationFrame(animar);
      } else {
        setMostrarConfetes(false);
      }
    };

    animId = requestAnimationFrame(animar);
    return () => cancelAnimationFrame(animId);
  }, [mostrarConfetes]);

  // Loading de autenticação
  if (status === "loading" || accessLoading) {
    return (
      <div className="flex justify-center items-center min-h-[50vh]">
        <div className="text-lg">Verificando permissões...</div>
      </div>
    );
  }

  // Usuário não autenticado
  if (status === "unauthenticated") {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] space-y-4">
        <h1 className="text-2xl font-bold text-gray-800">Acesso Restrito</h1>
        <p className="text-gray-600 text-center">
          Você precisa estar autenticado para acessar relatórios.
        </p>
      </div>
    );
  }

  // Usuário não tem acesso ao inventário
  if (!hasAccess) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] space-y-4">
        <h1 className="text-2xl font-bold text-red-600">Acesso Negado</h1>
        <p className="text-gray-600 text-center">
          Você não tem permissão para acessar este relatório.
        </p>
        <Button
          onClick={() => router.push("/")}
          className="bg-blue-500 hover:bg-blue-600 text-white font-bold py-2 px-4 rounded transition duration-200"
        >
          Voltar ao Início
        </Button>
      </div>
    );
  }

  if (loading) return <p>Carregando relatório...</p>;
  if (error) return <p style={{ color: "red" }}>{error}</p>;

  const handleToggleServidor = (servidor) => {
    if (servidoresFiltrados.includes(servidor)) {
      setServidoresFiltrados(servidoresFiltrados.filter((s) => s !== servidor));
    } else {
      setServidoresFiltrados([...servidoresFiltrados, servidor]);
    }
    setMostrarTodosServidores(false);
  };

  const handleMostrarTodos = () => {
    setMostrarTodosServidores(true);
    setServidoresFiltrados([...todosServidores]);
  };

  const handleLimparFiltros = () => {
    setMostrarTodosServidores(false);
    setServidoresFiltrados([]);
  };

  // Salas presentes nos bens exibidos no resumo (com contagem)
  const salasDisponiveis = (() => {
    const mapa = {};
    for (const item of totalGeral) {
      const s = (item.salaEncontrada || item.sala || "Sem sala definida").trim();
      mapa[s] = (mapa[s] || 0) + 1;
    }
    return Object.entries(mapa).sort((a, b) =>
      a[0].localeCompare(b[0], "pt-BR", { numeric: true })
    );
  })();

  // Função para filtrar e ordenar itens
  const filtrarItens = (itens) => {
    let resultado = [...itens];

    if (filtroInventario === "inventariados")
      resultado = resultado.filter((i) => i.dataInventario);
    else if (filtroInventario === "naoInventariados")
      resultado = resultado.filter((i) => !i.dataInventario);
    else if (filtroInventario === "justificados")
      resultado = resultado.filter((i) => !i.dataInventario && i.justificativa);
    else if (filtroInventario === "pendentesSemJustificativa")
      resultado = resultado.filter((i) => !i.dataInventario && !i.justificativa);

    if (filtroSala) {
      resultado = resultado.filter(
        (i) =>
          (i.salaEncontrada || i.sala || "Sem sala definida").trim() ===
          filtroSala
      );
    }

    if (buscaTexto.trim()) {
      const termo = buscaTexto.trim().toLowerCase();
      resultado = resultado.filter((i) => {
        const num = (i.numero || "").toLowerCase();
        const desc = (i.descricao || "").toLowerCase();
        const salaOrig = (i.sala || "").toLowerCase();
        const salaEnc = (i.salaEncontrada || "").toLowerCase();
        const obs = (i.observacoesInventario || "").toLowerCase();
        return (
          num.includes(termo) ||
          desc.includes(termo) ||
          salaOrig.includes(termo) ||
          salaEnc.includes(termo) ||
          obs.includes(termo)
        );
      });
    }

    if (ordenacaoItens === "pendentes-primeiro") {
      resultado.sort((a, b) => {
        const pendA = !a.dataInventario ? 0 : 1;
        const pendB = !b.dataInventario ? 0 : 1;
        if (pendA !== pendB) return pendA - pendB;
        return (a.numero || "").localeCompare(b.numero || "", undefined, {
          numeric: true,
        });
      });
    } else if (ordenacaoItens === "sala-asc") {
      resultado.sort((a, b) => {
        const sA = a.salaEncontrada || a.sala || "";
        const sB = b.salaEncontrada || b.sala || "";
        return sA.localeCompare(sB, "pt-BR", { numeric: true });
      });
    } else if (ordenacaoItens === "tombo-asc") {
      resultado.sort((a, b) =>
        (a.numero || "").localeCompare(b.numero || "", undefined, {
          numeric: true,
        })
      );
    } else if (ordenacaoItens === "descricao-asc") {
      resultado.sort((a, b) =>
        (a.descricao || "").localeCompare(b.descricao || "", "pt-BR")
      );
    }

    return resultado;
  };

  const servidoresParaExibir = (() => {
    let lista = mostrarTodosServidores
      ? Object.keys(itensPorServidor)
      : Object.keys(itensPorServidor).filter((servidor) =>
          servidoresFiltrados.includes(servidor)
        );

    // Ocultar servidores sem itens após a filtragem
    if (
      filtroInventario !== "todos" ||
      filtroSala !== "" ||
      buscaTexto.trim() !== ""
    ) {
      lista = lista.filter(
        (servidor) => filtrarItens(itensPorServidor[servidor] || []).length > 0
      );
    }

    // Ordenação
    if (ordenacao === "maisNaoInventariados") {
      lista.sort((a, b) => {
        const naoInvA = (itensPorServidor[a] || []).filter(
          (i) => !i.dataInventario
        ).length;
        const naoInvB = (itensPorServidor[b] || []).filter(
          (i) => !i.dataInventario
        ).length;
        if (naoInvB !== naoInvA) return naoInvB - naoInvA;
        return a.localeCompare(b);
      });
    } else if (ordenacao === "maiorPorcentagem") {
      lista.sort((a, b) => {
        const totalA = (itensPorServidor[a] || []).length;
        const totalB = (itensPorServidor[b] || []).length;
        const pctA =
          totalA > 0
            ? (itensPorServidor[a] || []).filter((i) => !i.dataInventario)
                .length / totalA
            : 0;
        const pctB =
          totalB > 0
            ? (itensPorServidor[b] || []).filter((i) => !i.dataInventario)
                .length / totalB
            : 0;
        if (pctB !== pctA) return pctB - pctA;
        return a.localeCompare(b);
      });
    } else {
      lista.sort();
    }

    return lista;
  })();

  return (
    <div style={{ padding: "16px", maxWidth: "1200px", margin: "0 auto" }}>
      {mostrarConfetes && (
        <canvas
          ref={canvasConfetesRef}
          style={{
            position: "fixed",
            inset: 0,
            width: "100vw",
            height: "100vh",
            pointerEvents: "none",
            zIndex: 9999,
          }}
        />
      )}
      {/* Barra de navegação superior */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "16px",
          flexWrap: "wrap",
          gap: "10px",
        }}
      >
        <a
          href={`/inventario/${nome}`}
          style={{
            color: "#007bff",
            textDecoration: "none",
            fontWeight: "600",
            fontSize: "14px",
          }}
        >
          ← Voltar para o Inventário
        </a>
        <span style={{ fontSize: "13px", color: "#6c757d" }}>
          Inventário: <strong>{nomeExibicao || nome}</strong>
        </span>
      </div>

      <h1 style={{ margin: "0 0 16px 0", fontSize: "24px", color: "#1e293b" }}>
        📋 {filtrarMeus ? "Meu Inventário" : "Relatório por Carga Atual"}
      </h1>

      {avisoSemServidor && (
        <div
          style={{
            marginBottom: "20px",
            padding: "15px",
            border: "1px solid #ffc107",
            borderRadius: "8px",
            backgroundColor: "#fff3cd",
            color: "#856404",
            textAlign: "center",
          }}
        >
          <strong>⚠️ Nenhum servidor vinculado ao seu email.</strong>
          <p style={{ margin: "5px 0 0 0" }}>
            Seu email ({session?.user?.email}) não está associado a nenhuma
            carga atual neste inventário. Entre em contato com o administrador
            para vincular seu email.
          </p>
        </div>
      )}
      {filtrarMeus && meusServidoresNomes.length > 0 && (
        <div
          style={{
            marginBottom: "20px",
            padding: "15px",
            border: "1px solid #007bff",
            borderRadius: "8px",
            backgroundColor: "#cce5ff",
            color: "#004085",
            textAlign: "center",
          }}
        >
          <strong>📋 Exibindo seu inventário</strong>
          <p style={{ margin: "5px 0 0 0" }}>
            Filtrado por{" "}
            {meusServidoresNomes.length === 1
              ? "sua carga atual"
              : "suas cargas atuais"}
            : <strong>{meusServidoresNomes.join(", ")}</strong>
          </p>
        </div>
      )}
      {concluido100Porcento && (
        <div
          style={{
            marginBottom: "16px",
            padding: "14px 16px",
            border: "2px solid #28a745",
            borderRadius: "8px",
            backgroundColor: "#d4edda",
            color: "#155724",
            fontWeight: "600",
            fontSize: "15px",
            textAlign: "center",
          }}
        >
          🎉 Parabéns! Todos os bens sob sua responsabilidade estão 100%
          inventariados!
        </div>
      )}
      {/* Resumo Geral */}
      <div
        style={{
          marginBottom: "20px",
          padding: "15px",
          border: "1px solid #ddd",
          borderRadius: "8px",
          backgroundColor: "#e9ecef",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
          alignItems: "center",
          textAlign: "center",
        }}
      >
        <div style={{ fontWeight: "bold", fontSize: "16px" }}>
          {filtrarMeus ? "📊 Meu Resumo:" : "📊 Resumo Geral:"}
        </div>
        <div
          style={{
            display: "flex",
            gap: "10px",
            flexWrap: "wrap",
            justifyContent: "center",
          }}
        >
          <span
            style={{
              padding: "4px 10px",
              backgroundColor: "#6c757d",
              color: "white",
              borderRadius: "12px",
              fontSize: "14px",
            }}
          >
            📦 {totalGeral.length} bens
          </span>
          <span
            style={{
              padding: "4px 10px",
              backgroundColor: "#28a745",
              color: "white",
              borderRadius: "12px",
              fontSize: "14px",
            }}
          >
            ✅ {totalInventariados} inventariados
          </span>
          <span
            style={{
              padding: "4px 10px",
              backgroundColor: "#dc3545",
              color: "white",
              borderRadius: "12px",
              fontSize: "14px",
            }}
          >
            ⏳ {totalNaoInventariados} pendentes
          </span>
          {totalJustificados > 0 && (
            <span
              style={{
                padding: "4px 10px",
                backgroundColor: "#d97706",
                color: "white",
                borderRadius: "12px",
                fontSize: "14px",
              }}
            >
              📄 {totalJustificados}{" "}
              {totalJustificados === 1 ? "justificado" : "justificados"}
            </span>
          )}
          <span
            style={{
              padding: "4px 10px",
              backgroundColor: "#007bff",
              color: "white",
              borderRadius: "12px",
              fontSize: "14px",
            }}
          >
            {totalGeral.length > 0
              ? Math.round((totalInventariados / totalGeral.length) * 100)
              : 0}
            % concluído
          </span>
        </div>
      </div>

      {/* Filtro de Servidores (exibido apenas no relatório geral) */}
      {!filtrarMeus && (
      <div
        style={{
          marginBottom: "20px",
          padding: "15px",
          border: "1px solid #ddd",
          borderRadius: "5px",
          backgroundColor: "#f8f9fa",
        }}
      >
        <h3 style={{ margin: 0, marginBottom: "10px" }}>
          🔍 Filtrar por Carga Atual
        </h3>
        <div style={{ marginBottom: "10px" }}>
          <label
            style={{
              display: "block",
              marginBottom: "5px",
              fontWeight: "bold",
            }}
          >
            Selecione uma carga atual:
          </label>
          <select
            value={
              mostrarTodosServidores
                ? ""
                : servidoresFiltrados.length === 1
                  ? servidoresFiltrados[0]
                  : ""
            }
            onChange={(e) => {
              const selectedValue = e.target.value;
              if (selectedValue === "") {
                setServidoresFiltrados([...todosServidores]);
                setMostrarTodosServidores(true);
              } else {
                setServidoresFiltrados([selectedValue]);
                setMostrarTodosServidores(false);
              }
            }}
            style={{
              width: "100%",
              padding: "8px",
              border: "1px solid #ccc",
              borderRadius: "4px",
              fontSize: "14px",
              backgroundColor: "white",
            }}
          >
            <option value="">Mostrar todos os servidores</option>
            {[...todosServidores]
              .sort((a, b) => {
                if (ordenacaoDropdown === "maisNaoInventariados") {
                  const naoInvA = (itensPorServidor[a] || []).filter(
                    (i) => !i.dataInventario
                  ).length;
                  const naoInvB = (itensPorServidor[b] || []).filter(
                    (i) => !i.dataInventario
                  ).length;
                  if (naoInvB !== naoInvA) return naoInvB - naoInvA;
                } else if (ordenacaoDropdown === "maiorPorcentagem") {
                  const totalA = (itensPorServidor[a] || []).length;
                  const totalB = (itensPorServidor[b] || []).length;
                  const pctA =
                    totalA > 0
                      ? (itensPorServidor[a] || []).filter(
                          (i) => !i.dataInventario
                        ).length / totalA
                      : 0;
                  const pctB =
                    totalB > 0
                      ? (itensPorServidor[b] || []).filter(
                          (i) => !i.dataInventario
                        ).length / totalB
                      : 0;
                  if (pctB !== pctA) return pctB - pctA;
                }
                return a.localeCompare(b);
              })
              .map((servidor) => {
                const pendentes = (itensPorServidor[servidor] || []).filter(
                  (i) => !i.dataInventario
                ).length;
                const total = (itensPorServidor[servidor] || []).length;
                const pct =
                  total > 0 ? Math.round((pendentes / total) * 100) : 0;
                return (
                  <option key={servidor} value={servidor}>
                    {servidor} ({pendentes} pendente{pendentes !== 1 ? "s" : ""}{" "}
                    de {total} — {pct}%)
                  </option>
                );
              })}
          </select>
        </div>
        <div
          style={{
            marginTop: "10px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "8px",
          }}
        >
          <div style={{ fontSize: "14px", color: "#6c757d" }}>
            {mostrarTodosServidores
              ? `Exibindo todos os ${todosServidores.length} cargas atuais`
              : servidoresFiltrados.length === 1
                ? `Exibindo apenas: ${servidoresFiltrados[0]}`
                : `Exibindo todos os ${todosServidores.length} cargas atuais`}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <span style={{ fontSize: "13px", color: "#6c757d" }}>
              Ordenar lista:
            </span>
            <select
              value={ordenacaoDropdown}
              onChange={(e) => setOrdenacaoDropdown(e.target.value)}
              style={{
                padding: "4px 10px",
                fontSize: "13px",
                border: "1px solid #ccc",
                borderRadius: "4px",
                backgroundColor: "white",
                cursor: "pointer",
              }}
            >
              <option value="alfabetica">🔤 Alfabética</option>
              <option value="maisNaoInventariados">⏳ Mais pendentes</option>
              <option value="maiorPorcentagem">📊 Maior % pendente</option>
            </select>
          </div>
        </div>
      </div>
      )}

      {/* Filtro de Status do Inventário e Ordenação */}
      <div
        style={{
          marginBottom: "20px",
          padding: "15px",
          border: "1px solid #ddd",
          borderRadius: "5px",
          backgroundColor: "#f8f9fa",
        }}
      >
        <h3 style={{ margin: 0, marginBottom: "10px" }}>
          🎯 Filtro e Ordenação
        </h3>
        <div
          style={{
            display: "grid",
            gridTemplateColumns:
              "repeat(auto-fit, minmax(min(100%, 200px), 1fr))",
            gap: "12px",
          }}
        >
          <div>
            <label
              style={{
                display: "block",
                marginBottom: "5px",
                fontWeight: "bold",
                fontSize: "13px",
              }}
            >
              🔍 Buscar (tombo, descrição, sala):
            </label>
            <input
              type="text"
              value={buscaTexto}
              onChange={(e) => setBuscaTexto(e.target.value)}
              placeholder="Digite tombo, descrição ou sala..."
              style={{
                width: "100%",
                boxSizing: "border-box",
                padding: "8px",
                border: "1px solid #ccc",
                borderRadius: "4px",
                fontSize: "14px",
                backgroundColor: "white",
                marginBottom: 0,
              }}
            />
          </div>

          <div>
            <label
              style={{
                display: "block",
                marginBottom: "5px",
                fontWeight: "bold",
                fontSize: "13px",
              }}
            >
              🏢 Filtrar por Sala:
            </label>
            <select
              value={filtroSala}
              onChange={(e) => setFiltroSala(e.target.value)}
              style={{
                width: "100%",
                boxSizing: "border-box",
                padding: "8px",
                border: "1px solid #ccc",
                borderRadius: "4px",
                fontSize: "14px",
                backgroundColor: "white",
                marginBottom: 0,
              }}
            >
              <option value="">Todas as salas ({salasDisponiveis.length})</option>
              {salasDisponiveis.map(([nomeSala, qtd]) => (
                <option key={nomeSala} value={nomeSala}>
                  {nomeSala} ({qtd} {qtd === 1 ? "bem" : "bens"})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              style={{
                display: "block",
                marginBottom: "5px",
                fontWeight: "bold",
                fontSize: "13px",
              }}
            >
              Status do Inventário:
            </label>
            <select
              value={filtroInventario}
              onChange={(e) => setFiltroInventario(e.target.value)}
              style={{
                width: "100%",
                boxSizing: "border-box",
                padding: "8px",
                border: "1px solid #ccc",
                borderRadius: "4px",
                fontSize: "14px",
                backgroundColor: "white",
                marginBottom: 0,
              }}
            >
              <option value="todos">Mostrar todos os bens</option>
              <option value="inventariados">Apenas inventariados ✅</option>
              <option value="naoInventariados">
                Apenas não inventariados (todos) ⏳
              </option>
              <option value="pendentesSemJustificativa">
                Não inventariados (sem justificativa) ❌
              </option>
              <option value="justificados">
                Não encontrados justificados 📄
              </option>
            </select>
          </div>

          <div>
            <label
              style={{
                display: "block",
                marginBottom: "5px",
                fontWeight: "bold",
                fontSize: "13px",
              }}
            >
              Ordenar bens por:
            </label>
            <select
              value={ordenacaoItens}
              onChange={(e) => setOrdenacaoItens(e.target.value)}
              style={{
                width: "100%",
                boxSizing: "border-box",
                padding: "8px",
                border: "1px solid #ccc",
                borderRadius: "4px",
                fontSize: "14px",
                backgroundColor: "white",
                marginBottom: 0,
              }}
            >
              <option value="pendentes-primeiro">⏳ Pendentes primeiro</option>
              <option value="sala-asc">🏢 Por sala (A → Z)</option>
              <option value="tombo-asc">🔢 Tombamento (crescente)</option>
              <option value="descricao-asc">🔤 Descrição (A → Z)</option>
              <option value="padrao">Padrão da lista</option>
            </select>
          </div>

          {(!filtrarMeus || meusServidoresNomes.length > 1) && (
            <div>
              <label
                style={{
                  display: "block",
                  marginBottom: "5px",
                  fontWeight: "bold",
                  fontSize: "13px",
                }}
              >
                Ordenar servidores por:
              </label>
              <select
                value={ordenacao}
                onChange={(e) => setOrdenacao(e.target.value)}
                style={{
                  width: "100%",
                  boxSizing: "border-box",
                  padding: "8px",
                  border: "1px solid #ccc",
                  borderRadius: "4px",
                  fontSize: "14px",
                  backgroundColor: "white",
                  marginBottom: 0,
                }}
              >
                <option value="alfabetica">Ordem alfabética (A → Z)</option>
                <option value="maisNaoInventariados">
                  Mais bens não inventariados primeiro
                </option>
                <option value="maiorPorcentagem">
                  Maior % de não inventariados primeiro
                </option>
              </select>
            </div>
          )}
        </div>
      </div>

      {servidoresParaExibir.length === 0 && (
        <div
          style={{
            padding: "20px",
            border: "1px solid #ddd",
            backgroundColor: "#f8f9fa",
            color: "#6c757d",
            textAlign: "center",
            borderRadius: "5px",
            marginBottom: "20px",
          }}
        >
          📭 Nenhuma carga atual selecionada. Use o filtro acima para selecionar
          as cargas atuais que deseja visualizar.
        </div>
      )}

      {servidoresParaExibir.map((servidor) => {
        const itensDoServidor = itensPorServidor[servidor] || [];
        const itensFiltrados = filtrarItens(itensDoServidor);
        const totalServidor = itensDoServidor.length;
        const invServidor = itensDoServidor.filter(
          (i) => i.dataInventario
        ).length;
        const justServidor = itensDoServidor.filter(
          (i) => !i.dataInventario && i.justificativa
        ).length;
        const pendServidor = totalServidor - invServidor;

        return (
          <div key={servidor} style={{ marginBottom: "30px" }}>
            <h2>
              Carga Atual: {servidor}{" "}
              <span
                style={{
                  fontSize: "14px",
                  fontWeight: "normal",
                  color: "#6c757d",
                }}
              >
                ({totalServidor} {totalServidor === 1 ? "bem" : "bens"} —{" "}
                <span style={{ color: "#28a745" }}>
                  {invServidor}{" "}
                  {invServidor === 1 ? "inventariado" : "inventariados"}
                </span>
                ,{" "}
                <span style={{ color: "#dc3545" }}>
                  {pendServidor} {pendServidor === 1 ? "pendente" : "pendentes"}
                </span>
                {justServidor > 0 && (
                  <>
                    {" "}
                    (sendo{" "}
                    <span style={{ color: "#856404", fontWeight: "bold" }}>
                      {justServidor}{" "}
                      {justServidor === 1 ? "justificado" : "justificados"}
                    </span>
                    )
                  </>
                )}
                )
              </span>
            </h2>
            {itensFiltrados.length === 0 ? (
              <div
                style={{
                  padding: "20px",
                  border: "1px solid #ddd",
                  backgroundColor: "#f8f9fa",
                  color: "#6c757d",
                  textAlign: "center",
                  fontStyle: "italic",
                  borderRadius: "5px",
                }}
              >
                📦 Nenhum item encontrado para esta carga atual
                {filtroInventario !== "todos"
                  ? " com o filtro selecionado"
                  : ""}
              </div>
            ) : (
              <ul>
                {itensFiltrados.map((item, index) => (
                  <li
                    key={index}
                    style={{
                      marginBottom: "10px",
                      padding: "10px",
                      border: item.cadastradoDuranteInventario
                        ? "2px solid #007bff"
                        : item.dataInventario
                          ? "2px solid #28a745"
                          : item.justificativa
                            ? "2px solid #e0a800"
                            : item.temCorrecoes
                              ? "2px solid #ff9800"
                              : "1px solid #ccc",
                      backgroundColor: item.dataInventario
                        ? "#d4edda"
                        : item.justificativa
                          ? "#fff3cd"
                          : "#f8d7da", // Verde para inventariado, âmbar para justificado, vermelho para pendente
                      color: item.dataInventario
                        ? "#155724"
                        : item.justificativa
                          ? "#664d03"
                          : "#721c24",
                      borderRadius: "5px",
                      position: "relative",
                    }}
                  >
                    {/* Badge INVENTARIADO - sempre à direita quando presente */}
                    {item.dataInventario && (
                      <div
                        style={{
                          position: "absolute",
                          top: "-8px",
                          right: "10px",
                          backgroundColor: "#28a745",
                          color: "white",
                          padding: "2px 8px",
                          fontSize: "12px",
                          borderRadius: "10px",
                          fontWeight: "bold",
                        }}
                      >
                        ✅ INVENTARIADO
                      </div>
                    )}
                    {/* Badge JUSTIFICADO - para itens não encontrados que já possuem justificativa */}
                    {!item.dataInventario && item.justificativa && (
                      <div
                        style={{
                          position: "absolute",
                          top: "-8px",
                          right: item.temCorrecoes ? "125px" : "10px",
                          backgroundColor: "#d39e00",
                          color: "white",
                          padding: "2px 8px",
                          fontSize: "12px",
                          borderRadius: "10px",
                          fontWeight: "bold",
                        }}
                      >
                        📄 JUSTIFICADO
                      </div>
                    )}
                    {/* Badge CORRIGIDO - posição depende se tem INVENTARIADO */}
                    {item.temCorrecoes && (
                      <div
                        style={{
                          position: "absolute",
                          top: "-8px",
                          right: item.dataInventario ? "130px" : "10px",
                          backgroundColor: "#ff9800",
                          color: "white",
                          padding: "2px 8px",
                          fontSize: "12px",
                          borderRadius: "10px",
                          fontWeight: "bold",
                        }}
                      >
                        📋 CORRIGIDO
                      </div>
                    )}
                    {/* Badge CADASTRADO - sempre à esquerda quando presente */}
                    {item.cadastradoDuranteInventario && (
                      <div
                        style={{
                          position: "absolute",
                          top: "-8px",
                          right:
                            item.dataInventario && item.temCorrecoes
                              ? "250px"
                              : item.dataInventario || item.temCorrecoes
                                ? "130px"
                                : "10px",
                          backgroundColor: "#007bff",
                          color: "white",
                          padding: "2px 8px",
                          fontSize: "12px",
                          borderRadius: "10px",
                          fontWeight: "bold",
                        }}
                      >
                        📝 CADASTRADO
                      </div>
                    )}
                    {/* Badge SEM ETIQUETA - quando número começa com 99999 */}
                    {item.numero?.startsWith("99999") && (
                      <div
                        style={{
                          position: "absolute",
                          top: "-8px",
                          left: "10px",
                          backgroundColor: "#e67e22",
                          color: "white",
                          padding: "2px 8px",
                          fontSize: "12px",
                          borderRadius: "10px",
                          fontWeight: "bold",
                        }}
                      >
                        🏷️ SEM ETIQUETA
                      </div>
                    )}
                    {/* Badge MOVIDO - quando item foi encontrado em sala diferente */}
                    {item.salaEncontrada &&
                      item.sala &&
                      item.salaEncontrada !== item.sala && (
                        <div
                          style={{
                            position: "absolute",
                            top: "-8px",
                            right: (() => {
                              let position = 10;
                              if (item.dataInventario) position += 120;
                              if (item.temCorrecoes) position += 120;
                              if (item.cadastradoDuranteInventario)
                                position += 120;
                              return position + "px";
                            })(),
                            backgroundColor: "#9c27b0",
                            color: "white",
                            padding: "2px 8px",
                            fontSize: "12px",
                            borderRadius: "10px",
                            fontWeight: "bold",
                          }}
                        >
                          🚚 MOVIDO
                        </div>
                      )}
                    <strong>Número:</strong> {item.numero} <br />
                    <strong>Descrição:</strong> {item.descricao || "N/A"} <br />
                    <strong>Sala:</strong> {item.sala || "N/A"} <br />
                    <strong>Status:</strong>{" "}
                    {item.statusInventario || item.status || "N/A"} <br />
                    <strong>Inventariante:</strong>{" "}
                    {item.inventariante?.nome || item.inventariante || "N/A"}{" "}
                    <br />
                    <strong>Data do Inventário:</strong>{" "}
                    {item.dataInventario ? (
                      <>
                        <span>{new Date(item.dataInventario).toLocaleDateString()}</span>
                        {(() => {
                          const totalConf = obterConferenciasItem(item).length;
                          return (
                            <span
                              role="button"
                              tabIndex={0}
                              onClick={() => abrirModalHistorico(item)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  abrirModalHistorico(item);
                                }
                              }}
                              title={`Clique para ver o histórico de inventários deste bem (${totalConf} conferência${totalConf === 1 ? "" : "s"})`}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                                marginLeft: "8px",
                                padding: "2px 8px",
                                backgroundColor: "#e9ecef",
                                color: "#495057",
                                border: "1px solid #ced4da",
                                borderRadius: "12px",
                                fontSize: "12px",
                                fontWeight: "500",
                                cursor: "pointer",
                                verticalAlign: "middle",
                                lineHeight: "1.2",
                                width: "fit-content",
                                transition: "all 0.15s ease",
                              }}
                              onMouseEnter={(e) => {
                                e.currentTarget.style.backgroundColor = "#dee2e6";
                                e.currentTarget.style.borderColor = "#adb5bd";
                                e.currentTarget.style.color = "#212529";
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.backgroundColor = "#e9ecef";
                                e.currentTarget.style.borderColor = "#ced4da";
                                e.currentTarget.style.color = "#495057";
                              }}
                            >
                              🕒 Histórico de inventários ({totalConf})
                            </span>
                          );
                        })()}
                      </>
                    ) : (
                      "Não inventariado"
                    )}
                    {item.observacoesInventario && (
                      <>
                        <br />
                        <strong>📝 Observações:</strong>{" "}
                        {item.observacoesInventario}
                      </>
                    )}
                    {item.salaEncontrada &&
                      item.sala &&
                      item.salaEncontrada !== item.sala && (
                        <>
                          <br />
                          <strong style={{ color: "#9c27b0" }}>
                            🚚 Item movido - Sala original: {item.sala}
                          </strong>
                        </>
                      )}
                    {item.cadastradoDuranteInventario && (
                      <>
                        <br />
                        <strong style={{ color: "#007bff" }}>
                          🔖 Item cadastrado durante o inventário
                        </strong>
                      </>
                    )}
                    {item.numero?.startsWith("99999") && (
                      <>
                        <br />
                        <strong style={{ color: "#e67e22" }}>
                          🏷️ Sobra de inventário — Bem sem etiqueta
                        </strong>
                      </>
                    )}
                    {item.temCorrecoes && (
                      <>
                        <br />
                        <strong style={{ color: "#ff9800" }}>
                          📋 Este item possui {item.totalCorrecoes}{" "}
                          correção(ões) de dados
                        </strong>
                        {item.ultimaCorrecao && (
                          <div
                            style={{
                              fontSize: "12px",
                              color: "#ff9800",
                              marginTop: "4px",
                            }}
                          >
                            Última correção:{" "}
                            {new Date(item.ultimaCorrecao).toLocaleString()}
                          </div>
                        )}

                        {/* Histórico completo de correções para impressão */}
                        {item.historicoCorrecoes &&
                          item.historicoCorrecoes.length > 0 && (
                            <div
                              style={{
                                marginTop: "15px",
                                padding: "10px",
                                backgroundColor: "#fff3cd",
                                border: "1px solid #ffeaa7",
                                borderRadius: "5px",
                                fontSize: "13px",
                              }}
                            >
                              <strong style={{ color: "#856404" }}>
                                HISTÓRICO DE CORREÇÕES:
                              </strong>
                              {item.historicoCorrecoes.map((correcao, idx) => {
                                const dataCorrecao = new Date(
                                  correcao.createdAt
                                ).toLocaleString("pt-BR");

                                // Extrair diferenças das observações
                                let dadosCorrigidos = {};
                                let observacoesLimpas =
                                  correcao.observacoes || "";

                                const regexCampos = /Campos alterados: (.+)/;
                                const match =
                                  observacoesLimpas.match(regexCampos);

                                if (match) {
                                  observacoesLimpas = observacoesLimpas
                                    .replace(/\n\nCampos alterados:.+/, "")
                                    .trim();
                                  const camposTexto = match[1];
                                  const campos = camposTexto.split(" | ");

                                  campos.forEach((campo) => {
                                    const [nome, valores] = campo.split(": ");
                                    if (valores) {
                                      const [original, novo] =
                                        valores.split(" → ");
                                      dadosCorrigidos[nome] = {
                                        original:
                                          original?.replace(/&quot;/g, "") ||
                                          "",
                                        novo:
                                          novo?.replace(/&quot;/g, "") || "",
                                      };
                                    }
                                  });
                                }

                                return (
                                  <div
                                    key={idx}
                                    style={{
                                      marginTop: "10px",
                                      paddingTop: "10px",
                                      borderTop:
                                        idx > 0 ? "1px solid #ddd" : "none",
                                    }}
                                  >
                                    <div
                                      style={{
                                        fontWeight: "bold",
                                        color: "#856404",
                                      }}
                                    >
                                      Correção #{idx + 1} • {dataCorrecao} •
                                      Por:{" "}
                                      {correcao.inventariante?.nome ||
                                        correcao.inventariante?.email ||
                                        "Usuário não identificado"}
                                    </div>

                                    {Object.keys(dadosCorrigidos).length > 0 &&
                                      Object.entries(dadosCorrigidos).map(
                                        ([campo, valor]) => (
                                          <div
                                            key={campo}
                                            style={{ marginTop: "5px" }}
                                          >
                                            <div
                                              style={{
                                                fontWeight: "bold",
                                                fontSize: "12px",
                                              }}
                                            >
                                              {campo}
                                            </div>
                                            <div style={{ fontSize: "12px" }}>
                                              Valor original: &quot;
                                              {valor?.original ||
                                                "Não informado"}
                                              &quot; → Novo valor: &quot;
                                              {valor?.novo || "Não informado"}
                                              &quot;
                                            </div>
                                          </div>
                                        )
                                      )}

                                    {observacoesLimpas && (
                                      <div style={{ marginTop: "8px" }}>
                                        <div
                                          style={{
                                            fontWeight: "bold",
                                            fontSize: "12px",
                                          }}
                                        >
                                          📝 Observações
                                        </div>
                                        <div
                                          style={{
                                            fontSize: "12px",
                                            fontStyle: "italic",
                                          }}
                                        >
                                          {observacoesLimpas}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                      </>
                    )}
                    {/* Exibição da justificativa registrada para bens não encontrados */}
                    {!item.dataInventario && item.justificativa && (
                      <div
                        style={{
                          marginTop: "10px",
                          padding: "10px 12px",
                          backgroundColor: "#fff8e1",
                          border: "1px solid #ffecb3",
                          borderRadius: "6px",
                          fontSize: "13px",
                          color: "#5c4500",
                        }}
                      >
                        <div
                          style={{
                            fontWeight: "bold",
                            marginBottom: "6px",
                            color: "#856404",
                          }}
                        >
                          📄 JUSTIFICATIVA DE NÃO LOCALIZAÇÃO REGISTRADA:
                        </div>
                        <div style={{ marginBottom: "3px" }}>
                          <strong>Motivo:</strong> {item.justificativa.motivo}
                        </div>
                        <div style={{ marginBottom: "3px" }}>
                          <strong>Condição estimada:</strong>{" "}
                          {item.justificativa.condicaoEstimada}
                        </div>
                        <div style={{ marginBottom: "3px" }}>
                          <strong>Relevância atual:</strong>{" "}
                          {item.justificativa.relevanciaAtual}
                        </div>
                        {item.justificativa.detalhes && (
                          <div style={{ marginBottom: "3px" }}>
                            <strong>Detalhamento / Observações:</strong>{" "}
                            {item.justificativa.detalhes}
                          </div>
                        )}
                        <div
                          style={{
                            marginTop: "6px",
                            fontSize: "12px",
                            color: "#6c757d",
                            fontStyle: "italic",
                          }}
                        >
                          Justificado por:{" "}
                          {item.justificativa.usuarioNome ||
                            item.justificativa.usuarioEmail ||
                            "Servidor"}{" "}
                          {item.justificativa.dataJustificativa &&
                            `em ${new Date(
                              item.justificativa.dataJustificativa
                            ).toLocaleString("pt-BR")}`}
                        </div>
                      </div>
                    )}
                    {/* Botões de inventário e justificativa para itens não inventariados */}
                    {!item.dataInventario ? (
                      <div
                        style={{
                          marginTop: "10px",
                          display: "flex",
                          flexWrap: "wrap",
                          gap: "10px",
                        }}
                      >
                        <Button
                          onClick={() => abrirModalInventario(item)}
                          style={{
                            backgroundColor: "#28a745",
                            color: "white",
                            padding: "6px 12px",
                            border: "none",
                            borderRadius: "4px",
                            cursor: "pointer",
                            fontSize: "14px",
                            fontWeight: "bold",
                          }}
                          onMouseEnter={(e) => {
                            e.target.style.backgroundColor = "#218838";
                          }}
                          onMouseLeave={(e) => {
                            e.target.style.backgroundColor = "#28a745";
                          }}
                        >
                          📝 Inventariar Item
                        </Button>
                        <Button
                          onClick={() => abrirModalJustificativa(item)}
                          style={{
                            backgroundColor: item.justificativa
                              ? "#e0a800"
                              : "#dc3545",
                            color: "white",
                            padding: "6px 12px",
                            border: "none",
                            borderRadius: "4px",
                            cursor: "pointer",
                            fontSize: "14px",
                            fontWeight: "bold",
                          }}
                          onMouseEnter={(e) => {
                            e.target.style.backgroundColor = item.justificativa
                              ? "#c69500"
                              : "#c82333";
                          }}
                          onMouseLeave={(e) => {
                            e.target.style.backgroundColor = item.justificativa
                              ? "#e0a800"
                              : "#dc3545";
                          }}
                        >
                          {item.justificativa
                            ? "✏️ Editar Justificativa"
                            : "⚠️ Justificar Bem Não Encontrado"}
                        </Button>
                      </div>
                    ) : (
                      /* Botão para itens já inventariados realizarem novo inventário / atualização */
                      <div
                        style={{
                          marginTop: "10px",
                          display: "flex",
                          flexWrap: "wrap",
                          gap: "10px",
                        }}
                      >
                        <Button
                          onClick={() => abrirModalInventario(item)}
                          style={{
                            backgroundColor: "#0d6efd",
                            color: "white",
                            padding: "6px 12px",
                            border: "none",
                            borderRadius: "4px",
                            cursor: "pointer",
                            fontSize: "14px",
                            fontWeight: "bold",
                          }}
                          onMouseEnter={(e) => {
                            e.target.style.backgroundColor = "#0b5ed7";
                          }}
                          onMouseLeave={(e) => {
                            e.target.style.backgroundColor = "#0d6efd";
                          }}
                        >
                          🔄 Fazer Novo Inventário
                        </Button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}

      {/* Modal de Inventário */}
      {modalAberto && itemSelecionado && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(0,0,0,0.5)",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            zIndex: 1000,
          }}
        >
          <div
            ref={modalInventarioRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-inventario-titulo"
            tabIndex={-1}
            style={{
              backgroundColor: "white",
              padding: "20px",
              borderRadius: "8px",
              maxWidth: "500px",
              width: "90%",
              maxHeight: "80vh",
              overflowY: "auto",
            }}
          >
            <h3 id="modal-inventario-titulo" style={{ marginTop: 0 }}>
              {itemSelecionado.dataInventario
                ? `🔄 Novo Inventário / Atualização: ${itemSelecionado.numero}`
                : `Inventariar Item: ${itemSelecionado.numero}`}
            </h3>
            <p style={{ marginBottom: "15px" }}>
              <strong>Descrição:</strong> {itemSelecionado.descricao || "N/A"}
            </p>

            <div style={{ marginBottom: "15px" }}>
              <label
                style={{
                  display: "block",
                  marginBottom: "5px",
                  fontWeight: "bold",
                }}
              >
                Data do Inventário:
                <input
                  type="date"
                  value={formData.dataInventario}
                  readOnly
                  style={{
                    width: "100%",
                    padding: "8px",
                    marginTop: "5px",
                    border: "1px solid #ccc",
                    borderRadius: "4px",
                    backgroundColor: "#f8f9fa",
                  }}
                />
              </label>

              <label
                style={{
                  display: "block",
                  marginBottom: "5px",
                  fontWeight: "bold",
                }}
              >
                Inventariante:
                <input
                  type="text"
                  value={formData.inventariante}
                  readOnly
                  style={{
                    width: "100%",
                    padding: "8px",
                    marginTop: "5px",
                    border: "1px solid #ccc",
                    borderRadius: "4px",
                    backgroundColor: "#f8f9fa",
                  }}
                />
              </label>

              <label
                style={{
                  display: "block",
                  marginBottom: "5px",
                  fontWeight: "bold",
                }}
              >
                Sala Encontrada:
                <select
                  value={formData.salaEncontrada}
                  onChange={(e) =>
                    setFormData({ ...formData, salaEncontrada: e.target.value })
                  }
                  style={{
                    width: "100%",
                    padding: "8px",
                    marginTop: "5px",
                    border: "1px solid #ccc",
                    borderRadius: "4px",
                  }}
                >
                  <option value="">Selecione uma sala</option>
                  {salas.map((sala) => (
                    <option key={sala} value={sala}>
                      {sala}
                    </option>
                  ))}
                </select>
              </label>

              <label
                style={{
                  display: "block",
                  marginBottom: "5px",
                  fontWeight: "bold",
                }}
              >
                Status do Inventário:
                <select
                  value={formData.statusInventario}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      statusInventario: e.target.value,
                    })
                  }
                  style={{
                    width: "100%",
                    padding: "8px",
                    marginTop: "5px",
                    border: "1px solid #ccc",
                    borderRadius: "4px",
                  }}
                >
                  {STATUS_OPTIONS.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
              </label>

              <label
                style={{
                  display: "block",
                  marginBottom: "5px",
                  fontWeight: "bold",
                }}
              >
                Carga Atual:
                <select
                  value={formData.cargaAtual}
                  onChange={(e) =>
                    setFormData({ ...formData, cargaAtual: e.target.value })
                  }
                  style={{
                    width: "100%",
                    padding: "8px",
                    marginTop: "5px",
                    border: "1px solid #ccc",
                    borderRadius: "4px",
                  }}
                >
                  <option value="">Selecione um servidor</option>
                  {todosServidores.map((servidor) => (
                    <option key={servidor} value={servidor}>
                      {servidor}
                    </option>
                  ))}
                </select>
              </label>

              <label
                style={{
                  display: "block",
                  marginBottom: "5px",
                  fontWeight: "bold",
                }}
              >
                Estado de Conservação:
                <select
                  value={formData.estadoConservacao}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      estadoConservacao: e.target.value,
                    })
                  }
                  style={{
                    width: "100%",
                    padding: "8px",
                    marginTop: "5px",
                    border: "1px solid #ccc",
                    borderRadius: "4px",
                  }}
                >
                  {ESTADOS_CONSERVACAO.map((estado) => (
                    <option key={estado} value={estado}>
                      {estado}
                    </option>
                  ))}
                </select>
              </label>

              <label
                style={{
                  display: "block",
                  marginBottom: "5px",
                  fontWeight: "bold",
                }}
              >
                Observações:
                <textarea
                  value={formData.observacoes}
                  onChange={(e) =>
                    setFormData({ ...formData, observacoes: e.target.value })
                  }
                  style={{
                    width: "100%",
                    padding: "8px",
                    marginTop: "5px",
                    border: "1px solid #ccc",
                    borderRadius: "4px",
                    minHeight: "60px",
                  }}
                />
              </label>
            </div>

            <div
              style={{
                display: "flex",
                gap: "10px",
                justifyContent: "flex-end",
              }}
            >
              <Button
                onClick={enviarInventario}
                style={{
                  backgroundColor: itemSelecionado.dataInventario
                    ? "#0d6efd"
                    : "#28a745",
                  color: "white",
                  padding: "8px 16px",
                  border: "none",
                  borderRadius: "4px",
                  cursor: "pointer",
                  fontWeight: "bold",
                }}
                onMouseEnter={(e) => {
                  e.target.style.backgroundColor = itemSelecionado.dataInventario
                    ? "#0b5ed7"
                    : "#218838";
                }}
                onMouseLeave={(e) => {
                  e.target.style.backgroundColor = itemSelecionado.dataInventario
                    ? "#0d6efd"
                    : "#28a745";
                }}
              >
                {itemSelecionado.dataInventario
                  ? "🔄 Salvar e Atualizar Data"
                  : "✅ Confirmar Inventário"}
              </Button>
              <Button
                onClick={() => setModalAberto(false)}
                style={{
                  backgroundColor: "#6c757d",
                  color: "white",
                  padding: "8px 16px",
                  border: "none",
                  borderRadius: "4px",
                  cursor: "pointer",
                  fontWeight: "bold",
                }}
                onMouseEnter={(e) => {
                  e.target.style.backgroundColor = "#5a6268";
                }}
                onMouseLeave={(e) => {
                  e.target.style.backgroundColor = "#6c757d";
                }}
              >
                ❌ Cancelar
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Justificativa de Bem Não Encontrado */}
      {modalJustificativaAberto && itemSelecionado && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(0,0,0,0.55)",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            zIndex: 1000,
            padding: "16px",
          }}
        >
          <div
            ref={modalJustificativaRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-justificativa-titulo"
            tabIndex={-1}
            style={{
              backgroundColor: "white",
              padding: "24px",
              borderRadius: "8px",
              maxWidth: "680px",
              width: "100%",
              maxHeight: "90vh",
              overflowY: "auto",
              boxShadow: "0 4px 20px rgba(0,0,0,0.2)",
            }}
          >
            <h3
              id="modal-justificativa-titulo"
              style={{ marginTop: 0, marginBottom: "12px", color: "#333" }}
            >
              ⚠️ Justificar Bem Não Encontrado: {itemSelecionado.numero}
            </h3>

            {/* Aviso importante no topo do modal */}
            <div
              style={{
                backgroundColor: "#e7f3fe",
                borderLeft: "4px solid #2196f3",
                padding: "10px 14px",
                borderRadius: "4px",
                marginBottom: "16px",
                fontSize: "13px",
                color: "#0c5460",
              }}
            >
              <strong>💡 Atenção:</strong> Se você sabe onde este bem está
              fisicamente no campus (mesmo em outra sala, sob responsabilidade
              de outro servidor ou sem etiqueta), não utilize esta justificativa
              — feche esta janela e utilize o botão{" "}
              <strong>&quot;📝 Inventariar Item&quot;</strong> para atualizar
              sua localização ou carga atual.
            </div>

            {/* Cabeçalho de informações do bem para auxiliar a análise */}
            <div
              style={{
                backgroundColor: "#f8f9fa",
                border: "1px solid #dee2e6",
                borderRadius: "6px",
                padding: "12px",
                marginBottom: "18px",
                fontSize: "13px",
                color: "#495057",
              }}
            >
              <div style={{ marginBottom: "4px" }}>
                <strong>Tombo:</strong> {itemSelecionado.numero} |{" "}
                <strong>Sala de origem:</strong>{" "}
                {itemSelecionado.sala || "N/A"}
              </div>
              <div style={{ marginBottom: "4px" }}>
                <strong>Descrição:</strong>{" "}
                {itemSelecionado.descricao || "N/A"}
              </div>
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "12px",
                  marginTop: "6px",
                  fontSize: "12px",
                  color: "#6c757d",
                }}
              >
                {itemSelecionado.dataEntrada && (
                  <span>
                    <strong>Entrada no patrimônio:</strong>{" "}
                    {itemSelecionado.dataEntrada}
                  </span>
                )}
                {itemSelecionado.dataCarga && (
                  <span>
                    <strong>Data da carga:</strong>{" "}
                    {itemSelecionado.dataCarga}
                  </span>
                )}
                {itemSelecionado.valorAquisicao && (
                  <span>
                    <strong>Valor de aquisição:</strong> R${" "}
                    {itemSelecionado.valorAquisicao}
                  </span>
                )}
                {itemSelecionado.valorDepreciado && (
                  <span>
                    <strong>Valor depreciado:</strong> R${" "}
                    {itemSelecionado.valorDepreciado}
                  </span>
                )}
              </div>
            </div>

            {/* BLOCO 1: Motivo da Não Localização */}
            <div style={{ marginBottom: "18px" }}>
              <div
                style={{
                  fontWeight: "bold",
                  marginBottom: "8px",
                  color: "#212529",
                  fontSize: "14px",
                }}
              >
                1. Motivo da Não Localização{" "}
                <span style={{ color: "#dc3545" }}>*</span>
              </div>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "8px",
                }}
              >
                {MOTIVOS_NAO_LOCALIZACAO.map((opcao) => (
                  <label
                    key={opcao}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      padding: "8px 10px",
                      border:
                        justificativaForm.motivo === opcao
                          ? "2px solid #007bff"
                          : "1px solid #ced4da",
                      backgroundColor:
                        justificativaForm.motivo === opcao
                          ? "#f0f7ff"
                          : "#fff",
                      borderRadius: "6px",
                      cursor: "pointer",
                      fontSize: "13px",
                    }}
                  >
                    <input
                      type="radio"
                      name="motivoNaoLocalizacao"
                      value={opcao}
                      checked={justificativaForm.motivo === opcao}
                      onChange={(e) =>
                        setJustificativaForm({
                          ...justificativaForm,
                          motivo: e.target.value,
                        })
                      }
                      style={{
                        width: "auto",
                        display: "inline-block",
                        margin: 0,
                        cursor: "pointer",
                      }}
                    />
                    <span>{opcao}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* BLOCO 2: Condição Tecnológica e Física Estimada */}
            <div style={{ marginBottom: "18px" }}>
              <div
                style={{
                  fontWeight: "bold",
                  marginBottom: "4px",
                  color: "#212529",
                  fontSize: "14px",
                }}
              >
                2. Condição Tecnológica e Física Estimada{" "}
                <span style={{ color: "#dc3545" }}>*</span>
              </div>
              <div
                style={{
                  fontSize: "12px",
                  color: "#6c757d",
                  marginBottom: "8px",
                }}
              >
                Caso este bem estivesse fisicamente disponível hoje, como você
                avalia sua condição considerando a idade e o histórico dele?
              </div>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "8px",
                }}
              >
                {CONDICOES_ESTIMADAS.map((opcao) => (
                  <label
                    key={opcao}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      padding: "8px 10px",
                      border:
                        justificativaForm.condicaoEstimada === opcao
                          ? "2px solid #007bff"
                          : "1px solid #ced4da",
                      backgroundColor:
                        justificativaForm.condicaoEstimada === opcao
                          ? "#f0f7ff"
                          : "#fff",
                      borderRadius: "6px",
                      cursor: "pointer",
                      fontSize: "13px",
                    }}
                  >
                    <input
                      type="radio"
                      name="condicaoEstimada"
                      value={opcao}
                      checked={
                        justificativaForm.condicaoEstimada === opcao
                      }
                      onChange={(e) =>
                        setJustificativaForm({
                          ...justificativaForm,
                          condicaoEstimada: e.target.value,
                        })
                      }
                      style={{
                        width: "auto",
                        display: "inline-block",
                        margin: 0,
                        cursor: "pointer",
                      }}
                    />
                    <span>{opcao}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* BLOCO 3: Relevância e Utilidade Atual para o Setor */}
            <div style={{ marginBottom: "18px" }}>
              <div
                style={{
                  fontWeight: "bold",
                  marginBottom: "4px",
                  color: "#212529",
                  fontSize: "14px",
                }}
              >
                3. Relevância e Utilidade Atual para as Atividades{" "}
                <span style={{ color: "#dc3545" }}>*</span>
              </div>
              <div
                style={{
                  fontSize: "12px",
                  color: "#6c757d",
                  marginBottom: "8px",
                }}
              >
                Qual seria a utilidade prática deste item hoje para o
                desempenho das atividades do seu setor?
              </div>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "8px",
                }}
              >
                {RELEVANCIAS_ATUAIS.map((opcao) => (
                  <label
                    key={opcao}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      padding: "8px 10px",
                      border:
                        justificativaForm.relevanciaAtual === opcao
                          ? "2px solid #007bff"
                          : "1px solid #ced4da",
                      backgroundColor:
                        justificativaForm.relevanciaAtual === opcao
                          ? "#f0f7ff"
                          : "#fff",
                      borderRadius: "6px",
                      cursor: "pointer",
                      fontSize: "13px",
                    }}
                  >
                    <input
                      type="radio"
                      name="relevanciaAtual"
                      value={opcao}
                      checked={
                        justificativaForm.relevanciaAtual === opcao
                      }
                      onChange={(e) =>
                        setJustificativaForm({
                          ...justificativaForm,
                          relevanciaAtual: e.target.value,
                        })
                      }
                      style={{
                        width: "auto",
                        display: "inline-block",
                        margin: 0,
                        cursor: "pointer",
                      }}
                    />
                    <span>{opcao}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* BLOCO 4: Detalhamento / Observações Adicionais */}
            <div style={{ marginBottom: "20px" }}>
              <label
                style={{
                  display: "block",
                  fontWeight: "bold",
                  marginBottom: "6px",
                  color: "#212529",
                  fontSize: "14px",
                }}
              >
                4. Detalhamento / Observações Adicionais{" "}
                {justificativaForm.motivo === "Outro motivo" ? (
                  <span style={{ color: "#dc3545" }}>* (Obrigatório)</span>
                ) : (
                  <span
                    style={{
                      fontWeight: "normal",
                      fontSize: "12px",
                      color: "#6c757d",
                    }}
                  >
                    (Opcional)
                  </span>
                )}
                <textarea
                  value={justificativaForm.detalhes}
                  onChange={(e) =>
                    setJustificativaForm({
                      ...justificativaForm,
                      detalhes: e.target.value,
                    })
                  }
                  placeholder="Descreva informações adicionais relevantes sobre o histórico, paradeiro ou condição deste bem..."
                  style={{
                    width: "100%",
                    padding: "10px",
                    marginTop: "6px",
                    border: "1px solid #ced4da",
                    borderRadius: "6px",
                    minHeight: "80px",
                    fontSize: "13px",
                    fontFamily: "inherit",
                  }}
                />
              </label>
            </div>

            <div
              style={{
                display: "flex",
                gap: "10px",
                justifyContent: "flex-end",
              }}
            >
              <Button
                onClick={enviarJustificativa}
                disabled={salvandoJustificativa}
                style={{
                  backgroundColor: salvandoJustificativa
                    ? "#6c757d"
                    : "#28a745",
                  color: "white",
                  padding: "8px 16px",
                  border: "none",
                  borderRadius: "4px",
                  cursor: salvandoJustificativa ? "not-allowed" : "pointer",
                  fontWeight: "bold",
                }}
              >
                {salvandoJustificativa
                  ? "⏳ Salvando..."
                  : "✅ Salvar Justificativa"}
              </Button>
              <Button
                onClick={() => setModalJustificativaAberto(false)}
                disabled={salvandoJustificativa}
                style={{
                  backgroundColor: "#6c757d",
                  color: "white",
                  padding: "8px 16px",
                  border: "none",
                  borderRadius: "4px",
                  cursor: "pointer",
                  fontWeight: "bold",
                }}
              >
                ❌ Cancelar
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Linha do Tempo de Conferências */}
      {modalHistoricoAberto && itemHistoricoSelecionado && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(0,0,0,0.55)",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            zIndex: 1000,
            padding: "16px",
          }}
        >
          <div
            ref={modalHistoricoRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-historico-titulo"
            tabIndex={-1}
            style={{
              backgroundColor: "white",
              padding: "24px",
              borderRadius: "8px",
              maxWidth: "650px",
              width: "100%",
              maxHeight: "85vh",
              overflowY: "auto",
              boxShadow: "0 4px 20px rgba(0,0,0,0.2)",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                borderBottom: "1px solid #e9ecef",
                paddingBottom: "12px",
                marginBottom: "16px",
              }}
            >
              <div>
                <h3
                  id="modal-historico-titulo"
                  style={{ margin: 0, color: "#1f2937", fontSize: "18px" }}
                >
                  📜 Linha do Tempo de Conferências: {itemHistoricoSelecionado.numero}
                </h3>
                <p
                  style={{
                    margin: "4px 0 0 0",
                    fontSize: "13px",
                    color: "#6c757d",
                  }}
                >
                  {itemHistoricoSelecionado.descricao || "Sem descrição"}
                </p>
              </div>
              <Button
                onClick={() => setModalHistoricoAberto(false)}
                style={{
                  background: "none",
                  border: "none",
                  fontSize: "20px",
                  cursor: "pointer",
                  color: "#6c757d",
                  padding: "0 4px",
                }}
              >
                ✕
              </Button>
            </div>

            {/* Metadados resumidos do bem */}
            <div
              style={{
                backgroundColor: "#f8f9fa",
                border: "1px solid #e9ecef",
                borderRadius: "6px",
                padding: "10px 14px",
                marginBottom: "20px",
                fontSize: "12px",
                color: "#495057",
                display: "flex",
                flexWrap: "wrap",
                gap: "16px",
              }}
            >
              <div>
                <strong>Sala original:</strong>{" "}
                {itemHistoricoSelecionado.sala || "N/A"}
              </div>
              <div>
                <strong>Carga atual:</strong>{" "}
                {itemHistoricoSelecionado.cargaAtual || "N/A"}
              </div>
              {itemHistoricoSelecionado.dataEntrada && (
                <div>
                  <strong>Entrada:</strong>{" "}
                  {itemHistoricoSelecionado.dataEntrada}
                </div>
              )}
            </div>

            {/* Linha do tempo das conferências */}
            {(() => {
              const conferencias = obterConferenciasItem(itemHistoricoSelecionado);
              if (conferencias.length === 0) {
                return (
                  <div
                    style={{
                      textAlign: "center",
                      padding: "20px",
                      color: "#6c757d",
                      fontStyle: "italic",
                    }}
                  >
                    Nenhuma conferência registrada para este bem.
                  </div>
                );
              }

              // Inverte para exibir a mais recente primeiro
              const conferenciasOrdenadas = [...conferencias].reverse();

              return (
                <div style={{ position: "relative", paddingLeft: "24px" }}>
                  {/* Linha vertical conectora */}
                  <div
                    style={{
                      position: "absolute",
                      left: "7px",
                      top: "8px",
                      bottom: "16px",
                      width: "2px",
                      backgroundColor: "#dee2e6",
                    }}
                  />

                  {conferenciasOrdenadas.map((conf, idx) => {
                    const isMaisRecente = idx === 0;
                    const dataFormatada = conf.data
                      ? new Date(conf.data).toLocaleString("pt-BR")
                      : "Data não registrada";

                    return (
                      <div
                        key={idx}
                        style={{
                          position: "relative",
                          marginBottom: "20px",
                        }}
                      >
                        {/* Ponto / marcador na linha */}
                        <div
                          style={{
                            position: "absolute",
                            left: "-24px",
                            top: "4px",
                            width: "14px",
                            height: "14px",
                            borderRadius: "50%",
                            backgroundColor: isMaisRecente
                              ? "#28a745"
                              : "#6c757d",
                            border: "3px solid white",
                            boxShadow: "0 0 0 1px #ced4da",
                          }}
                        />

                        {/* Card da conferência */}
                        <div
                          style={{
                            backgroundColor: isMaisRecente
                              ? "#f0fff4"
                              : "#f8f9fa",
                            border: isMaisRecente
                              ? "1px solid #c6f6d5"
                              : "1px solid #e9ecef",
                            borderRadius: "6px",
                            padding: "12px 14px",
                            fontSize: "13px",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              flexWrap: "wrap",
                              gap: "8px",
                              marginBottom: "8px",
                            }}
                          >
                            <span
                              style={{
                                fontWeight: "bold",
                                color: isMaisRecente ? "#22543d" : "#212529",
                              }}
                            >
                              {conf.ordem
                                ? `${conf.ordem}ª Conferência`
                                : `Conferência #${conferencias.length - idx}`}
                              {isMaisRecente && (
                                <span
                                  style={{
                                    marginLeft: "8px",
                                    fontSize: "11px",
                                    backgroundColor: "#28a745",
                                    color: "white",
                                    padding: "2px 6px",
                                    borderRadius: "10px",
                                    fontWeight: "bold",
                                  }}
                                >
                                  Mais recente
                                </span>
                              )}
                            </span>
                            <span
                              style={{
                                fontSize: "12px",
                                color: "#6c757d",
                              }}
                            >
                              📅 {dataFormatada}
                            </span>
                          </div>

                          <div style={{ marginBottom: "4px" }}>
                            <strong>👤 Inventariante:</strong>{" "}
                            {conf.inventarianteNome || "Servidor"}
                            {conf.inventarianteEmail &&
                              ` (${conf.inventarianteEmail})`}
                          </div>

                          <div style={{ marginBottom: "4px" }}>
                            <strong>📍 Sala encontrada:</strong>{" "}
                            {conf.salaEncontrada || "Não informada"}
                            {itemHistoricoSelecionado.sala &&
                              conf.salaEncontrada &&
                              conf.salaEncontrada !==
                                itemHistoricoSelecionado.sala && (
                                <span
                                  style={{
                                    color: "#9c27b0",
                                    fontWeight: "bold",
                                    marginLeft: "6px",
                                    fontSize: "12px",
                                  }}
                                >
                                  (Item movido - origem:{" "}
                                  {itemHistoricoSelecionado.sala})
                                </span>
                              )}
                          </div>

                          <div style={{ marginBottom: "4px" }}>
                            <strong>⚙️ Status:</strong>{" "}
                            {conf.status || "N/A"}{" "}
                            {conf.estadoConservacao && (
                              <>
                                • <strong>Conservação:</strong>{" "}
                                {conf.estadoConservacao}
                              </>
                            )}
                          </div>

                          {conf.observacoes && (
                            <div
                              style={{
                                marginTop: "6px",
                                paddingTop: "6px",
                                borderTop: "1px dashed #dee2e6",
                                fontStyle: "italic",
                                color: "#495057",
                              }}
                            >
                              <strong>📝 Observações:</strong> {conf.observacoes}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}

            <div
              style={{
                marginTop: "20px",
                display: "flex",
                justifyContent: "flex-end",
              }}
            >
              <Button
                onClick={() => setModalHistoricoAberto(false)}
                style={{
                  backgroundColor: "#6c757d",
                  color: "white",
                  padding: "8px 16px",
                  border: "none",
                  borderRadius: "4px",
                  cursor: "pointer",
                  fontWeight: "bold",
                }}
                onMouseEnter={(e) => {
                  e.target.style.backgroundColor = "#5a6268";
                }}
                onMouseLeave={(e) => {
                  e.target.style.backgroundColor = "#6c757d";
                }}
              >
                ✕ Fechar
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
