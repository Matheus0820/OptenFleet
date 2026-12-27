export type NivelAcesso = 'Colaborador' | 'Gestor';
export type Escopo = 'EMPRESA' | 'OPTEN_ADMIN';
export type Horizonte = 'Diário' | 'Semanal' | 'Mensal';
export type StatusEmpresa = 'TRIAL' | 'ATIVA' | 'SUSPENSA';
export type PlanoEmpresa = 'Starter' | 'Pro' | 'Enterprise';
export type StatusChamado = 'ABERTO' | 'EM_ATENDIMENTO' | 'AGUARDANDO_CLIENTE' | 'RESOLVIDO';

export interface ConfiguracaoSessao {
  timeoutInatividadeMin: number;
  avisoInatividadeSeg: number;
}

export interface EmpresaResumo {
  id: string;
  razaoSocial: string;
  nomeFantasia: string;
  cnpj?: string | null;
  status: StatusEmpresa;
  plano: PlanoEmpresa;
  limites: { maxVeiculos: number; maxUsuarios: number; maxRotasMes: number };
  trialAte?: string | null;
  deposito: { nome: string; latitude: number; longitude: number };
  tema: {
    corPrimaria: string;
    corSecundaria: string;
    modoPadrao: 'claro' | 'escuro';
    logoDashboardUrl?: string | null;
    logoRelatorioUrl?: string | null;
  };
  tarifas?: {
    combustivelPorLitro: number;
    energiaKwh: number;
    moeda: string;
  };
  uso?: { veiculos: number; usuarios: number; rotasMes: number };
  createdAt?: string;
}

export interface Usuario {
  id: string;
  nome: string;
  email: string;
  escopo: Escopo;
  empresaId: string | null;
  nivelAcesso: NivelAcesso;
  perfil: string;
  permissoes: string[];
  ativo?: boolean;
  avatarUrl?: string | null;
  colaborador?: { id: string; funcao: string; horaInicioExpediente: number; horaFimExpediente: number } | null;
  createdAt?: string;
}

export interface ConviteUsuario {
  id: string;
  nome: string;
  email: string;
  perfil: string;
  permissoes?: string[];
  expiraEm: string;
  token?: string;
  linkConvite?: string;
}

export interface Veiculo {
  id: string; marca: string; modelo: string; categoria: 'Insumos' | 'Pessoas'; anoFabricacao: number;
  placa: string; capacidadeCarga: number; capacidadeMaximaTanque: number; quilometroPorLitro: number;
  autonomiaKm: number; emissaoCo2KgPorKm: number;
}

export interface Colaborador {
  id: string; user_id: string | null; temLogin: boolean; nome: string | null; email: string | null; perfil?: string | null; funcao: string;
  horaInicioExpediente: number; horaFimExpediente: number; horasTrabalhoPorDia: number; cargaSemanalHoras: number; ativo?: boolean;
}

export interface Cliente {
  id: string; nome: string; tipoServico: 'Instalação' | 'Manutenção'; urlMaps: string;
  latitude: number; longitude: number; demanda: number; tempoServicoMin: number; prazoDias?: number | null; janelaInicio: number; janelaFim: number;
}

export interface Parada { cliente: string; nome: string; tipoServico: string; chegada: string; saida: string; urlMaps: string; }
export interface DiaRota {
  dia: number; data: string; placa: string; modelo: string; distanciaKm: number; tempoMin: number;
  litros: number; co2Kg: number; mapsUrl: string; paradas: Parada[];
}
export interface ResumoRota {
  destinos: number; atendidos: number; naoAtendidos: number; veiculosUsados: number;
  distanciaKm: number; tempoMin: number; litros: number; co2Kg: number; reducaoCo2Kg: number;
}
export interface Rota {
  id: string; nome: string; horizonte: Horizonte; dataInicio: string; fonteMatriz: 'osrm' | 'haversine';
  resumo: ResumoRota; dias?: DiaRota[]; naoAtendidos?: { cliente: string; nome: string; motivo: string }[];
}

export interface Dashboard {
  rotas: number; colaboradores: number; frota: number; clientes: number;
  reducaoMensalCo2Kg: number; emissaoMensalCo2Kg: number;
  assinatura?: {
    plano: PlanoEmpresa; status: StatusEmpresa; trialAte?: string | null;
    limites: { maxVeiculos: number; maxUsuarios: number; maxRotasMes: number };
    uso: { veiculos: number; usuarios: number; rotasMes: number };
  } | null;
}

