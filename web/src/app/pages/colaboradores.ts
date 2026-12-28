import { DecimalPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, mensagemErro } from '../core/api';
import { Auth } from '../core/auth';
import { Colaborador, ResumoJornadaMensal, SemaforoOcupacao, TipoAusencia, Usuario } from '../core/models';
import { Alerta, ConfirmModal, DatePickerPtBr, Modal, PasswordInput } from '../shared/ui';

const FUNCOES = ['Ajudante', 'Técnico', 'Engenheiro', 'Estagiário'];
const HABILIDADES_SUGERIDAS = ['NR-10', 'NR-35', 'Inversor', 'Telhado', 'Vistoria', 'Alta Tensão', 'Manutenção Preventiva'];
const CATEGORIAS_CNH = ['', 'A', 'B', 'AB', 'C', 'D', 'E'];
const TIPOS_AUSENCIA: { id: TipoAusencia; rotulo: string }[] = [
  { id: 'FERIAS', rotulo: 'Férias' },
  { id: 'ATESTADO', rotulo: 'Atestado Médico' },
  { id: 'FOLGA', rotulo: 'Folga / Banco de Horas' },
  { id: 'TREINAMENTO', rotulo: 'Treinamento / Certificação' },
];
const PERFIS = [
  { id: 'TECNICO_CAMPO', rotulo: 'Técnico de Campo' },
  { id: 'GESTOR_OPERACOES', rotulo: 'Gestor de Operações' },
  { id: 'ADMIN_EMPRESA', rotulo: 'Admin da Empresa' },
  { id: 'FINANCEIRO_ESG', rotulo: 'Financeiro / ESG' },
];
const MESES_PT = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const pad = (h: number) => String(h).padStart(2, '0') + ':00';

type ModoAcesso = 'sem_login' | 'existente' | 'criar';
type SubAba = 'equipe' | 'jornada';

function periodoAtualIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

