import { DatePipe } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { Api, mensagemErro } from '../core/api';
import { Auth } from '../core/auth';
import { AdminResumo, AuditLogItem, AuditLogResposta, ChamadoSuporte, ConfiguracaoSistema, EmpresaResumo } from '../core/models';
import { Alerta, DatePickerPtBr, Modal, PasswordInput } from '../shared/ui';

type AbaAdmin = 'resumo' | 'empresas' | 'chamados' | 'configuracoes' | 'auditoria';

const ABAS_VALIDAS = new Set<AbaAdmin>(['resumo', 'empresas', 'chamados', 'configuracoes', 'auditoria']);

const ROTULOS_ACOES: Record<string, string> = {
  LOGIN: 'Login realizado',
  LOGOUT: 'Logout realizado',
  LOGOUT_INATIVIDADE: 'Sessão encerrada por inatividade',
  ONBOARDING_EMPRESA: 'Cadastro inicial de empresa',
  ATUALIZAR_EMPRESA: 'Dados da empresa atualizados',
  ATUALIZAR_LOGO_EMPRESA: 'Logo da empresa atualizada',
  EXPORTAR_RELATORIO_PDF: 'Relatório PDF assinado exportado',
  EXPORTAR_RELATORIO_PLANILHA: 'Planilha Excel (.xlsx) assinada exportada',
  ADMIN_CRIAR_EMPRESA: 'Empresa cadastrada (Opten)',
  ADMIN_ATUALIZAR_EMPRESA: 'Empresa/plano atualizado (Opten)',
  ACESSO_ASSISTIDO_INICIADO: 'Acesso assistido iniciado',
  ACESSO_ASSISTIDO_ENCERRADO: 'Acesso assistido encerrado',
  ATUALIZAR_CONFIGURACOES_GLOBAIS: 'Configurações globais atualizadas',
  ADMIN_ATUALIZAR_CHAMADO: 'Status de chamado atualizado (Opten)',
  ABRIR_CHAMADO: 'Chamado de suporte aberto',
  CRIAR_USUARIO: 'Usuário criado',
  ATUALIZAR_USUARIO: 'Usuário atualizado',
  REMOVER_USUARIO: 'Usuário removido',
  CONVIDAR_USUARIO: 'Convite de usuário enviado',
  GERAR_ROTA: 'Rota otimizada gerada',
  REMOVER_ROTA: 'Rota removida',
  CRIAR_TIPO_SERVICO: 'Tipo de serviço criado',
  ATUALIZAR_TIPO_SERVICO: 'Tipo de serviço atualizado',
  REMOVER_TIPO_SERVICO: 'Tipo de serviço removido',
};

const ROTULOS_RECURSOS: Record<string, string> = {
  Sessao: 'Sessão',
  Empresa: 'Empresa',
  ConfiguracaoSistema: 'Configurações do Sistema',
  ChamadoSuporte: 'Chamado de Suporte',
  Usuario: 'Usuário',
  ConviteUsuario: 'Convite de Usuário',
  RelatorioAssinado: 'Relatório Assinado',
  Rota: 'Rota',
  TipoServico: 'Tipo de Serviço',
};

const ROTULOS_ESCOPOS: Record<string, string> = {
  OPTEN_ADMIN: 'Opten Admin',
  EMPRESA: 'Empresa',
  SISTEMA: 'Sistema',
};

const CABECALHO_SECAO: Record<AbaAdmin, { titulo: string; subtitulo: string }> = {
  resumo: {
    titulo: 'Visão Geral da Plataforma',
    subtitulo: 'Acompanhe o crescimento de empresas clientes, uso operacional e chamados em aberto.',
  },
  empresas: {
    titulo: 'Empresas Clientes',
    subtitulo: 'Cadastre tenants, ajuste planos/limites ou inicie Acesso Assistido auditado para suporte.',
  },
  chamados: {
    titulo: 'Chamados de Suporte',
    subtitulo: 'Atenda solicitações das empresas clientes e registre notas internas da equipe Opten.',
  },
  configuracoes: {
    titulo: 'Configurações do Sistema',
    subtitulo: 'Defina parâmetros globais de segurança, timeout por inatividade, solver e política comercial.',
  },
  auditoria: {
    titulo: 'Trilha de Auditoria',
    subtitulo: 'Pesquise eventos críticos de segurança, alterações globais e sessões de Acesso Assistido.',
  },
};