export interface RelEmissoes {
  meses: { periodo: string; rotas: number; distanciaKm: number; litros: number; co2Kg: number; reducaoCo2Kg: number }[];
  totais: { co2Kg: number; reducaoCo2Kg: number; distanciaKm: number };
}
export interface RelEquipe {
  colaboradores: number; horasSemanaisContratadas: number; horasEmRotaNoMes: number;
  porFuncao: Record<string, { colaboradores: number; horasSemanais: number }>;
  detalhe: { nome: string; temLogin?: boolean; funcao: string; jornada: string; cargaSemanalHoras: number }[];
}

export interface MensagemChamado {
  autor: string; autorNome: string; escopoAutor: Escopo; texto: string; interna?: boolean; criadaEm: string;
}

export interface ChamadoSuporte {
  id: string;
  empresaId?: string | null;
  empresaNome?: string;
  empresaPlano?: string;
  titulo: string;
  categoria: string;
  prioridade: string;
  status: StatusChamado;
  abertoPorNome: string;
  mensagens: MensagemChamado[];
  createdAt: string;
  updatedAt: string;
}

export interface ConfiguracaoSistema {
  seguranca: {
    timeoutInatividadeMin: number;
    avisoInatividadeSeg: number;
    maxTentativasLogin: number;
    lockoutMin: number;
    captchaModo: 'desativado' | 'adaptativo' | 'sempre';
    exigir2faAdmin: boolean;
  };
  operacao: {
    solverTimeLimitSeg: number;
    provedorRotasPadrao: 'osrm' | 'valhalla' | 'here';
    margemImprevistoPct: number;
    margemMinPorParada: number;
    utilizacaoAlvoMinPct: number;
    utilizacaoAlvoMaxPct: number;
  };
  comercial: {
    diasTrialPadrao: number;
    gracePeriodDias: number;
    novosCadastrosAbertos: boolean;
    modoManutencao: boolean;
    versaoTermos: string;
    versaoPrivacidade: string;
  };
  updatedAt?: string | null;
}

export interface AdminResumo {
  empresas: { total: number; ativas: number; trial: number; suspensas: number };
  usuarios: number;
  frota: number;
  rotasMes: number;
  chamadosAbertos: number;
  timeoutInatividadeMin: number;
  modoManutencao: boolean;
}

export interface AuditLogItem {
  id: string;
  empresaId?: string | null;
  empresaNome: string;
  atorId?: string | null;
  atorNome: string;
  atorEmail?: string | null;
  escopoAtor: string;
  acao: string;
  recurso: string;
  recursoId: string | null;
  impersonando: boolean;
  ip?: string;
  userAgent?: string;
  detalhes: Record<string, unknown>;
  createdAt: string;
}

export interface AuditLogResposta {
  total: number;
  acoesDisponiveis: string[];
  recursosDisponiveis: string[];
  itens: AuditLogItem[];
}

export interface RelatorioAssinadoItem {
  id: string;
  codigo: string;
  tipo: 'EMISSOES' | 'EQUIPE' | 'COMPLETO';
  formato?: 'PDF' | 'XLSX';
  titulo: string;
  emitidoPorNome: string;
  hashSha256: string;
  chavePublicaFingerprint: string;
  emitidoEm: string;
  urlValidacao: string;
}

export interface ValidacaoRelatorioPublica {
  valido: boolean;
  integridadeCriptografica: boolean;
  algoritmo: string;
  codigo: string;
  tipo: 'EMISSOES' | 'EQUIPE' | 'COMPLETO';
  formato?: 'PDF' | 'XLSX';
  titulo: string;
  empresa: { nomeFantasia: string; cnpjMascarado: string | null };
  emitidoEm: string;
  hashSha256: string;
  chavePublicaFingerprint: string;
  resumoPublico: {
    rotasTotal?: number;
    distanciaKm?: number;
    co2Kg?: number;
    reducaoCo2Kg?: number;
    colaboradores?: number;
    horasSemanaisContratadas?: number;
    horasEmRotaNoMes?: number;
  };
}