@Component({
  selector: 'app-colaboradores',
  imports: [FormsModule, DecimalPipe, Alerta, Modal, ConfirmModal, PasswordInput, DatePickerPtBr],
  template: `
    <div class="mb-5 flex flex-wrap items-center justify-between gap-4">
      <div>
        <h2 class="text-xl font-bold tracking-tight text-slate-900 dark:text-white">Colaboradores & Jornada</h2>
        <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Gerencie qualificações, CNH, ausências e o banco de horas com semáforo de ocupação.</p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        @if (aba() === 'jornada' && auth.temPermissao('colaboradores:gerenciar')) {
          <button class="btn-primary" type="button" (click)="abrirApontamento()">
            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
            Apontar Horas
          </button>
        }
        @if (aba() === 'equipe' && auth.temPermissao('colaboradores:gerenciar')) {
          <button class="btn-primary" type="button" (click)="abrir()">
            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
            Novo Colaborador
          </button>
        }
      </div>
    </div>

    <!-- Sub-abas -->
    <div class="mb-5 inline-flex rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
      <button type="button" (click)="trocarAba('equipe')"
              class="rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors"
              [class]="aba() === 'equipe' ? 'bg-slate-900 text-white dark:bg-emerald-600' : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'">
        Equipe & Qualificações ({{ itens().length }})
      </button>
      <button type="button" (click)="trocarAba('jornada')"
              class="rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors"
              [class]="aba() === 'jornada' ? 'bg-slate-900 text-white dark:bg-emerald-600' : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'">
        Banco de Horas & Ocupação
      </button>
    </div>

    <app-alerta [texto]="erro()" />

    <!-- ABA 1: EQUIPE & QUALIFICAÇÕES -->
    @if (aba() === 'equipe') {
      <!-- Faixa compacta de 4 micro-KPIs -->
      <div class="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div class="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900/90">
          <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400">Total na equipe</p>
          <p class="mt-1 text-xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">{{ itens().length }}</p>
          <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">Colaboradores ativos</p>
        </div>
        <div class="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900/90">
          <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400">Com acesso (login)</p>
          <p class="mt-1 text-xl font-bold tracking-tight tabular-nums text-emerald-600 dark:text-emerald-400">{{ totalComLogin() }}</p>
          <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">Contas vinculadas</p>
        </div>
        <div class="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900/90">
          <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400">Motoristas (CNH)</p>
          <p class="mt-1 text-xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">{{ totalMotoristas() }}</p>
          <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">Habilitados em rota</p>
        </div>
        <div class="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900/90">
          <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400">Carga semanal média</p>
          <p class="mt-1 text-xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">{{ cargaSemanalMedia() }}h</p>
          <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">Jornada padrão da equipe</p>
        </div>
      </div>

      <!-- Barra de busca e filtros -->
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div class="relative w-full max-w-xs">
          <svg class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
          <input type="text"
                 class="input py-2! pl-9! text-xs!"
                 [ngModel]="buscaEquipe()"
                 (ngModelChange)="buscaEquipe.set($event)"
                 placeholder="Buscar nome, função ou habilidade…" />
        </div>
        <div class="flex flex-wrap items-center gap-1.5">
          @for (op of filtrosEquipe; track op.id) {
            <button type="button" (click)="filtroEquipe.set(op.id)"
                    class="rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors"
                    [class]="filtroEquipe() === op.id
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-500 dark:bg-emerald-600'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'">
              {{ op.rotulo }}
            </button>
          }
        </div>
      </div>

      <div class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        @for (c of equipeFiltrada(); track c.id) {
          <div class="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/90 dark:hover:border-slate-700">
            <div>
              <div class="mb-3.5 flex items-start justify-between gap-2">
                <div class="flex items-center gap-3 min-w-0">
                  <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-sm font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                    {{ (c.nome || '?').charAt(0) }}
                  </div>
                  <div class="min-w-0">
                    <h3 class="truncate text-sm font-semibold text-slate-900 dark:text-white">{{ c.nome }}</h3>
                    <div class="mt-0.5 flex flex-wrap items-center gap-1.5">
                      <span class="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">{{ c.funcao }}</span>
                      @if (c.podeDirigir) {
                        <span class="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">
                          CNH {{ c.categoriaCnh || 'Ativa' }}
                        </span>
                      }
                    </div>
                  </div>
                </div>
                <div class="flex shrink-0 items-center gap-1">
                  @if (auth.temPermissao('colaboradores:gerenciar')) {
                    <button class="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white" type="button" [attr.aria-label]="'Editar ' + c.nome" (click)="editar(c)">
                      <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>
                    </button>
                    <button class="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400" type="button" [attr.aria-label]="'Remover ' + c.nome" (click)="pedirRemocao(c)">
                      <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6"/></svg>
                    </button>
                  }
                </div>
              </div>

              <div class="flex flex-wrap items-center gap-2">
                <span class="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  <span class="h-1.5 w-1.5 rounded-full" [class]="c.temLogin ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'"></span>
                  {{ c.temLogin ? 'Com login' : 'Sem login' }}
                </span>
                @if (c.email) { <span class="truncate text-[11px] text-slate-400">{{ c.email }}</span> }
              </div>

              @if (c.habilidades?.length) {
                <div class="mt-3 flex flex-wrap gap-1.5">
                  @for (hb of c.habilidades; track hb) {
                    <span class="rounded-md bg-slate-100 px-2 py-0.5 text-[10.5px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">{{ hb }}</span>
                  }
                </div>
              }
            </div>

            <div class="mt-4 space-y-1.5 border-t border-slate-100 pt-3.5 dark:border-slate-800">
              <div class="flex justify-between text-xs tabular-nums"><span class="text-slate-400">Jornada</span><span class="font-semibold text-slate-700 dark:text-slate-200">{{ hora(c.horaInicioExpediente) }}–{{ hora(c.horaFimExpediente) }} ({{ c.cargaSemanalHoras }}h/sem)</span></div>
              <div class="flex justify-between text-xs tabular-nums"><span class="text-slate-400">Custo / Meta</span><span class="font-semibold text-slate-700 dark:text-slate-200">R$ {{ (c.custoHora ?? 0) | number: '1.2-2' }}/h · alvo {{ c.metaUtilizacaoPct ?? 80 }}%</span></div>
              <div class="flex items-center justify-between pt-1.5">
                <span class="text-[11px] text-slate-400">Ausências: <strong class="tabular-nums text-slate-700 dark:text-slate-200">{{ c.ausencias?.length ?? 0 }}</strong></span>
                @if (auth.temPermissao('colaboradores:gerenciar')) {
                  <button type="button" (click)="abrirAusencias(c)"
                          class="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition-colors hover:border-slate-300 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    Gerenciar ausências
                  </button>
                }
              </div>
            </div>
          </div>
        } @empty {
          <div class="col-span-full rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-400 dark:border-slate-800 dark:bg-slate-900/90">
            {{ buscaEquipe() || filtroEquipe() !== 'TODOS' ? 'Nenhum colaborador encontrado com os filtros aplicados.' : 'Nenhum colaborador cadastrado.' }}
          </div>
        }
      </div>
    }

    <!-- ABA 2: BANCO DE HORAS & OCUPAÇÃO -->
    @if (aba() === 'jornada') {
      <div class="space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/90">
          <div class="flex items-center gap-2">
            <button type="button" (click)="navegarPeriodo(-1)" aria-label="Mês anterior"
                    class="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
              <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
            </button>
            <span class="min-w-[150px] text-center text-sm font-bold text-slate-900 dark:text-white">{{ rotuloPeriodo() }}</span>
            <button type="button" (click)="navegarPeriodo(1)" aria-label="Próximo mês"
                    class="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
              <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
            </button>
          </div>
          @if (resumoJornada(); as rj) {
            <span class="text-xs text-gray-400">{{ rj.diasUteisMes }} dias úteis no mês · Semáforo: <strong class="text-emerald-600">50–85% Saudável</strong> · <strong class="text-amber-500">85–100% Atenção</strong></span>
          }
        </div>

        @if (resumoJornada(); as rj) {
          <div class="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div class="card p-5">
              <p class="text-[10px] font-bold uppercase tracking-widest text-gray-400">Horas Contratadas</p>
              <p class="mt-1 text-2xl font-black text-gray-800 dark:text-white">{{ rj.totais.horasContratadasMes | number: '1.0-1' }}h</p>
              <p class="mt-0.5 text-[11px] text-gray-400">Descontando férias/ausências</p>
            </div>
            <div class="card p-5">
              <p class="text-[10px] font-bold uppercase tracking-widest text-gray-400">Horas Debitadas</p>
              <p class="mt-1 text-2xl font-black text-emerald-600 dark:text-emerald-400">{{ rj.totais.horasAlocadas | number: '1.0-1' }}h</p>
              <p class="mt-0.5 text-[11px] text-gray-400">Rota prevista + margem segurança</p>
            </div>
            <div class="card p-5">
              <p class="text-[10px] font-bold uppercase tracking-widest text-gray-400">Horas Realizadas</p>
              <p class="mt-1 text-2xl font-black text-blue-600 dark:text-blue-400">{{ rj.totais.horasRealizadas | number: '1.0-1' }}h</p>
              <p class="mt-0.5 text-[11px] text-gray-400">Confirmadas em campo</p>
            </div>
            <div class="card p-5">
              <p class="text-[10px] font-bold uppercase tracking-widest text-gray-400">Ocupação Média</p>
              <p class="mt-1 text-2xl font-black text-gray-800 dark:text-white">{{ rj.totais.ocupacaoMediaPct | number: '1.0-1' }}%</p>
              <p class="mt-0.5 text-[11px] text-gray-400">Rotatividade da equipe</p>
            </div>
          </div>

          <div class="space-y-4">
            @for (col of rj.colaboradores; track col.colaboradorId) {
              <div class="card p-5">
                <div class="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div class="flex flex-wrap items-center gap-2">
                      <h3 class="text-base font-black text-gray-800 dark:text-white">{{ col.nome }}</h3>
                      <span class="text-[10px] font-bold uppercase tracking-wider text-gray-400">{{ col.funcao }}</span>
                      <span class="badge" [class]="classeSemaforo(col.semaforo)">{{ rotuloSemaforo(col.semaforo) }}</span>
                    </div>
                    <p class="mt-1 text-xs text-gray-400">
                      {{ col.horasContratadasMes }}h contratadas
                      @if (col.diasAusente > 0) { · <span class="text-amber-600 dark:text-amber-400">{{ col.diasAusente }} dia(s) ausente</span> }
                      · Previsto {{ col.horasPrevistas }}h + Margem {{ col.horasMargem }}h · Saldo livre: <strong class="text-gray-700 dark:text-gray-200">{{ col.saldoDisponivel }}h</strong>
                    </p>
                  </div>
                  <div class="flex items-center gap-3">
                    <div class="text-right">
                      <p class="text-lg font-black text-gray-800 dark:text-white">{{ col.taxaOcupacaoPct | number: '1.0-1' }}%</p>
                      <p class="text-[10px] text-gray-400">meta {{ col.metaUtilizacaoPct }}%</p>
                    </div>
                    @if (auth.temPermissao('colaboradores:gerenciar')) {
                      <button type="button" (click)="abrirApontamento(col.colaboradorId)"
                              class="rounded-xl border border-gray-200 px-3 py-1.5 text-xs font-bold text-gray-600 hover:border-emerald-400 hover:text-emerald-600 dark:border-gray-700 dark:text-gray-300">
                        + Apontar
                      </button>
                    }
                  </div>
                </div>

                <!-- Barra de ocupação -->
                <div class="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
                  <div class="h-full rounded-full transition-all"
                       [class]="barraSemaforo(col.semaforo)"
                       [style.width.%]="col.taxaOcupacaoPct > 100 ? 100 : col.taxaOcupacaoPct"></div>
                </div>

                @if (col.registros.length) {
                  <div class="mt-4 divide-y divide-gray-100 rounded-2xl bg-gray-50/70 px-4 py-1 dark:divide-gray-800 dark:bg-gray-800/40">
                    @for (reg of col.registros; track reg.id) {
                      <div class="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                        <div class="flex flex-wrap items-center gap-2">
                          <span class="font-mono font-bold text-gray-700 dark:text-gray-200">{{ formatarDataBr(reg.data) }}</span>
                          <span class="rounded-md bg-white px-2 py-0.5 text-[10px] font-bold text-gray-500 dark:bg-gray-900 dark:text-gray-400">{{ reg.origem }}</span>
                          <span class="text-gray-500 dark:text-gray-400">
                            Debitado: <strong>{{ (reg.minutosDebitados / 60) | number: '1.1-1' }}h</strong>
                            ({{ reg.minutosRotaPrevisto }}m + {{ reg.minutosMargemPrevisto }}m margem)
                            @if (reg.minutosRealizados !== null) {
                              · Real: <strong class="text-blue-600 dark:text-blue-400">{{ (reg.minutosRealizados / 60) | number: '1.1-1' }}h</strong>
                            }
                          </span>
                          @if (reg.observacao) {
                            <span class="italic text-gray-400">— {{ reg.observacao }}</span>
                          }
                        </div>
                        @if (auth.temPermissao('colaboradores:gerenciar')) {
                          <button type="button" (click)="removerApontamento(reg.id)" class="text-[11px] font-bold text-red-400 hover:text-red-600">Excluir</button>
                        }
                      </div>
                    }
                  </div>
                }
              </div>
            } @empty {
              <div class="card p-8 text-center text-sm text-gray-400">Nenhum colaborador ativo encontrado.</div>
            }
          </div>
        } @else {
          <div class="card p-8 text-center text-sm text-gray-400">Carregando banco de horas…</div>
        }
      </div>
    }

    <!-- MODAL CRIAR / EDITAR COLABORADOR -->
    @if (aberto()) {
      <app-modal [titulo]="editandoId() ? 'Editar Colaborador' : 'Novo Colaborador'"
                 subtitulo="Defina função, qualificações, CNH, jornada e acesso ao sistema."
                 largura="largo"
                 (fechar)="aberto.set(false)">
        <form class="space-y-4" (ngSubmit)="salvar()">
          @if (auth.temPermissao('usuarios:gerenciar') || auth.temPermissao('usuarios:ver')) {
            <div class="rounded-2xl border border-gray-100 bg-gray-50/70 p-3.5 dark:border-gray-800 dark:bg-gray-800/40">
              <p class="label mb-2">Acesso ao Sistema (Login)</p>
              <div class="grid grid-cols-1 gap-2" [class]="auth.temPermissao('usuarios:gerenciar') && !jaTemLogin() ? 'sm:grid-cols-3' : 'sm:grid-cols-2'">
                <button type="button" (click)="mudarModoAcesso('sem_login')"
                        class="rounded-xl border px-2.5 py-2 text-[11px] font-bold transition-colors"
                        [class]="modoAcesso() === 'sem_login' ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' : 'border-gray-200 bg-white text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300'">
                  Sem login
                </button>
                <button type="button" (click)="mudarModoAcesso('existente')"
                        [disabled]="!usuariosDisponiveis().length"
                        class="rounded-xl border px-2.5 py-2 text-[11px] font-bold transition-colors disabled:opacity-45"
                        [class]="modoAcesso() === 'existente' ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' : 'border-gray-200 bg-white text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300'">
                  Usuário existente ({{ usuariosDisponiveis().length }})
                </button>
                @if (auth.temPermissao('usuarios:gerenciar') && !jaTemLogin()) {
                  <button type="button" (click)="mudarModoAcesso('criar')"
                          class="rounded-xl border px-2.5 py-2 text-[11px] font-bold transition-colors"
                          [class]="modoAcesso() === 'criar' ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' : 'border-gray-200 bg-white text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300'">
                    + Criar acesso agora
                  </button>
                }
              </div>

              @if (modoAcesso() === 'existente') {
                <div class="mt-3">
                  <label class="label" for="usrBusca">Pesquisar usuário sem vínculo</label>
                  @if (usuarioSelecionado(); as sel) {
                    <div class="flex items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50/70 px-3.5 py-2.5 dark:border-emerald-800 dark:bg-emerald-950/40">
                      <div class="flex min-w-0 items-center gap-2.5">
                        <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-xs font-black text-white">
                          {{ (sel.nome || '?').charAt(0).toUpperCase() }}
                        </div>
                        <div class="min-w-0">
                          <p class="truncate text-xs font-bold text-gray-800 dark:text-white">{{ sel.nome }}</p>
                          <p class="truncate text-[11px] text-emerald-700 dark:text-emerald-300">{{ sel.email }} · {{ rotuloPerfil(sel.perfil) }}</p>
                        </div>
                      </div>
                      <button type="button" (click)="limparUsuarioSelecionado()"
                              class="shrink-0 rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-bold text-gray-600 hover:border-red-300 hover:text-red-500 dark:border-emerald-800 dark:bg-gray-900 dark:text-gray-300">
                        Trocar
                      </button>
                    </div>
                  } @else {
                    <div class="relative">
                      <svg class="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>
                      <input id="usrBusca" type="text" autocomplete="off" class="input pl-10!" name="usrBusca"
                             [ngModel]="buscaUsr()" (ngModelChange)="aoDigitarBuscaUsr($event)"
                             (focus)="abrirDropdownUsr()" (blur)="fecharDropdownUsr()" (keydown)="aoTeclarBuscaUsr($event)"
                             placeholder="Digite o nome ou e-mail do usuário…" />
                      @if (dropdownUsrAberto()) {
                        <ul role="listbox" class="absolute left-0 right-0 z-30 mt-1.5 max-h-48 overflow-y-auto rounded-2xl border border-gray-200 bg-white p-1.5 shadow-xl dark:border-gray-700 dark:bg-gray-900">
                          @for (u of usuariosDisponiveisFiltrados(); track u.id; let idx = $index) {
                            <li>
                              <button type="button" (mousedown)="$event.preventDefault(); selecionarUsuario(u)" (mouseenter)="indiceUsrAtivo.set(idx)"
                                      class="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors"
                                      [class]="indiceUsrAtivo() === idx ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200' : 'text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800'">
                                <div class="min-w-0">
                                  <p class="truncate text-xs font-bold">{{ u.nome }}</p>
                                  <p class="truncate text-[10px] text-gray-400">{{ u.email }}</p>
                                </div>
                                <span class="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-bold text-gray-500 dark:bg-gray-800 dark:text-gray-400">{{ rotuloPerfil(u.perfil) }}</span>
                              </button>
                            </li>
                          } @empty {
                            <li class="px-3 py-4 text-center text-xs text-gray-400">Nenhum usuário sem vínculo encontrado.</li>
                          }
                        </ul>
                      }
                    </div>
                  }
                </div>
              }

              @if (modoAcesso() === 'criar') {
                <div class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div class="sm:col-span-2">
                    <label class="label" for="acEmail">E-mail de acesso</label>
                    <input id="acEmail" class="input" type="email" name="acEmail" [(ngModel)]="f.acessoEmail" required placeholder="colaborador@empresa.com.br" />
                  </div>
                  <div>
                    <label class="label" for="acSenha">Senha inicial</label>
                    <app-password-input inputId="acSenha" name="acSenha" [(valor)]="f.acessoSenha" [required]="true" [minlength]="6" placeholder="Mín. 6 chars + número" autocomplete="new-password" />
                  </div>
                  <div>
                    <label class="label" for="acPerfil">Perfil de acesso</label>
                    <select id="acPerfil" class="input" name="acPerfil" [(ngModel)]="f.acessoPerfil">
                      @for (p of perfis; track p.id) { <option [value]="p.id">{{ p.rotulo }}</option> }
                    </select>
                  </div>
                </div>
              }
            </div>
          }

          <div>
            <label class="label" for="nomeCol">Nome completo</label>
            <input id="nomeCol" class="input" name="nomeCol" [(ngModel)]="f.nome" required placeholder="Ex.: Marcos Silva" />
          </div>

          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div><label class="label" for="fn">Função</label><select id="fn" class="input" name="fn" [(ngModel)]="f.funcao">@for (x of funcoes; track x) { <option>{{ x }}</option> }</select></div>
            <div><label class="label" for="hi">Início do expediente (h)</label><input id="hi" class="input" type="number" min="0" max="23" name="hi" [(ngModel)]="f.horaInicioExpediente" required /></div>
            <div><label class="label" for="custoH">Custo/hora (R$)</label><input id="custoH" class="input" type="number" min="0" step="0.5" name="custoH" [(ngModel)]="f.custoHora" /></div>
            <div><label class="label" for="metaU">Meta de utilização (%)</label><input id="metaU" class="input" type="number" min="20" max="100" name="metaU" [(ngModel)]="f.metaUtilizacaoPct" /></div>
          </div>

          <!-- Motorista / CNH -->
          <div class="grid grid-cols-1 items-center gap-3 rounded-2xl border border-gray-100 bg-gray-50/70 p-3.5 sm:grid-cols-2 dark:border-gray-800 dark:bg-gray-800/40">
            <label class="flex cursor-pointer items-center gap-2.5 text-xs font-bold text-gray-700 dark:text-gray-200">
              <input type="checkbox" name="podeDir" [(ngModel)]="f.podeDirigir" class="h-4 w-4 rounded accent-emerald-500" />
              Habilitado para conduzir veículo da frota
            </label>
            <div>
              <label class="label" for="cnhCat">Categoria CNH</label>
              <select id="cnhCat" class="input" name="cnhCat" [(ngModel)]="f.categoriaCnh" [disabled]="!f.podeDirigir">
                @for (cat of categoriasCnh; track cat) { <option [value]="cat">{{ cat || 'Não informada' }}</option> }
              </select>
            </div>
          </div>

          <!-- Habilidades / Certificações -->
          <div>
            <p class="label mb-1.5">Habilidades & Certificações</p>
            <div class="flex flex-wrap gap-1.5">
              @for (hb of habilidadesSugeridas; track hb) {
                <button type="button" (click)="alternarHabilidade(hb)"
                        class="rounded-xl border px-2.5 py-1 text-[11px] font-bold transition-colors"
                        [class]="f.habilidades.includes(hb) ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' : 'border-gray-200 bg-white text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400'">
                  {{ f.habilidades.includes(hb) ? '✓ ' : '+ ' }}{{ hb }}
                </button>
              }
              @for (hb of habilidadesExtras(); track hb) {
                <button type="button" (click)="alternarHabilidade(hb)"
                        class="rounded-xl border border-emerald-500 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
                  ✓ {{ hb }} ×
                </button>
              }
            </div>
            <div class="mt-2 flex gap-2">
              <input class="input py-1.5! text-xs" name="novaSkillCol" [(ngModel)]="novaHabilidade"
                     (keydown.enter)="$event.preventDefault(); adicionarHabilidadeCustom()"
                     placeholder="Adicionar certificação (ex.: NR-12, Elétrica)…" />
              <button type="button" (click)="adicionarHabilidadeCustom()"
                      class="shrink-0 rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-xs font-bold text-gray-600 hover:border-emerald-400 hover:text-emerald-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300">
                Adicionar
              </button>
            </div>
          </div>

          <app-alerta [texto]="erroModal()" />
          <button class="btn-primary w-full justify-center" type="submit" [disabled]="salvando()">
            {{ salvando() ? 'Salvando…' : (modoAcesso() === 'criar' ? 'Salvar colaborador e criar acesso' : (editandoId() ? 'Atualizar colaborador' : 'Salvar colaborador')) }}
          </button>
        </form>
      </app-modal>
    }

    <!-- MODAL AUSÊNCIAS -->
    @if (colabAusencias(); as ca) {
      <app-modal [titulo]="'Ausências — ' + ca.nome"
                 subtitulo="Férias, atestados e folgas são descontados automaticamente das horas disponíveis no mês."
                 (fechar)="colabAusencias.set(null)">
        <div class="space-y-4">
          <form class="space-y-3 rounded-2xl border border-gray-100 bg-gray-50/70 p-4 dark:border-gray-800 dark:bg-gray-800/40" (ngSubmit)="salvarAusencia()">
            <div>
              <label class="label" for="ausTipo">Tipo</label>
              <select id="ausTipo" class="input" name="ausTipo" [(ngModel)]="fAus.tipo">
                @for (t of tiposAusencia; track t.id) { <option [value]="t.id">{{ t.rotulo }}</option> }
              </select>
            </div>
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label class="label" for="ausIni">Data início</label>
                <app-date-picker inputId="ausIni" [(valor)]="fAus.dataInicio" placeholder="dd/mm/aaaa" />
              </div>
              <div>
                <label class="label" for="ausFim">Data fim</label>
                <app-date-picker inputId="ausFim" [(valor)]="fAus.dataFim" placeholder="dd/mm/aaaa" />
              </div>
            </div>
            <div>
              <label class="label" for="ausMot">Observação (opcional)</label>
              <input id="ausMot" class="input" name="ausMot" [(ngModel)]="fAus.motivo" placeholder="Ex.: Férias programadas" />
            </div>
            <app-alerta [texto]="erroAusencia()" />
            <button class="btn-primary w-full justify-center" type="submit" [disabled]="salvandoAusencia()">
              {{ salvandoAusencia() ? 'Registrando…' : '+ Registrar Ausência' }}
            </button>
          </form>

          <div class="space-y-2">
            <p class="label">Ausências cadastradas</p>
            @for (a of ca.ausencias ?? []; track a.id) {
              <div class="flex items-center justify-between gap-3 rounded-xl border border-gray-100 bg-white px-3.5 py-2.5 text-xs dark:border-gray-800 dark:bg-gray-900">
                <div>
                  <span class="font-bold text-gray-800 dark:text-white">{{ rotuloAusencia(a.tipo) }}</span>
                  <span class="ml-2 font-mono text-[11px] text-gray-500">{{ formatarDataBr(a.dataInicio) }} → {{ formatarDataBr(a.dataFim) }}</span>
                  @if (a.motivo) { <p class="text-[11px] text-gray-400">{{ a.motivo }}</p> }
                </div>
                <button type="button" (click)="removerAusencia(ca.id, a.id)" class="text-[11px] font-bold text-red-400 hover:text-red-600">Remover</button>
              </div>
            } @empty {
              <p class="py-3 text-center text-xs text-gray-400">Nenhuma ausência registrada.</p>
            }
          </div>
        </div>
      </app-modal>
    }

    <!-- MODAL APONTAR HORAS -->
    @if (apontamentoAberto()) {
      <app-modal titulo="Apontar Horas de Jornada"
                 subtitulo="Registre horas previstas, margem de imprevistos (15% padrão) e horas efetivamente realizadas."
                 (fechar)="apontamentoAberto.set(false)">
        <form class="space-y-4" (ngSubmit)="salvarApontamento()">
          <div>
            <label class="label" for="apColab">Colaborador</label>
            <select id="apColab" class="input" name="apColab" [(ngModel)]="fAp.colaboradorId" required>
              @for (c of itens(); track c.id) { <option [value]="c.id">{{ c.nome }} ({{ c.funcao }})</option> }
            </select>
          </div>
          <div>
            <label class="label" for="apData">Data</label>
            <app-date-picker inputId="apData" [(valor)]="fAp.data" placeholder="dd/mm/aaaa" />
          </div>
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label class="label" for="apPrev">Rota prevista (min)</label>
              <input id="apPrev" class="input" type="number" min="0" name="apPrev" [(ngModel)]="fAp.minutosRotaPrevisto" (ngModelChange)="recalcularMargem($event)" required />
            </div>
            <div>
              <label class="label" for="apMarg">Margem (min)</label>
              <input id="apMarg" class="input" type="number" min="0" name="apMarg" [(ngModel)]="fAp.minutosMargemPrevisto" required />
            </div>
            <div>
              <label class="label" for="apReal">Realizado (min)</label>
              <input id="apReal" class="input" type="number" min="0" name="apReal" [(ngModel)]="fAp.minutosRealizados" placeholder="Opcional" />
            </div>
          </div>
          <div>
            <label class="label" for="apObs">Observação</label>
            <input id="apObs" class="input" name="apObs" [(ngModel)]="fAp.observacao" placeholder="Ex.: Rota Zona Norte / atendimento emergencial" />
          </div>
          <app-alerta [texto]="erroApontamento()" />
          <button class="btn-primary w-full justify-center" type="submit" [disabled]="salvandoApontamento()">
            {{ salvandoApontamento() ? 'Salvando…' : 'Registrar apontamento' }}
          </button>
        </form>
      </app-modal>
    }

    @if (alvoRemocao(); as c) {
      <app-confirmar titulo="Remover colaborador"
                     [mensagem]="'Remover ' + c.nome + ' da equipe? Se houver usuário vinculado, o acesso dele é mantido.'"
                     [carregando]="removendo()"
                     (cancelar)="alvoRemocao.set(null)"
                     (confirmar)="confirmarRemocao()" />
    }
  `,
})
export class Colaboradores {
  private api = inject(Api);
  private http = inject(HttpClient);
  auth = inject(Auth);