@Component({
  selector: 'app-admin-opten',
  imports: [FormsModule, DatePipe, Alerta, Modal, DatePickerPtBr, PasswordInput],
  template: `
    <div class="mb-6 flex flex-wrap items-center justify-between gap-4">
      <div>
        <h2 class="text-lg font-bold text-gray-800 dark:text-white">{{ cabecalho().titulo }}</h2>
        <p class="text-xs text-gray-400">{{ cabecalho().subtitulo }}</p>
      </div>
      @if (aba() === 'empresas') {
        <button class="btn-primary" type="button" (click)="abrirNovaEmpresa()">+ Cadastrar Empresa</button>
      }
      @if (aba() === 'auditoria') {
        <button class="btn-dark" type="button" [disabled]="carregandoAudit()" (click)="carregarAuditoria()">
          {{ carregandoAudit() ? 'Atualizando…' : 'Atualizar registros' }}
        </button>
      }
    </div>

    <app-alerta [texto]="erro()" />
    <app-alerta [texto]="aviso()" tipo="aviso" />

    <!-- 1. VISÃO GERAL -->
    @if (aba() === 'resumo' && resumo(); as r) {
      <div class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div class="card p-6"><p class="label">Empresas</p><p class="text-4xl font-black dark:text-white">{{ r.empresas.total }}</p><p class="mt-1 text-[11px] text-gray-400">{{ r.empresas.ativas }} ativas · {{ r.empresas.trial }} trial · {{ r.empresas.suspensas }} suspensas</p></div>
        <div class="card p-6"><p class="label">Usuários Ativos</p><p class="text-4xl font-black dark:text-white">{{ r.usuarios }}</p><p class="mt-1 text-[11px] text-gray-400">{{ r.frota }} veículos cadastrados</p></div>
        <div class="card p-6"><p class="label">Rotas no Mês</p><p class="text-4xl font-black dark:text-white">{{ r.rotasMes }}</p><p class="mt-1 text-[11px] text-gray-400">Timeout inatividade: {{ r.timeoutInatividadeMin }} min</p></div>
        <div class="rounded-3xl bg-emerald-500 p-6 text-white">
          <p class="text-[10px] font-black uppercase tracking-widest opacity-80">Chamados Abertos</p>
          <p class="text-4xl font-black">{{ r.chamadosAbertos }}</p>
          <p class="mt-1 text-[11px] opacity-80">{{ r.modoManutencao ? 'Modo manutenção ATIVO' : 'Plataforma operando normalmente' }}</p>
        </div>
      </div>
    }

    <!-- 2. EMPRESAS -->
    @if (aba() === 'empresas') {
      <div class="card mt-4 overflow-x-auto">
        <table class="w-full min-w-[780px] text-left text-sm">
          <thead class="bg-gray-50 text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:bg-gray-800">
            <tr><th class="th">Empresa</th><th class="th">Plano</th><th class="th">Status</th><th class="th">Consumo</th><th class="th text-right">Ações</th></tr>
          </thead>
          <tbody class="divide-y divide-gray-50 dark:divide-gray-800">
            @for (e of empresas(); track e.id) {
              <tr class="hover:bg-gray-50/50 dark:hover:bg-gray-800/50">
                <td class="px-6 py-4 font-bold dark:text-white">{{ e.nomeFantasia }}<span class="block text-[11px] font-normal text-gray-400">{{ e.cnpj || e.razaoSocial }}</span></td>
                <td class="px-6 py-4"><span class="badge">{{ e.plano }}</span></td>
                <td class="px-6 py-4">
                  <span class="rounded-full px-2.5 py-1 text-[10px] font-bold"
                        [class]="e.status === 'ATIVA' ? 'bg-emerald-50 text-emerald-700' : e.status === 'TRIAL' ? 'bg-blue-50 text-blue-700' : 'bg-red-50 text-red-700'">
                    {{ e.status }}
                  </span>
                </td>
                <td class="px-6 py-4 text-xs text-gray-500 dark:text-gray-400">
                  {{ e.uso?.veiculos ?? 0 }}/{{ e.limites.maxVeiculos }} veíc · {{ e.uso?.usuarios ?? 0 }}/{{ e.limites.maxUsuarios }} usr · {{ e.uso?.rotasMes ?? 0 }}/{{ e.limites.maxRotasMes }} rotas
                </td>
                <td class="px-6 py-4 text-right">
                  <div class="inline-flex items-center justify-end gap-2">
                    <button type="button" class="whitespace-nowrap rounded-xl border border-gray-200 px-3 py-1.5 text-xs font-bold text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300" (click)="abrirEditarEmpresa(e)">Editar</button>
                    <button type="button" class="whitespace-nowrap rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-600" (click)="acessoAssistido(e)">Acesso Assistido</button>
                  </div>
                </td>
              </tr>
            } @empty { <tr><td colspan="5" class="px-6 py-8 text-center text-gray-400">Nenhuma empresa cadastrada.</td></tr> }
          </tbody>
        </table>
      </div>
    }

    <!-- 3. CHAMADOS DE SUPORTE -->
    @if (aba() === 'chamados') {
      <div class="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div class="card divide-y divide-gray-50 overflow-hidden dark:divide-gray-800">
          @for (c of chamados(); track c.id) {
            <button type="button" (click)="chamadoSel.set(c)"
                    class="block w-full p-5 text-left transition-colors hover:bg-gray-50 dark:hover:bg-gray-800/50"
                    [class]="chamadoSel()?.id === c.id ? 'bg-emerald-50/50 dark:bg-emerald-900/20' : ''">
              <div class="flex items-center justify-between gap-2">
                <span class="badge">{{ c.status }}</span>
                <span class="text-[10px] text-gray-400">{{ c.empresaNome }}</span>
              </div>
              <p class="mt-2 font-bold text-gray-800 dark:text-white">{{ c.titulo }}</p>
              <p class="mt-0.5 text-[11px] text-gray-400">{{ c.categoria }} · {{ c.prioridade }}</p>
            </button>
          } @empty { <p class="p-6 text-center text-sm text-gray-400">Sem chamados registrados.</p> }
        </div>

        <div class="card p-6 lg:col-span-2">
          @if (chamadoSel(); as ch) {
            <div class="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-4 dark:border-gray-800">
              <div>
                <h3 class="text-base font-bold dark:text-white">{{ ch.titulo }}</h3>
                <p class="text-xs text-gray-400">{{ ch.empresaNome }} ({{ ch.empresaPlano }}) · {{ ch.abertoPorNome }}</p>
              </div>
              <select class="input w-44 text-xs" [ngModel]="ch.status" (ngModelChange)="mudarStatusChamado(ch.id, $event)">
                <option value="ABERTO">ABERTO</option>
                <option value="EM_ATENDIMENTO">EM_ATENDIMENTO</option>
                <option value="AGUARDANDO_CLIENTE">AGUARDANDO_CLIENTE</option>
                <option value="RESOLVIDO">RESOLVIDO</option>
              </select>
            </div>
            <div class="max-h-72 space-y-3 overflow-y-auto pr-1">
              @for (m of ch.mensagens; track $index) {
                <div class="rounded-2xl p-4 text-sm"
                     [class]="m.interna ? 'border border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-900/20' : m.escopoAutor === 'OPTEN_ADMIN' ? 'bg-emerald-50 dark:bg-emerald-900/20' : 'bg-gray-50 dark:bg-gray-800'">
                  <div class="mb-1 flex justify-between text-[11px]">
                    <span class="font-bold">{{ m.autorNome }} {{ m.interna ? '(Nota interna Opten)' : '' }}</span>
                    <span class="text-gray-400">{{ m.criadaEm | date: 'dd/MM HH:mm' }}</span>
                  </div>
                  <p class="whitespace-pre-wrap">{{ m.texto }}</p>
                </div>
              }
            </div>
            <form class="mt-4 space-y-2" (ngSubmit)="responderChamado()">
              <div class="flex flex-col gap-2 sm:flex-row">
                <input class="input flex-1" name="respAdmin" [(ngModel)]="respChamado" required placeholder="Escreva sua resposta ou nota interna…" />
                <button class="btn-primary w-full justify-center sm:w-auto" type="submit" [disabled]="salvando()">Enviar</button>
              </div>
              <label class="flex items-center gap-2 text-xs text-gray-500">
                <input type="checkbox" name="notaInt" [(ngModel)]="notaInterna" class="accent-amber-500" />
                Marcar como nota interna (invisível para a empresa cliente)
              </label>
            </form>
          } @else { <p class="py-16 text-center text-sm text-gray-400">Selecione um chamado para atender.</p> }
        </div>
      </div>
    }

    <!-- 4. CONFIGURAÇÕES GLOBAIS DO SISTEMA (INCLUINDO TIMEOUT DE INATIVIDADE) -->
    @if (aba() === 'configuracoes' && cfg(); as c) {
      <form class="mt-4 space-y-6" (ngSubmit)="salvarConfiguracoes()">
        <div class="card p-6 space-y-4">
          <div>
            <h3 class="text-base font-bold text-gray-800 dark:text-white">Segurança & Sessão por Inatividade</h3>
            <p class="text-xs text-gray-400">Define o tempo sem interação do usuário antes de encerrar a sessão automaticamente (exibe modal de aviso antes do logout).</p>
          </div>
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label class="label" for="tout">Timeout de inatividade (min)</label>
              <input id="tout" class="input" type="number" min="5" max="240" name="tout" [(ngModel)]="c.seguranca.timeoutInatividadeMin" required />
              <p class="mt-1 text-[11px] text-gray-400">Tempo sem cliques/teclado/ações (5 a 240 min).</p>
            </div>
            <div>
              <label class="label" for="aviso">Aviso antecipado no modal (seg)</label>
              <input id="aviso" class="input" type="number" min="15" max="300" name="aviso" [(ngModel)]="c.seguranca.avisoInatividadeSeg" required />
              <p class="mt-1 text-[11px] text-gray-400">Padrão: 60s (1 minuto antes de deslogar).</p>
            </div>
            <div>
              <label class="label" for="cap">Modo CAPTCHA (Turnstile)</label>
              <select id="cap" class="input" name="cap" [(ngModel)]="c.seguranca.captchaModo">
                <option value="adaptativo">Adaptativo (após falhas)</option>
                <option value="sempre">Sempre ativo</option>
                <option value="desativado">Desativado</option>
              </select>
            </div>
            <div><label class="label" for="mt">Máx. tentativas de login</label><input id="mt" class="input" type="number" min="3" max="20" name="mt" [(ngModel)]="c.seguranca.maxTentativasLogin" /></div>
            <div><label class="label" for="lk">Bloqueio temporário (min)</label><input id="lk" class="input" type="number" min="1" max="120" name="lk" [(ngModel)]="c.seguranca.lockoutMin" /></div>
            <label class="flex items-center gap-2 self-end pb-2 text-xs font-semibold text-gray-600 dark:text-gray-300">
              <input type="checkbox" name="tfa" [(ngModel)]="c.seguranca.exigir2faAdmin" class="accent-emerald-600" />
              Exigir 2FA para equipe Opten Admin
            </label>
          </div>
        </div>

        <div class="card p-6 space-y-4">
          <h3 class="text-base font-bold text-gray-800 dark:text-white">Parâmetros Padrão de Operação & Solver</h3>
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div><label class="label" for="tl">Tempo limite do solver (seg)</label><input id="tl" class="input" type="number" min="3" max="300" name="tl" [(ngModel)]="c.operacao.solverTimeLimitSeg" /></div>
            <div>
              <label class="label" for="prov">Provedor padrão de rotas</label>
              <select id="prov" class="input" name="prov" [(ngModel)]="c.operacao.provedorRotasPadrao">
                <option value="osrm">OSRM</option><option value="valhalla">Valhalla</option><option value="here">HERE Routing v8</option>
              </select>
            </div>
            <div><label class="label" for="mp">Margem de imprevisto (%)</label><input id="mp" class="input" type="number" min="0" max="50" name="mp" [(ngModel)]="c.operacao.margemImprevistoPct" /></div>
            <div><label class="label" for="mpar">Margem extra por parada (min)</label><input id="mpar" class="input" type="number" min="0" max="60" name="mpar" [(ngModel)]="c.operacao.margemMinPorParada" /></div>
            <div><label class="label" for="umin">Utilização mínima equipe (%)</label><input id="umin" class="input" type="number" min="10" max="90" name="umin" [(ngModel)]="c.operacao.utilizacaoAlvoMinPct" /></div>
            <div><label class="label" for="umax">Utilização alvo máxima (%)</label><input id="umax" class="input" type="number" min="50" max="100" name="umax" [(ngModel)]="c.operacao.utilizacaoAlvoMaxPct" /></div>
          </div>
        </div>

        <div class="card p-6 space-y-4">
          <h3 class="text-base font-bold text-gray-800 dark:text-white">Comercial, Onboarding & Legal</h3>
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div><label class="label" for="dt">Dias de Trial</label><input id="dt" class="input" type="number" min="1" max="90" name="dt" [(ngModel)]="c.comercial.diasTrialPadrao" /></div>
            <div><label class="label" for="gp">Grace period (dias)</label><input id="gp" class="input" type="number" min="0" max="30" name="gp" [(ngModel)]="c.comercial.gracePeriodDias" /></div>
            <div><label class="label" for="vt">Versão Termos</label><input id="vt" class="input" name="vt" [(ngModel)]="c.comercial.versaoTermos" /></div>
            <div><label class="label" for="vp">Versão Privacidade</label><input id="vp" class="input" name="vp" [(ngModel)]="c.comercial.versaoPrivacidade" /></div>
          </div>
          <div class="flex flex-wrap gap-6 pt-2 text-xs font-semibold text-gray-600 dark:text-gray-300">
            <label class="flex items-center gap-2"><input type="checkbox" name="nc" [(ngModel)]="c.comercial.novosCadastrosAbertos" class="accent-emerald-600" /> Permitir cadastro de novas empresas (self-service)</label>
            <label class="flex items-center gap-2 text-amber-600"><input type="checkbox" name="mm" [(ngModel)]="c.comercial.modoManutencao" class="accent-amber-500" /> Ativar Modo Manutenção global</label>
          </div>
        </div>

        <button class="btn-primary" type="submit" [disabled]="salvando()">{{ salvando() ? 'Salvando…' : 'Salvar configurações globais' }}</button>
      </form>
    }

    <!-- 5. AUDITORIA COM BUSCA, FILTROS E MODAL DE DETALHES -->
    @if (aba() === 'auditoria') {
      <div class="card mt-4 p-4 sm:p-5 space-y-4">
        <form class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-12" (ngSubmit)="carregarAuditoria()">
          <div class="relative sm:col-span-2 xl:col-span-5">
            <label class="label" for="audQ">Pesquisar</label>
            <div class="relative">
              <svg class="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>
              <input id="audQ" type="search" class="input py-2.5! pl-10! text-xs" name="audQ"
                     [(ngModel)]="filtroAudit.q"
                     placeholder="Ator, ação, empresa, recurso, ID ou IP…" />
            </div>
          </div>

          <div class="xl:col-span-3">
            <label class="label" for="audAcao">Ação</label>
            <select id="audAcao" class="input py-2.5! text-xs" name="audAcao" [(ngModel)]="filtroAudit.acao" (ngModelChange)="carregarAuditoria()">
              <option value="">Todas as ações</option>
              @for (ac of acoesAudit(); track ac) { <option [value]="ac">{{ rotuloAcao(ac) }}</option> }
            </select>
          </div>

          <div class="xl:col-span-2">
            <label class="label" for="audRec">Recurso</label>
            <select id="audRec" class="input py-2.5! text-xs" name="audRec" [(ngModel)]="filtroAudit.recurso" (ngModelChange)="carregarAuditoria()">
              <option value="">Todos</option>
              @for (rec of recursosAudit(); track rec) { <option [value]="rec">{{ rotuloRecurso(rec) }}</option> }
            </select>
          </div>

          <div class="xl:col-span-2">
            <label class="label" for="audEsc">Escopo</label>
            <select id="audEsc" class="input py-2.5! text-xs" name="audEsc" [(ngModel)]="filtroAudit.escopo" (ngModelChange)="carregarAuditoria()">
              <option value="">Todos</option>
              <option value="OPTEN_ADMIN">Opten Admin</option>
              <option value="EMPRESA">Empresa</option>
              <option value="SISTEMA">Sistema</option>
            </select>
          </div>

          <div class="xl:col-span-3">
            <label class="label" for="audDe">Data inicial (De)</label>
            <app-date-picker inputId="audDe"
                             placeholder="dd/mm/aaaa"
                             [valor]="filtroAudit.de"
                             [max]="filtroAudit.ate"
                             (valorChange)="alterarDataAudit('de', $event)" />
          </div>

          <div class="xl:col-span-3">
            <label class="label" for="audAte">Data final (Até)</label>
            <app-date-picker inputId="audAte"
                             placeholder="dd/mm/aaaa"
                             [valor]="filtroAudit.ate"
                             [min]="filtroAudit.de"
                             (valorChange)="alterarDataAudit('ate', $event)" />
          </div>

          <div class="flex items-end xl:col-span-3">
            <label class="flex w-full cursor-pointer items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs font-bold text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
              <input type="checkbox" name="audImp" [(ngModel)]="filtroAudit.somenteAssistido" (ngModelChange)="carregarAuditoria()" class="accent-amber-500" />
              <span class="truncate">Somente Acesso Assistido</span>
            </label>
          </div>

          <div class="flex items-end justify-end gap-2 xl:col-span-3">
            @if (temFiltroAuditAtivo()) {
              <button type="button" (click)="limparFiltrosAudit()"
                      class="whitespace-nowrap rounded-xl border border-gray-200 px-3.5 py-2.5 text-xs font-bold text-gray-500 transition-colors hover:border-red-300 hover:text-red-500 dark:border-gray-700 dark:text-gray-300">
                Limpar filtros
              </button>
            }
            <button type="submit" class="btn-primary w-full justify-center py-2.5! text-xs sm:w-auto" [disabled]="carregandoAudit()">Pesquisar</button>
          </div>
        </form>

        <div class="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-3 text-xs text-gray-400 dark:border-gray-800">
          <span>Exibindo <b class="text-gray-700 dark:text-gray-200">{{ logs().length }}</b> de <b class="text-gray-700 dark:text-gray-200">{{ totalAudit() }}</b> eventos encontrados</span>
          <span>Clique em um evento para inspecionar IP, navegador e payload completo</span>
        </div>
      </div>

      <div class="card mt-4 overflow-x-auto">
        <table class="w-full min-w-[820px] text-left text-xs">
          <thead class="bg-gray-50 text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:bg-gray-800">
            <tr>
              <th class="th">Data/Hora</th>
              <th class="th">Empresa</th>
              <th class="th">Ator</th>
              <th class="th">Ação</th>
              <th class="th">Recurso</th>
              <th class="th">IP</th>
              <th class="th text-right">Detalhes</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-50 dark:divide-gray-800">
            @for (l of logs(); track l.id) {
              <tr (click)="abrirDetalheAudit(l)"
                  class="cursor-pointer transition-colors hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20">
                <td class="whitespace-nowrap px-6 py-3.5 font-mono text-[11px] text-gray-500 dark:text-gray-400">{{ l.createdAt | date: 'dd/MM/yy HH:mm:ss' }}</td>
                <td class="px-6 py-3.5 font-bold text-gray-800 dark:text-white">{{ l.empresaNome }}</td>
                <td class="px-6 py-3.5">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="font-semibold text-gray-700 dark:text-gray-200">{{ l.atorNome }}</span>
                    <span class="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-bold text-gray-500 dark:bg-gray-800 dark:text-gray-400">{{ rotuloEscopo(l.escopoAtor) }}</span>
                    @if (l.impersonando) {
                      <span class="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">Assistido</span>
                    }
                  </div>
                </td>
                <td class="px-6 py-3.5">
                  <span class="inline-flex whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-bold" [title]="l.acao" [class]="classeAcao(l.acao)">
                    {{ rotuloAcao(l.acao) }}
                  </span>
                </td>
                <td class="px-6 py-3.5 text-gray-600 dark:text-gray-300">
                  {{ rotuloRecurso(l.recurso) }}
                  @if (l.recursoId) {
                    <span class="block max-w-[140px] truncate font-mono text-[10px] text-gray-400">{{ l.recursoId }}</span>
                  }
                </td>
                <td class="whitespace-nowrap px-6 py-3.5 font-mono text-[11px] text-gray-400">{{ l.ip || '—' }}</td>
                <td class="px-6 py-3.5 text-right">
                  <button type="button"
                          (click)="$event.stopPropagation(); abrirDetalheAudit(l)"
                          class="whitespace-nowrap rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-[11px] font-bold text-gray-600 transition-colors hover:border-emerald-400 hover:text-emerald-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:border-emerald-600 dark:hover:text-emerald-400">
                    Ver detalhes
                  </button>
                </td>
              </tr>
            } @empty {
              <tr>
                <td colspan="7" class="px-6 py-12 text-center text-gray-400">
                  {{ carregandoAudit() ? 'Carregando registros de auditoria…' : 'Nenhum evento encontrado para os filtros aplicados.' }}
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }

    <!-- MODAL DETALHES DO EVENTO DE AUDITORIA -->
    @if (logSelecionado(); as det) {
      <app-modal titulo="Detalhes do Evento de Auditoria"
                 [subtitulo]="'Registrado em ' + (det.createdAt | date: 'dd/MM/yyyy HH:mm:ss')"
                 largura="largo"
                 (fechar)="logSelecionado.set(null)">
        <div class="space-y-4">
          <div class="flex flex-wrap items-center gap-2">
            <span class="rounded-xl px-3 py-1 text-xs font-black" [class]="classeAcao(det.acao)">{{ rotuloAcao(det.acao) }}</span>
            <span class="rounded-lg bg-gray-100 px-2 py-1 font-mono text-[10px] text-gray-500 dark:bg-gray-800 dark:text-gray-400">{{ det.acao }}</span>
            <span class="rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-bold text-gray-600 dark:bg-gray-800 dark:text-gray-300">{{ rotuloEscopo(det.escopoAtor) }}</span>
            @if (det.impersonando) {
              <span class="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">Acesso Assistido (Impersonation)</span>
            }
          </div>

          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div class="rounded-2xl border border-gray-100 bg-gray-50/70 p-4 dark:border-gray-800 dark:bg-gray-800/40">
              <p class="label mb-1">Ator Responsável</p>
              <p class="text-sm font-bold text-gray-800 dark:text-white">{{ det.atorNome }}</p>
              @if (det.atorEmail) { <p class="text-xs text-gray-500 dark:text-gray-400">{{ det.atorEmail }}</p> }
              @if (det.atorId) { <p class="mt-1 font-mono text-[10px] text-gray-400">ID: {{ det.atorId }}</p> }
            </div>

            <div class="rounded-2xl border border-gray-100 bg-gray-50/70 p-4 dark:border-gray-800 dark:bg-gray-800/40">
              <p class="label mb-1">Contexto / Empresa</p>
              <p class="text-sm font-bold text-gray-800 dark:text-white">{{ det.empresaNome }}</p>
              <p class="mt-1 font-mono text-[10px] text-gray-400">{{ det.empresaId ? 'Tenant ID: ' + det.empresaId : 'Escopo Global Opten Solution' }}</p>
            </div>

            <div class="rounded-2xl border border-gray-100 bg-gray-50/70 p-4 dark:border-gray-800 dark:bg-gray-800/40">
              <p class="label mb-1">Recurso Afetado</p>
              <p class="text-sm font-bold text-gray-800 dark:text-white">{{ rotuloRecurso(det.recurso) }}</p>
              <p class="mt-1 font-mono text-[10px] text-gray-400">Recurso ID: {{ det.recursoId || '—' }}</p>
            </div>

            <div class="rounded-2xl border border-gray-100 bg-gray-50/70 p-4 dark:border-gray-800 dark:bg-gray-800/40">
              <p class="label mb-1">Origem & Rede</p>
              <p class="font-mono text-xs font-bold text-gray-800 dark:text-white">IP: {{ det.ip || 'Não informado' }}</p>
              <p class="mt-1 break-all text-[11px] text-gray-400">{{ det.userAgent || 'User-Agent não registrado' }}</p>
            </div>
          </div>

          <div class="rounded-2xl border border-gray-200 bg-gray-50/80 p-4 dark:border-gray-800 dark:bg-gray-900/60">
            <div class="mb-2.5 flex items-center justify-between gap-2">
              <p class="label mb-0">Payload / Detalhes Registrados</p>
              <button type="button" (click)="copiarDetalhesJson(det)"
                      class="rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-[11px] font-bold text-gray-600 transition-colors hover:border-emerald-400 hover:text-emerald-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300">
                {{ copiadoJson() ? 'Copiado!' : 'Copiar JSON' }}
              </button>
            </div>

            @if (chavesDetalhes(det).length) {
              <div class="mb-3 divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white text-xs dark:divide-gray-800 dark:border-gray-700 dark:bg-gray-950">
                @for (par of chavesDetalhes(det); track par.chave) {
                  <div class="flex flex-col gap-1 px-3.5 py-2 sm:flex-row sm:items-start sm:justify-between">
                    <span class="font-mono text-[11px] font-bold text-gray-500 dark:text-gray-400">{{ par.chave }}</span>
                    <span class="break-all font-mono text-[11px] text-gray-800 sm:max-w-[70%] sm:text-right dark:text-gray-200">{{ par.valor }}</span>
                  </div>
                }
              </div>
            }

            <pre class="max-h-56 overflow-auto rounded-xl bg-gray-900 p-3.5 font-mono text-[11px] leading-relaxed text-emerald-300">{{ formatarJson(det.detalhes) }}</pre>
          </div>

          <div class="flex items-center justify-between border-t border-gray-100 pt-3 text-[11px] text-gray-400 dark:border-gray-800">
            <span class="font-mono">Evento ID: {{ det.id }}</span>
            <button type="button" class="btn-dark py-2! text-xs" (click)="logSelecionado.set(null)">Fechar</button>
          </div>
        </div>
      </app-modal>
    }

    <!-- MODAL CRIAR / EDITAR EMPRESA -->
    @if (modalEmp()) {
      <app-modal [titulo]="editEmpId() ? 'Editar Empresa e Plano' : 'Cadastrar Nova Empresa'" (fechar)="modalEmp.set(false)">
        <form class="grid grid-cols-1 gap-4 sm:grid-cols-2" (ngSubmit)="salvarEmpresa()">
          <div class="sm:col-span-2"><label class="label" for="enf">Nome fantasia</label><input id="enf" class="input" name="enf" [(ngModel)]="fe.nomeFantasia" required /></div>
          <div><label class="label" for="ecnpj">CNPJ</label><input id="ecnpj" class="input" name="ecnpj" [(ngModel)]="fe.cnpj" /></div>
          <div>
            <label class="label" for="epl">Plano</label>
            <select id="epl" class="input" name="epl" [(ngModel)]="fe.plano"><option>Starter</option><option>Pro</option><option>Enterprise</option></select>
          </div>
          <div>
            <label class="label" for="est">Status</label>
            <select id="est" class="input" name="est" [(ngModel)]="fe.status"><option>ATIVA</option><option>TRIAL</option><option>SUSPENSA</option></select>
          </div>
          <div><label class="label" for="emv">Máx. veículos</label><input id="emv" class="input" type="number" min="1" name="emv" [(ngModel)]="fe.maxVeiculos" /></div>
          <div><label class="label" for="emu">Máx. usuários</label><input id="emu" class="input" type="number" min="1" name="emu" [(ngModel)]="fe.maxUsuarios" /></div>
          <div><label class="label" for="emr">Máx. rotas/mês</label><input id="emr" class="input" type="number" min="1" name="emr" [(ngModel)]="fe.maxRotasMes" /></div>

          @if (!editEmpId()) {
            <div class="border-t border-gray-100 pt-3 sm:col-span-2 dark:border-gray-800"><p class="label">Administrador inicial (opcional)</p></div>
            <div class="sm:col-span-2"><label class="label" for="ean">Nome</label><input id="ean" class="input" name="ean" [(ngModel)]="fe.adminNome" /></div>
            <div><label class="label" for="eae">E-mail</label><input id="eae" class="input" type="email" name="eae" [(ngModel)]="fe.adminEmail" /></div>
            <div><label class="label" for="eas">Senha</label><app-password-input inputId="eas" name="eas" [(valor)]="fe.adminSenha" autocomplete="new-password" /></div>
          }

          <div class="space-y-3 sm:col-span-2">
            <app-alerta [texto]="erroModal()" />
            <button class="btn-primary w-full justify-center" type="submit" [disabled]="salvando()">{{ salvando() ? 'Salvando…' : 'Salvar empresa' }}</button>
          </div>
        </form>
      </app-modal>
    }`,
})
export class AdminOpten implements OnDestroy {
  private api = inject(Api);
  private http = inject(HttpClient);
  private auth = inject(Auth);
  private route = inject(ActivatedRoute);
  private sub?: Subscription;

