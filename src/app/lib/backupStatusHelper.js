/**
 * Helper para calcular o status do SLA de 24 horas e formatar o tempo relativo do backup.
 */
export function calcularStatusBackup(dataISO) {
  if (!dataISO) {
    return {
      status: "nunca",
      cor: "#dc2626", // vermelho alerta
      corHover: "#b91c1c",
      borda: "#ef4444",
      bgCard: "#fef2f2",
      bgBadge: "#fee2e2",
      textoBadge: "#991b1b",
      rotulo: "🚨 Nenhum backup registrado",
      aviso: "Nenhum backup foi gerado ainda. Recomendado fazer o download da cópia de segurança agora!",
      emDia: false,
      tempoFormatado: "nunca",
    };
  }

  const agora = new Date();
  const data = new Date(dataISO);
  const diffMs = agora - data;
  const diffHoras = diffMs / (1000 * 60 * 60);

  let tempoFormatado = "";
  const minutos = Math.max(0, Math.floor(diffMs / (1000 * 60)));
  const horas = Math.floor(diffHoras);
  const dias = Math.floor(diffHoras / 24);

  if (minutos < 1) {
    tempoFormatado = "há poucos segundos";
  } else if (minutos < 60) {
    tempoFormatado = `há ${minutos} minuto${minutos > 1 ? "s" : ""}`;
  } else if (horas < 24) {
    tempoFormatado = `há ${horas} hora${horas > 1 ? "s" : ""}`;
  } else if (dias === 1) {
    const horasRestantes = horas % 24;
    tempoFormatado = horasRestantes > 0 
      ? `há 1 dia e ${horasRestantes}h` 
      : `há 1 dia`;
  } else if (dias < 30) {
    tempoFormatado = `há ${dias} dias`;
  } else {
    const meses = Math.floor(dias / 30);
    tempoFormatado = `há ${meses} mês${meses > 1 ? "es" : ""}`;
  }

  // Menos de 24 horas: EM DIA ✅
  if (diffHoras < 24) {
    return {
      status: "em_dia",
      cor: "#0f766e", // teal escuro
      corHover: "#115e59",
      borda: "#14b8a6",
      bgCard: "#f0fdfa",
      bgBadge: "#ccfbf1",
      textoBadge: "#115e59",
      rotulo: `✅ Backup em dia (${tempoFormatado})`,
      aviso: `Último backup realizado ${tempoFormatado}. Seus dados estão recentes e protegidos.`,
      emDia: true,
      tempoFormatado,
    };
  }

  // 24 horas ou mais: EXPIRADO / ATENÇÃO ⚠️
  return {
    status: "expirado",
    cor: "#d97706", // âmbar / laranja alerta
    corHover: "#b45309",
    borda: "#f59e0b",
    bgCard: "#fffbeb",
    bgBadge: "#fef3c7",
    textoBadge: "#92400e",
    rotulo: `⚠️ Atenção: backup pendente (${tempoFormatado})`,
    aviso: `Já se passaram mais de 24 horas desde o último backup (${tempoFormatado}). Recomendado atualizar agora!`,
    emDia: false,
    tempoFormatado,
  };
}