  funcoes = FUNCOES;
  habilidadesSugeridas = HABILIDADES_SUGERIDAS;
  categoriasCnh = CATEGORIAS_CNH;
  tiposAusencia = TIPOS_AUSENCIA;
  perfis = PERFIS;
  hora = pad;

  aba = signal<SubAba>('equipe');
  periodo = signal(periodoAtualIso());
  resumoJornada = signal<ResumoJornadaMensal | null>(null);

  itens = signal<Colaborador[]>([]);
  usuarios = signal<Usuario[]>([]);
  erro = signal('');
  erroModal = signal('');
  aberto = signal(false);
  salvando = signal(false);
  editandoId = signal<string | null>(null);
  jaTemLogin = signal(false);
  modoAcesso = signal<ModoAcesso>('sem_login');
  buscaUsr = signal('');
  dropdownUsrAberto = signal(false);
  indiceUsrAtivo = signal(0);
  usuarioSelecionado = signal<Usuario | null>(null);
  alvoRemocao = signal<Colaborador | null>(null);
  removendo = signal(false);
  novaHabilidade = '';

  // Ausências
  colabAusencias = signal<Colaborador | null>(null);
  erroAusencia = signal('');
  salvandoAusencia = signal(false);
  fAus = { tipo: 'FERIAS' as TipoAusencia, dataInicio: '', dataFim: '', motivo: '' };