  aba = signal<AbaAdmin>('resumo');
  cabecalho = computed(() => CABECALHO_SECAO[this.aba()]);

  resumo = signal<AdminResumo | null>(null);
  empresas = signal<EmpresaResumo[]>([]);
  chamados = signal<ChamadoSuporte[]>([]);
  chamadoSel = signal<ChamadoSuporte | null>(null);
  cfg = signal<ConfiguracaoSistema | null>(null);

  logs = signal<AuditLogItem[]>([]);
  totalAudit = signal(0);
  acoesAudit = signal<string[]>([]);
  recursosAudit = signal<string[]>([]);
  carregandoAudit = signal(false);
  logSelecionado = signal<AuditLogItem | null>(null);
  copiadoJson = signal(false);

  filtroAudit = { q: '', acao: '', recurso: '', escopo: '', de: '', ate: '', somenteAssistido: false };

  erro = signal(''); aviso = signal(''); erroModal = signal('');
  salvando = signal(false);
  modalEmp = signal(false);
  editEmpId = signal<string | null>(null);
  respChamado = ''; notaInterna = false;

  fe: any = { nomeFantasia: '', cnpj: '', plano: 'Pro', status: 'ATIVA', maxVeiculos: 20, maxUsuarios: 15, maxRotasMes: 200, adminNome: '', adminEmail: '', adminSenha: '' };

