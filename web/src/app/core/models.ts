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

export interface TarifaRegionalSugestao {
  uf: string;
  estado: string;
  distribuidora: string;
  gasolinaPorLitro: number;
  etanolPorLitro: number;
  dieselPorLitro: number;
  energiaKwh: number;
  fonteEnergia: string;
  fonteCombustivel: string;
  ufsDisponiveis: { uf: string; estado: string; distribuidora: string }[];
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
  deposito: { nome: string; uf?: string; latitude: number; longitude: number };
  tema: {
    corPrimaria: string;
    corSecundaria: string;
    modoPadrao: 'claro' | 'escuro';
    logoDashboardUrl?: string | null;
    logoRelatorioUrl?: string | null;
  };
  tarifas?: {
    combustivelPorLitro: number;
    gasolinaPorLitro?: number;
    etanolPorLitro?: number;
    dieselPorLitro?: number;
    energiaKwh: number;
    moeda: string;
  };
  parametrosOperacao?: {
    margemImprevistoPct: number | null;
    margemMinPorParada: number | null;
    pesoCo2ReaisKg: number | null;
  };
  billing?: {
    provedor: 'SIMULADO' | 'ASAAS';
    ciclo: 'MENSAL' | 'ANUAL';
    formaPagamento: 'PIX' | 'BOLETO' | 'CARTAO';
    proximaCobrancaEm?: string | null;
    gracePeriodAte?: string | null;
  } | null;
  lgpd?: {
    encerramentoSolicitadoEm: string | null;
    encerramentoAgendadoPara: string | null;
    motivoEncerramento: string;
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

export type Propulsao = 'ELETRICO' | 'HIBRIDO' | 'FLEX' | 'GASOLINA' | 'DIESEL' | 'COMBUSTAO';
export type TipoVeiculo = 'CARRO' | 'MOTO' | 'VAN' | 'CAMINHAO';
export type VeiculoPrioritario = 'INDIFERENTE' | 'CARGA' | 'PESSOAS' | 'ELETRICO';
export type IconeServico = 'wrench' | 'sun' | 'bolt' | 'clipboard' | 'truck' | 'shield';
export type TipoAusencia = 'FERIAS' | 'ATESTADO' | 'FOLGA' | 'TREINAMENTO';
export type SemaforoOcupacao = 'OCIOSO' | 'SAUDAVEL' | 'ATENCAO' | 'HORA_EXTRA';

export interface EmissoesVeiculo {
  co2GPorKm: number;
  noxGPorKm: number;
  coGPorKm: number;
  mpGPorKm: number;
}

export interface Veiculo {
  id: string;
  catalogoId?: string | null;
  marca: string;
  modelo: string;
  versao?: string;
  propulsao?: Propulsao;
  tipoVeiculo?: TipoVeiculo;
  categoria: 'Insumos' | 'Pessoas';
  anoFabricacao: number;
  placa: string;
  capacidadeCarga: number;
  capacidadeCargaKg?: number;
  capacidadePessoas?: number;
  capacidadeMaximaTanque: number;
  quilometroPorLitro: number;
  capacidadeBateriaKwh?: number | null;
  consumoKwhPorKm?: number | null;
  autonomiaBaseKm?: number | null;
  alturaMetros?: number;
  autonomiaKm: number;
  emissaoCo2KgPorKm: number;
  emissoes?: EmissoesVeiculo;
}

export interface CatalogoModeloGrupo {
  chave: string;
  origem?: 'pbev' | 'fipe';
  fipeTipo?: 'cars' | 'trucks' | 'motorcycles';
  fipeMarcaId?: string;
  fipeModeloId?: string;
  marca: string;
  modelo: string;
  versao: string;
  rotulo: string;
  propulsao: Propulsao;
  categoriaSugerida: 'Insumos' | 'Pessoas';
  anos: { id: string; ano: number; autonomiaBaseKm: number; co2GPorKm: number }[];
}

export interface CatalogoVeiculoSpec {
  id: string | null;
  marca: string;
  modelo: string;
  versao: string;
  ano: number;
  propulsao: Propulsao;
  categoriaSugerida: 'Insumos' | 'Pessoas';
  capacidadeCargaUnidades: number;
  capacidadeCargaKg: number;
  capacidadePessoas: number;
  capacidadeTanqueL: number | null;
  capacidadeBateriaKwh: number | null;
  consumoKmPorL: number | null;
  consumoKwhPorKm: number | null;
  autonomiaBaseKm: number;
  alturaMetros: number;
  emissoes: EmissoesVeiculo;
  fonte: string;
  origemDados?: 'PBEV' | 'FIPE_COM_PBEV' | 'FIPE_ESTIMADO';
  codigoFipe?: string | null;
  precoFipe?: string | null;
}

export interface FipeOpcao {
  codigo: string;
  nome: string;
}

export interface AdminCatalogoResposta {
  total: number;
  pagina: number;
  limite: number;
  resumo: { total: number; eletricos: number; hibridos: number; combustao: number };
  itens: CatalogoVeiculoSpec[];
}

export interface TipoServico {
  id: string;
  nome: string;
  descricao: string;
  cor: string;
  icone: IconeServico;
  duracaoPadraoMin: number;
  demandaCargaPadrao: number;
  veiculoPrioritario: VeiculoPrioritario;
  equipeMinima: {
    quantidade: number;
    funcoesObrigatorias: string[];
    habilidadesObrigatorias: string[];
  };
  ativo: boolean;
}

export interface AusenciaColaborador {
  id: string;
  tipo: TipoAusencia;
  dataInicio: string;
  dataFim: string;
  motivo: string;
}

export interface Colaborador {
  id: string;
  user_id: string | null;
  temLogin: boolean;
  nome: string | null;
  email: string | null;
  perfil?: string | null;
  funcao: string;
  horaInicioExpediente: number;
  horaFimExpediente: number;
  horasTrabalhoPorDia: number;
  cargaSemanalHoras: number;
  habilidades?: string[];
  podeDirigir?: boolean;
  categoriaCnh?: string;
  custoHora?: number;
  metaUtilizacaoPct?: number;
  ausencias?: AusenciaColaborador[];
  ativo?: boolean;
}

export interface RegistroJornadaItem {
  id: string;
  data: string;
  minutosRotaPrevisto: number;
  minutosMargemPrevisto: number;
  minutosDebitados: number;
  minutosRealizados: number | null;
  status: 'PLANEJADO' | 'CONCLUIDO' | 'ESTORNADO';
  origem: 'ROTA' | 'MANUAL' | 'REALOCACAO';
  observacao: string;
}

export interface ResumoJornadaColaborador {
  colaboradorId: string;
  nome: string;
  funcao: string;
  podeDirigir: boolean;
  categoriaCnh: string;
  habilidades: string[];
  custoHora: number;
  metaUtilizacaoPct: number;
  diasUteisMes: number;
  diasAusente: number;
  horasContratadasMes: number;
  horasPrevistas: number;
  horasMargem: number;
  horasAlocadas: number;
  horasRealizadas: number;
  saldoDisponivel: number;
  taxaOcupacaoPct: number;
  semaforo: SemaforoOcupacao;
  registros: RegistroJornadaItem[];
}

export interface ResumoJornadaMensal {
  periodo: string;
  diasUteisMes: number;
  totais: {
    horasContratadasMes: number;
    horasAlocadas: number;
    horasRealizadas: number;
    ocupacaoMediaPct: number;
  };
  colaboradores: ResumoJornadaColaborador[];
}

export interface Cliente {
  id: string;
  nome: string;
  tipoServicoId?: string | null;
  tipoServico: string;
  corServico?: string | null;
  veiculoPrioritario?: VeiculoPrioritario;
  urlMaps: string;
  latitude: number;
  longitude: number;
  demanda: number;
  tempoServicoMin: number;
  prazoDias?: number | null;
  janelaInicio: number;
  janelaFim: number;
}

export type StatusParadaCampo = 'PENDENTE' | 'EM_ATENDIMENTO' | 'CONCLUIDA' | 'NAO_ATENDIDA';
export type StatusDiaCampo = 'PLANEJADA' | 'EM_ANDAMENTO' | 'CONCLUIDA';
export type TipoImprevisto = 'OBRA' | 'TRANSITO' | 'ACIDENTE' | 'ALAGAMENTO' | 'ALTURA_BLOQUEIO';

export interface ImprevistoVia {
  id: string;
  tipo: TipoImprevisto;
  rotulo: string;
  severidade: 'MEDIA' | 'ALTA' | 'CRITICA';
  latitude: number;
  longitude: number;
  raioMetros: number;
  atrasoEstimadoMin: number;
  descricao: string;
  reportadoPorNome: string;
  origem: 'CAMPO' | 'GESTOR' | 'HERE';
  distanciaViaM?: number;
  criadoEm: string;
  expiraEm: string | null;
}

export interface SugestaoDesvio {
  maisVantajosa: boolean;
  economiaMin: number;
  tempoEfetivoMin: number;
  duracaoMin: number;
  distanciaKm: number;
  fonte: string;
  coordenadas: [number, number][];
  imprevistosRestantes: number;
  motivo: string;
}

export interface AnaliseImprevistosResposta {
  fonteAtual: string;
  distanciaAtualKm: number | null;
  duracaoBaseAtualMin: number;
  atrasoAtualMin: number;
  tempoEfetivoAtualMin: number;
  imprevistosAtivos: ImprevistoVia[];
  imprevistosNoCaminho: ImprevistoVia[];
  sugestao: SugestaoDesvio | null;
}

export interface Parada {
  cliente: string;
  nome: string;
  tipoServico: string;
  corServico?: string;
  latitude?: number;
  longitude?: number;
  chegada: string;
  saida: string;
  urlMaps: string;
  duracaoPrevistaMin?: number | null;
  previsaoTerminoEm?: string | null;
  statusExecucao?: StatusParadaCampo;
  checkinEm?: string | null;
  checkoutEm?: string | null;
  observacaoCampo?: string;
  motivoNaoAtendimento?: string;
  avaliacaoCliente?: {
    nota: number | null;
    comentario?: string;
    avaliadoEm?: string | null;
  };
}

export interface MembroEquipeRota {
  colaboradorId: string;
  nome: string;
  funcao: string;
  motorista: boolean;
  habilidades?: string[];
  custoHora?: number;
}

export interface DiaRota {
  dia: number;
  data: string;
  placa: string;
  modelo: string;
  propulsao?: Propulsao;
  tipoVeiculo?: TipoVeiculo;
  alturaMetros?: number;
  distanciaKm: number;
  tempoMin: number;
  margemImprevistoMin?: number;
  tempoDebitadoMin?: number;
  litros: number;
  kwhConsumidos?: number;
  co2Kg: number;
  emissoes?: { co2Kg: number; noxG: number; coG: number; mpG: number };
  custoCombustivelReais?: number;
  custoEnergiaReais?: number;
  custoMaoDeObraReais?: number;
  custoTotalReais?: number;
  equipe?: MembroEquipeRota[];
  avisosEquipe?: string[];
  statusExecucao?: StatusDiaCampo;
  iniciadaEm?: string | null;
  finalizadaEm?: string | null;
  ultimaPosicao?: {
    lat: number | null;
    lng: number | null;
    precisaoM?: number | null;
    atualizadaEm?: string | null;
  };
  mapsUrl: string;
  paradas: Parada[];
}

export interface ResumoRota {
  destinos: number;
  atendidos: number;
  naoAtendidos: number;
  veiculosUsados: number;
  distanciaKm: number;
  tempoMin: number;
  litros: number;
  kwhTotal?: number;
  co2Kg: number;
  reducaoCo2Kg: number;
  noxG?: number;
  coG?: number;
  mpG?: number;
  custoEnergiaCombustivelReais?: number;
  custoMaoDeObraReais?: number;
  custoTotalReais?: number;
  economiaEvReais?: number;
  horasDebitadasEquipe?: number;
}

export type StatusRota = 'NA_FILA' | 'PROCESSANDO' | 'CONCLUIDA' | 'ERRO';

export interface Rota {
  id: string;
  nome: string;
  horizonte: Horizonte;
  dataInicio: string;
  deposito?: { nome: string; latitude: number; longitude: number };
  status?: StatusRota;
  progressoPct?: number;
  etapaAtual?: string;
  etaSegundos?: number;
  erroMensagem?: string;
  fonteMatriz?: 'here' | 'valhalla' | 'osrm' | 'haversine';
  fatorTransito?: number;
  alertasVia?: string[];
  resumo: ResumoRota;
  dias?: DiaRota[];
  naoAtendidos?: { cliente: string; nome: string; motivo: string }[];
}

export interface MagicLinkResposta {
  token: string;
  urlCampo: string;
  urlWhatsApp: string;
  textoWhatsApp: string;
  expiraEm: string;
}

export interface DriverParada {
  indice: number;
  cliente: string;
  nome: string;
  tipoServico: string;
  corServico: string;
  latitude: number;
  longitude: number;
  chegada: string;
  saida: string;
  statusExecucao: StatusParadaCampo;
  checkinEm: string | null;
  checkoutEm: string | null;
  observacaoCampo: string;
  motivoNaoAtendimento: string;
  links: { waze: string; googleMaps: string; appleMaps: string };
}

export interface DriverRoteiroResposta {
  empresa: { nomeFantasia: string; corPrimaria: string; corSecundaria: string; logoUrl: string | null };
  rota: { id: string; nome: string; horizonte: string; deposito?: { nome: string; latitude: number; longitude: number } };
  diaIdx: number;
  dia: {
    dia: number;
    data: string;
    modelo: string;
    placa: string;
    propulsao: Propulsao;
    tipoVeiculo?: TipoVeiculo;
    distanciaKm: number;
    tempoMin: number;
    margemImprevistoMin: number;
    tempoDebitadoMin: number;
    statusExecucao: StatusDiaCampo;
    iniciadaEm: string | null;
    finalizadaEm: string | null;
    equipe: MembroEquipeRota[];
    trechosGoogleMaps: { trecho: number; rotulo: string; url: string }[];
  };
  progresso: { total: number; concluidas: number; naoAtendidas: number; finalizadas: number; pct: number; indiceAtual: number | null };
  paradas: DriverParada[];
  expiraEm: string;
}

export interface CandidatoRealocacao {
  colaboradorId: string;
  nome: string;
  funcao: string;
  podeDirigir: boolean;
  categoriaCnh: string;
  habilidades: string[];
  custoHora: number;
  metaUtilizacaoPct: number;
  jaAlocadoAqui: boolean;
  ausenteNaData: boolean;
  conflitoNoDia: boolean;
  elegivel: boolean;
  ocupacaoAtualPct: number;
  ocupacaoProjetadaPct: number;
  semaforoAtual: SemaforoOcupacao;
  semaforoProjetado: SemaforoOcupacao;
  skillsAtendidas: string[];
  score: number;
}

export interface SugestoesEquipeResposta {
  rotaId: string;
  diaIdx: number;
  dia: number;
  data: string;
  placa: string;
  modelo: string;
  assentosMaximo: number;
  tempoMin: number;
  margemImprevistoMin: number;
  tempoDebitadoMin: number;
  requisitos: {
    equipeMinima: number;
    funcoesObrigatorias: string[];
    habilidadesObrigatorias: string[];
  };
  equipeAtual: MembroEquipeRota[];
  candidatos: CandidatoRealocacao[];
}

export interface Dashboard {
  rotas: number; colaboradores: number; frota: number; clientes: number;
  reducaoMensalCo2Kg: number; emissaoMensalCo2Kg: number;
  roi?: {
    economiaCombustivelReais: number;
    economiaEvReais: number;
    economiaTotalReais: number;
    variacaoEconomiaPct?: number;
    reducaoCo2Kg: number;
    distanciaOtimizadaKm: number;
  };
  economiaMensal?: {
    periodo: string;
    rotulo: string;
    economiaReais: number;
    reducaoCo2Kg: number;
    rotas: number;
  }[];
  frotaComposicao?: {
    total: number;
    eletricos: number;
    hibridos: number;
    combustao: number;
    pctEletricos: number;
    custoMedioKmReais: number;
  };
  onboarding?: {
    concluido: boolean;
    progressoPct: number;
    passos: { id: string; titulo: string; concluido: boolean; rota: string }[];
  };
  campoAoVivo?: {
    diasEmAndamento: number;
    paradasTotal: number;
    paradasConcluidas: number;
    paradasEmAtendimento: number;
    paradasNaoAtendidas: number;
    taxaConclusaoPct: number;
    ultimasExecucoes: {
      rotaId: string;
      rotaNome: string;
      dia: number;
      placa: string;
      modelo: string;
      clienteNome: string;
      tipoServico: string;
      status: StatusParadaCampo;
      motivoNaoAtendimento: string;
      atualizadoEm: string;
    }[];
  };
  assinatura?: {
    plano: PlanoEmpresa; status: StatusEmpresa; trialAte?: string | null; diasRestantesTrial?: number;
    limites: { maxVeiculos: number; maxUsuarios: number; maxRotasMes: number };
    uso: { veiculos: number; usuarios: number; rotasMes: number };
  } | null;
}

export interface PlanoCatalogo {
  id: PlanoEmpresa;
  nome: string;
  tagline: string;
  destaque: boolean;
  descontoAnualPct?: number;
  precoMensal: number;
  precoAnualMensal: number;
  precoAnualTotal: number;
  economiaAnualReais?: number;
  limites: { maxVeiculos: number; maxUsuarios: number; maxRotasMes: number };
  recursos: string[];
}

export interface AdminFaturamentoRelatorio {
  mes: string;
  rotuloMes: string;
  kpis: {
    faturamentoMesReais: number;
    faturamentoMesAnteriorReais: number;
    variacaoMesAnteriorPct: number;
    mrrEstimadoReais: number;
    ticketMedioReais: number;
    faturasPagas: number;
    faturasPendentes: number;
    valorPendenteReais: number;
    empresasPagantes: number;
    empresasGratuitas: number;
  };
  porPlano: { plano: string; valorReais: number; quantidade: number; percentual: number; cor: string }[];
  porFidelidade: { ciclo: string; rotulo: string; valorReais: number; quantidade: number; percentual: number; cor: string }[];
  evolucaoMensal: { periodo: string; rotulo: string; totalReais: number; mensalReais: number; anualReais: number; faturasPagas: number }[];
  faturasMes: {
    id: string;
    empresaNome: string;
    plano: string;
    ciclo: string;
    formaPagamento: string;
    provedor: string;
    valorReais: number;
    status: string;
    pagaEm: string | null;
    createdAt: string;
  }[];
}

export interface FaturaItem {
  id: string;
  provedor: 'SIMULADO' | 'ASAAS';
  idExterno: string | null;
  plano: PlanoEmpresa;
  ciclo: 'MENSAL' | 'ANUAL';
  formaPagamento: 'PIX' | 'BOLETO' | 'CARTAO';
  valorReais: number;
  status: 'PENDENTE' | 'PAGA' | 'VENCIDA' | 'CANCELADA';
  vencimentoEm: string;
  pagaEm: string | null;
  pixCopiaECola: string;
  linhaDigitavel: string;
  urlFatura: string;
  criadaPorNome: string;
  createdAt: string;
}

export interface ResumoAssinaturaResposta {
  modoGateway: 'SIMULADO' | 'ASAAS';
  descontoAnualPct: number;
  empresa: {
    id: string;
    nomeFantasia: string;
    plano: PlanoEmpresa;
    status: StatusEmpresa;
    limites: { maxVeiculos: number; maxUsuarios: number; maxRotasMes: number };
    trialAte?: string | null;
    diasRestantesTrial: number;
    billing?: {
      provedor: 'SIMULADO' | 'ASAAS';
      ciclo: 'MENSAL' | 'ANUAL';
      formaPagamento: 'PIX' | 'BOLETO' | 'CARTAO';
      proximaCobrancaEm?: string | null;
      gracePeriodAte?: string | null;
    };
  };
  planos: PlanoCatalogo[];
  faturas: FaturaItem[];
}

export interface DocumentoLegalItem {
  tipoDocumento: string;
  titulo: string;
  versao: string;
  hashDocumento: string;
  conteudo: string;
}

export interface DocumentosLegaisResposta {
  dpoEmail: string;
  termosUso: DocumentoLegalItem;
  politicaPrivacidade: DocumentoLegalItem;
  dpa: DocumentoLegalItem;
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