  // Apontamento de horas
  apontamentoAberto = signal(false);
  erroApontamento = signal('');
  salvandoApontamento = signal(false);
  fAp: { colaboradorId: string; data: string; minutosRotaPrevisto: number; minutosMargemPrevisto: number; minutosRealizados: number | null; observacao: string } = {
    colaboradorId: '', data: new Date().toISOString().slice(0, 10), minutosRotaPrevisto: 240, minutosMargemPrevisto: 36, minutosRealizados: null, observacao: '',
  };

  f: any = { habilidades: [] };

  buscaEquipe = signal('');
  filtroEquipe = signal<'TODOS' | 'LOGIN' | 'SEM_LOGIN' | 'CNH'>('TODOS');
  readonly filtrosEquipe: { id: 'TODOS' | 'LOGIN' | 'SEM_LOGIN' | 'CNH'; rotulo: string }[] = [
    { id: 'TODOS', rotulo: 'Todos' },
    { id: 'LOGIN', rotulo: 'Com login' },
    { id: 'SEM_LOGIN', rotulo: 'Sem login' },
    { id: 'CNH', rotulo: 'Motoristas (CNH)' },
  ];

  totalComLogin = computed(() => this.itens().filter((c) => c.temLogin).length);
  totalMotoristas = computed(() => this.itens().filter((c) => c.podeDirigir).length);
  cargaSemanalMedia = computed(() => {
    const arr = this.itens();
    return arr.length ? Math.round(arr.reduce((s, c) => s + (c.cargaSemanalHoras || 0), 0) / arr.length) : 0;
  });