  constructor() {
    this.sub = this.route.paramMap.subscribe((params) => {
      const secao = params.get('secao') as AbaAdmin | null;
      const destino: AbaAdmin = secao && ABAS_VALIDAS.has(secao) ? secao : 'resumo';
      this.mudarAba(destino);
    });
  }

  ngOnDestroy() {
    this.sub?.unsubscribe();
  }

  mudarAba(a: AbaAdmin) {
    this.aba.set(a);
    this.erro.set(''); this.aviso.set('');
    if (a === 'resumo') this.carregarResumo();
    if (a === 'empresas') this.carregarEmpresas();
    if (a === 'chamados') this.carregarChamados();
    if (a === 'configuracoes') this.carregarConfiguracoes();
    if (a === 'auditoria') this.carregarAuditoria();
  }

  carregarResumo() { this.api.get<AdminResumo>('admin/resumo').subscribe({ next: (r) => this.resumo.set(r), error: (e) => this.erro.set(mensagemErro(e)) }); }
  carregarEmpresas() { this.api.list<EmpresaResumo>('admin/empresas').subscribe({ next: (r) => this.empresas.set(r), error: (e) => this.erro.set(mensagemErro(e)) }); }
  carregarChamados() {
    this.api.list<ChamadoSuporte>('admin/chamados').subscribe({
      next: (r) => {
        this.chamados.set(r);
        const id = this.chamadoSel()?.id;
        this.chamadoSel.set(r.find((c) => c.id === id) ?? r[0] ?? null);
      },
      error: (e) => this.erro.set(mensagemErro(e)),
    });
  }
  carregarConfiguracoes() { this.api.get<ConfiguracaoSistema>('admin/configuracoes').subscribe({ next: (r) => this.cfg.set(r), error: (e) => this.erro.set(mensagemErro(e)) }); }