  equipeFiltrada = computed(() => {
    const q = this.buscaEquipe().trim().toLowerCase();
    const flt = this.filtroEquipe();
    return this.itens().filter((c) => {
      if (flt === 'LOGIN' && !c.temLogin) return false;
      if (flt === 'SEM_LOGIN' && c.temLogin) return false;
      if (flt === 'CNH' && !c.podeDirigir) return false;
      if (!q) return true;
      const hbs = (c.habilidades ?? []).join(' ');
      return `${c.nome} ${c.funcao} ${c.email ?? ''} ${hbs}`.toLowerCase().includes(q);
    });
  });

  rotuloPeriodo = computed(() => {
    const [ano, mes] = this.periodo().split('-').map(Number);
    return `${MESES_PT[(mes || 1) - 1]} / ${ano}`;
  });

  usuariosDisponiveis = computed(() => {
    const editId = this.editandoId();
    const usados = new Set(this.itens().filter((c) => c.id !== editId && c.user_id).map((c) => c.user_id));
    return this.usuarios().filter((u) => !usados.has(u.id) && (!u.colaborador || u.colaborador.id === editId));
  });

  usuariosDisponiveisFiltrados = computed(() => {
    const q = this.buscaUsr().trim().toLowerCase();
    const lista = this.usuariosDisponiveis();
    if (!q) return lista;
    return lista.filter((u) =>
      u.nome.toLowerCase().includes(q)
      || u.email.toLowerCase().includes(q)
      || this.rotuloPerfil(u.perfil).toLowerCase().includes(q),
    );
  });