  temFiltroAuditAtivo() {
    const f = this.filtroAudit;
    return Boolean(f.q.trim() || f.acao || f.recurso || f.escopo || f.de || f.ate || f.somenteAssistido);
  }

  limparFiltrosAudit() {
    this.filtroAudit = { q: '', acao: '', recurso: '', escopo: '', de: '', ate: '', somenteAssistido: false };
    this.carregarAuditoria();
  }

  carregarAuditoria() {
    this.carregandoAudit.set(true);
    let params = new HttpParams().set('limite', '100');
    if (this.filtroAudit.q.trim()) params = params.set('q', this.filtroAudit.q.trim());
    if (this.filtroAudit.acao) params = params.set('acao', this.filtroAudit.acao);
    if (this.filtroAudit.recurso) params = params.set('recurso', this.filtroAudit.recurso);
    if (this.filtroAudit.escopo) params = params.set('escopo', this.filtroAudit.escopo);
    if (this.filtroAudit.de) params = params.set('de', this.filtroAudit.de);
    if (this.filtroAudit.ate) params = params.set('ate', this.filtroAudit.ate);
    if (this.filtroAudit.somenteAssistido) params = params.set('impersonando', 'true');

    this.http.get<AuditLogResposta>('/api/admin/auditoria', { params }).subscribe({
      next: (r) => {
        this.logs.set(r.itens ?? []);
        this.totalAudit.set(r.total ?? 0);
        this.acoesAudit.set(r.acoesDisponiveis ?? []);
        this.recursosAudit.set(r.recursosDisponiveis ?? []);
        this.carregandoAudit.set(false);
      },
      error: (e) => {
        this.erro.set(mensagemErro(e));
        this.carregandoAudit.set(false);
      },
    });
  }