  rotuloPerfil(id: string) { return PERFIS.find((p) => p.id === id)?.rotulo ?? id; }
  rotuloAusencia(t: TipoAusencia) { return TIPOS_AUSENCIA.find((x) => x.id === t)?.rotulo ?? t; }
  formatarDataBr(iso: string) { const [y, m, d] = (iso || '').split('-'); return y && m && d ? `${d}/${m}/${y}` : iso; }

  rotuloSemaforo(s: SemaforoOcupacao) {
    switch (s) {
      case 'HORA_EXTRA': return 'Hora Extra (>100%)';
      case 'ATENCAO': return 'Atenção (85–100%)';
      case 'SAUDAVEL': return 'Saudável (50–85%)';
      default: return 'Ocioso (<50%)';
    }
  }

  classeSemaforo(s: SemaforoOcupacao) {
    switch (s) {
      case 'HORA_EXTRA': return 'bg-red-50 text-red-700 dark:bg-red-900/40 dark:text-red-300';
      case 'ATENCAO': return 'bg-amber-50 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300';
      case 'SAUDAVEL': return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300';
      default: return 'bg-blue-50 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300';
    }
  }

  barraSemaforo(s: SemaforoOcupacao) {
    switch (s) {
      case 'HORA_EXTRA': return 'bg-red-500';
      case 'ATENCAO': return 'bg-amber-500';
      case 'SAUDAVEL': return 'bg-emerald-500';
      default: return 'bg-blue-400';
    }
  }

  constructor() { this.carregar(); }

  carregar() {
    this.api.list<Colaborador>('colaboradores').subscribe({
      next: (r) => {
        this.itens.set(r);
        const abertoAus = this.colabAusencias();
        if (abertoAus) {
          const atualizado = r.find((x) => x.id === abertoAus.id) ?? null;
          this.colabAusencias.set(atualizado);
        }
      },
      error: (e) => this.erro.set(mensagemErro(e)),
    });
    if (this.auth.temPermissao('usuarios:ver')) {
      this.api.list<Usuario>('usuarios').subscribe({ next: (r) => this.usuarios.set(r), error: () => {} });
    }
    if (this.aba() === 'jornada') this.carregarJornada();
  }

  trocarAba(nova: SubAba) {
    this.aba.set(nova);
    if (nova === 'jornada') this.carregarJornada();
  }

  navegarPeriodo(deltaMes: number) {
    const [ano, mes] = this.periodo().split('-').map(Number);
    const d = new Date(Date.UTC(ano, mes - 1 + deltaMes, 1));
    this.periodo.set(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
    this.carregarJornada();
  }

  carregarJornada() {
    this.http.get<ResumoJornadaMensal>(`/api/colaboradores/jornada/resumo?periodo=${this.periodo()}`).subscribe({
      next: (r) => this.resumoJornada.set(r),
      error: (e) => this.erro.set(mensagemErro(e)),
    });
  }

  habilidadesExtras(): string[] {
    return (this.f.habilidades ?? []).filter((h: string) => !HABILIDADES_SUGERIDAS.includes(h));
  }

  alternarHabilidade(hb: string) {
    const lista: string[] = this.f.habilidades ?? [];
    const idx = lista.indexOf(hb);
    if (idx >= 0) lista.splice(idx, 1);
    else lista.push(hb);
    this.f.habilidades = lista;
  }

  adicionarHabilidadeCustom() {
    const limpa = this.novaHabilidade.trim();
    if (!limpa) return;
    if (!this.f.habilidades.includes(limpa)) this.f.habilidades.push(limpa);
    this.novaHabilidade = '';
  }

  abrir() {
    this.editandoId.set(null);
    this.jaTemLogin.set(false);
    this.limparEstadoAutocompleteUsr();
    this.modoAcesso.set('sem_login');
    this.novaHabilidade = '';
    this.f = {
      nome: '', user_id: '', funcao: 'Técnico', horaInicioExpediente: 8,
      podeDirigir: false, categoriaCnh: '', custoHora: 0, metaUtilizacaoPct: 80, habilidades: [] as string[],
      acessoEmail: '', acessoSenha: '', acessoPerfil: 'TECNICO_CAMPO',
    };
    this.erroModal.set('');
    this.aberto.set(true);
  }

  editar(c: Colaborador) {
    this.editandoId.set(c.id);
    this.jaTemLogin.set(c.temLogin);
    this.limparEstadoAutocompleteUsr();
    this.modoAcesso.set(c.temLogin ? 'existente' : 'sem_login');
    this.novaHabilidade = '';
    if (c.user_id) {
      this.usuarioSelecionado.set(this.usuarios().find((u) => u.id === c.user_id) ?? null);
    }
    this.f = {
      nome: c.nome ?? '',
      user_id: c.user_id ?? '',
      funcao: c.funcao,
      horaInicioExpediente: c.horaInicioExpediente,
      podeDirigir: Boolean(c.podeDirigir),
      categoriaCnh: c.categoriaCnh ?? '',
      custoHora: c.custoHora ?? 0,
      metaUtilizacaoPct: c.metaUtilizacaoPct ?? 80,
      habilidades: [...(c.habilidades ?? [])],
      acessoEmail: '', acessoSenha: '', acessoPerfil: 'TECNICO_CAMPO',
    };
    this.erroModal.set('');
    this.aberto.set(true);
  }

  private limparEstadoAutocompleteUsr() {
    this.buscaUsr.set('');
    this.dropdownUsrAberto.set(false);
    this.indiceUsrAtivo.set(0);
    this.usuarioSelecionado.set(null);
  }

  mudarModoAcesso(m: ModoAcesso) {
    this.modoAcesso.set(m);
    if (m === 'existente') {
      if (!this.usuarioSelecionado()) {
        this.buscaUsr.set('');
        this.indiceUsrAtivo.set(0);
        this.dropdownUsrAberto.set(true);
      }
    } else {
      this.f.user_id = '';
      this.limparEstadoAutocompleteUsr();
    }
  }

  abrirDropdownUsr() { this.indiceUsrAtivo.set(0); this.dropdownUsrAberto.set(true); }
  fecharDropdownUsr() { this.dropdownUsrAberto.set(false); }
  aoDigitarBuscaUsr(valor: string) { this.buscaUsr.set(valor); this.indiceUsrAtivo.set(0); this.dropdownUsrAberto.set(true); }

  selecionarUsuario(u: Usuario) {
    this.usuarioSelecionado.set(u);
    this.f.user_id = u.id;
    if (u.nome) this.f.nome = u.nome;
    this.buscaUsr.set(u.nome);
    this.dropdownUsrAberto.set(false);
    this.erroModal.set('');
  }

  limparUsuarioSelecionado() {
    this.usuarioSelecionado.set(null);
    this.f.user_id = '';
    this.buscaUsr.set('');
    this.indiceUsrAtivo.set(0);
    this.dropdownUsrAberto.set(true);
  }

  aoTeclarBuscaUsr(ev: KeyboardEvent) {
    const lista = this.usuariosDisponiveisFiltrados();
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      this.dropdownUsrAberto.set(true);
      if (lista.length) this.indiceUsrAtivo.set((this.indiceUsrAtivo() + 1) % lista.length);
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      this.dropdownUsrAberto.set(true);
      if (lista.length) this.indiceUsrAtivo.set((this.indiceUsrAtivo() - 1 + lista.length) % lista.length);
    } else if (ev.key === 'Enter' && this.dropdownUsrAberto()) {
      ev.preventDefault();
      const escolhido = lista[this.indiceUsrAtivo()];
      if (escolhido) this.selecionarUsuario(escolhido);
    } else if (ev.key === 'Escape') {
      this.dropdownUsrAberto.set(false);
    }
  }