  abrirDetalheAudit(log: AuditLogItem) {
    this.copiadoJson.set(false);
    this.logSelecionado.set(log);
  }

  alterarDataAudit(campo: 'de' | 'ate', valor: string) {
    this.filtroAudit[campo] = valor;
    this.carregarAuditoria();
  }

  rotuloAcao(acao: string) {
    if (ROTULOS_ACOES[acao]) return ROTULOS_ACOES[acao];
    return acao.toLowerCase().replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
  }

  rotuloRecurso(recurso: string) {
    return ROTULOS_RECURSOS[recurso] ?? recurso;
  }

  rotuloEscopo(escopo: string) {
    return ROTULOS_ESCOPOS[escopo] ?? escopo;
  }

  classeAcao(acao: string) {
    if (acao.includes('ASSISTIDO') || acao.includes('BLOQUE') || acao.includes('FALHA')) {
      return 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300';
    }
    if (acao.includes('REMOV') || acao.includes('DELET') || acao.includes('REVOG')) {
      return 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300';
    }
    if (acao.includes('ATUALIZAR') || acao.includes('CONFIG')) {
      return 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300';
    }
    return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300';
  }

  chavesDetalhes(log: AuditLogItem): { chave: string; valor: string }[] {
    if (!log.detalhes || typeof log.detalhes !== 'object') return [];
    return Object.entries(log.detalhes).map(([chave, val]) => ({
      chave,
      valor: typeof val === 'object' && val !== null ? JSON.stringify(val) : String(val ?? '—'),
    }));
  }