  salvar() {
    if (this.modoAcesso() === 'existente' && !this.f.user_id) {
      this.erroModal.set('Pesquise e selecione um usuário sem vínculo na lista.');
      return;
    }
    this.salvando.set(true);
    this.erroModal.set('');
    const id = this.editandoId();
    const corpo: any = {
      nome: this.f.nome,
      funcao: this.f.funcao,
      horaInicioExpediente: Number(this.f.horaInicioExpediente),
      podeDirigir: Boolean(this.f.podeDirigir),
      categoriaCnh: this.f.podeDirigir ? this.f.categoriaCnh : '',
      custoHora: Number(this.f.custoHora ?? 0),
      metaUtilizacaoPct: Number(this.f.metaUtilizacaoPct ?? 80),
      habilidades: this.f.habilidades ?? [],
    };

    if (this.modoAcesso() === 'sem_login') corpo.user_id = null;
    else if (this.modoAcesso() === 'existente') corpo.user_id = this.f.user_id || null;
    else if (this.modoAcesso() === 'criar') {
      corpo.criarUsuario = { email: this.f.acessoEmail, senha: this.f.acessoSenha, perfil: this.f.acessoPerfil };
    }

    const req = id ? this.api.update('colaboradores', id, corpo) : this.api.create('colaboradores', corpo);
    req.subscribe({
      next: () => { this.aberto.set(false); this.salvando.set(false); this.carregar(); },
      error: (e) => { this.erroModal.set(mensagemErro(e)); this.salvando.set(false); },
    });
  }

  // Ausências
  abrirAusencias(c: Colaborador) {
    this.colabAusencias.set(c);
    this.erroAusencia.set('');
    const hoje = new Date().toISOString().slice(0, 10);
    this.fAus = { tipo: 'FERIAS', dataInicio: hoje, dataFim: hoje, motivo: '' };
  }

  salvarAusencia() {
    const c = this.colabAusencias();
    if (!c) return;
    if (!this.fAus.dataInicio || !this.fAus.dataFim) {
      this.erroAusencia.set('Informe a data de início e a data final.');
      return;
    }
    this.salvandoAusencia.set(true);
    this.erroAusencia.set('');
    this.http.post(`/api/colaboradores/${c.id}/ausencias`, this.fAus).subscribe({
      next: () => { this.salvandoAusencia.set(false); this.fAus.motivo = ''; this.carregar(); },
      error: (e) => { this.erroAusencia.set(mensagemErro(e)); this.salvandoAusencia.set(false); },
    });
  }

  removerAusencia(colaboradorId: string, ausenciaId: string) {
    this.http.delete(`/api/colaboradores/${colaboradorId}/ausencias/${ausenciaId}`).subscribe({
      next: () => this.carregar(),
      error: (e) => this.erroAusencia.set(mensagemErro(e)),
    });
  }

  // Apontamento de horas
  abrirApontamento(colaboradorId?: string) {
    this.erroApontamento.set('');
    this.fAp = {
      colaboradorId: colaboradorId || this.itens()[0]?.id || '',
      data: new Date().toISOString().slice(0, 10),
      minutosRotaPrevisto: 240,
      minutosMargemPrevisto: 36,
      minutosRealizados: null,
      observacao: '',
    };
    this.apontamentoAberto.set(true);
  }

  recalcularMargem(minPrevisto: number) {
    const n = Number(minPrevisto);
    if (!Number.isNaN(n) && n >= 0) this.fAp.minutosMargemPrevisto = Math.round(n * 0.15);
  }

  salvarApontamento() {
    if (!this.fAp.colaboradorId) { this.erroApontamento.set('Selecione um colaborador.'); return; }
    this.salvandoApontamento.set(true);
    this.erroApontamento.set('');
    const corpo: Record<string, unknown> = {
      data: this.fAp.data,
      minutosRotaPrevisto: Number(this.fAp.minutosRotaPrevisto),
      minutosMargemPrevisto: Number(this.fAp.minutosMargemPrevisto),
      observacao: this.fAp.observacao,
    };
    if (this.fAp.minutosRealizados !== null && this.fAp.minutosRealizados !== ('' as unknown)) {
      corpo['minutosRealizados'] = Number(this.fAp.minutosRealizados);
    }
    this.http.post(`/api/colaboradores/${this.fAp.colaboradorId}/jornada`, corpo).subscribe({
      next: () => { this.apontamentoAberto.set(false); this.salvandoApontamento.set(false); this.carregarJornada(); },
      error: (e) => { this.erroApontamento.set(mensagemErro(e)); this.salvandoApontamento.set(false); },
    });
  }

  removerApontamento(registroId: string) {
    this.http.delete(`/api/colaboradores/jornada/${registroId}`).subscribe({
      next: () => this.carregarJornada(),
      error: (e) => this.erro.set(mensagemErro(e)),
    });
  }

  pedirRemocao(c: Colaborador) { this.alvoRemocao.set(c); }

  confirmarRemocao() {
    const c = this.alvoRemocao();
    if (!c) return;
    this.removendo.set(true);
    this.api.remove('colaboradores', c.id).subscribe({
      next: () => { this.removendo.set(false); this.alvoRemocao.set(null); this.carregar(); },
      error: (e) => { this.removendo.set(false); this.alvoRemocao.set(null); this.erro.set(mensagemErro(e)); },
    });
  }
}