  formatarJson(obj: unknown) {
    try { return JSON.stringify(obj ?? {}, null, 2); } catch { return '{}'; }
  }

  copiarDetalhesJson(log: AuditLogItem) {
    const payload = JSON.stringify({
      id: log.id,
      createdAt: log.createdAt,
      acao: log.acao,
      empresa: log.empresaNome,
      ator: { nome: log.atorNome, email: log.atorEmail, escopo: log.escopoAtor },
      recurso: { tipo: log.recurso, id: log.recursoId },
      impersonando: log.impersonando,
      ip: log.ip,
      userAgent: log.userAgent,
      detalhes: log.detalhes,
    }, null, 2);
    navigator.clipboard?.writeText(payload);
    this.copiadoJson.set(true);
    setTimeout(() => this.copiadoJson.set(false), 2000);
  }

  abrirNovaEmpresa() {
    this.editEmpId.set(null);
    this.fe = { nomeFantasia: '', cnpj: '', plano: 'Pro', status: 'ATIVA', maxVeiculos: 20, maxUsuarios: 15, maxRotasMes: 200, adminNome: '', adminEmail: '', adminSenha: '' };
    this.erroModal.set(''); this.modalEmp.set(true);
  }

  abrirEditarEmpresa(e: EmpresaResumo) {
    this.editEmpId.set(e.id);
    this.fe = {
      nomeFantasia: e.nomeFantasia, cnpj: e.cnpj ?? '', plano: e.plano, status: e.status,
      maxVeiculos: e.limites.maxVeiculos, maxUsuarios: e.limites.maxUsuarios, maxRotasMes: e.limites.maxRotasMes,
    };
    this.erroModal.set(''); this.modalEmp.set(true);
  }

  salvarEmpresa() {
    this.salvando.set(true); this.erroModal.set('');
    const id = this.editEmpId();
    const corpo = {
      nomeFantasia: this.fe.nomeFantasia,
      cnpj: this.fe.cnpj,
      plano: this.fe.plano,
      status: this.fe.status,
      limites: { maxVeiculos: Number(this.fe.maxVeiculos), maxUsuarios: Number(this.fe.maxUsuarios), maxRotasMes: Number(this.fe.maxRotasMes) },
      ...(!id && this.fe.adminEmail ? { adminNome: this.fe.adminNome, adminEmail: this.fe.adminEmail, adminSenha: this.fe.adminSenha } : {}),
    };
    const req = id ? this.api.update('admin/empresas', id, corpo) : this.api.create('admin/empresas', corpo);
    req.subscribe({
      next: () => { this.modalEmp.set(false); this.salvando.set(false); this.carregarEmpresas(); },
      error: (e) => { this.erroModal.set(mensagemErro(e)); this.salvando.set(false); },
    });
  }

  acessoAssistido(e: EmpresaResumo) {
    this.auth.iniciarAcessoAssistido(e.id, `Suporte técnico em ${e.nomeFantasia}`).subscribe({
      error: (err) => this.erro.set(mensagemErro(err)),
    });
  }

  mudarStatusChamado(id: string, status: string) {
    this.api.update('admin/chamados', id, { status }).subscribe({ next: () => this.carregarChamados(), error: (e) => this.erro.set(mensagemErro(e)) });
  }

  responderChamado() {
    const ch = this.chamadoSel();
    if (!ch || !this.respChamado.trim()) return;
    this.salvando.set(true);
    this.api.create(`admin/chamados/${ch.id}/mensagens`, { texto: this.respChamado, interna: this.notaInterna }).subscribe({
      next: () => { this.respChamado = ''; this.notaInterna = false; this.salvando.set(false); this.carregarChamados(); },
      error: (e) => { this.erro.set(mensagemErro(e)); this.salvando.set(false); },
    });
  }

  salvarConfiguracoes() {
    const c = this.cfg();
    if (!c) return;
    this.salvando.set(true); this.erro.set(''); this.aviso.set('');
    this.http.patch<ConfiguracaoSistema>('/api/admin/configuracoes', c).subscribe({
      next: (att) => {
        this.cfg.set(att);
        this.auth.atualizarConfiguracaoSessao({
          timeoutInatividadeMin: att.seguranca.timeoutInatividadeMin,
          avisoInatividadeSeg: att.seguranca.avisoInatividadeSeg,
        });
        this.salvando.set(false);
        this.aviso.set(`Configurações globais salvas! Timeout de inatividade ativo: ${att.seguranca.timeoutInatividadeMin} min (aviso ${att.seguranca.avisoInatividadeSeg}s antes).`);
      },
      error: (e) => { this.erro.set(mensagemErro(e)); this.salvando.set(false); },
    });
  }
}
