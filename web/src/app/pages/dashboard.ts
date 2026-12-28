import { DecimalPipe } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, mensagemErro } from '../core/api';
import { Dashboard as Dados } from '../core/models';
import { Alerta } from '../shared/ui';

@Component({
  selector: 'app-dashboard',
  imports: [DecimalPipe, RouterLink, Alerta],
  template: `
    <app-alerta [texto]="erro()" />
    @if (d(); as d) {
      <div class="space-y-6">
        <!-- CABEÇALHO OPERACIONAL EDITORIAL (SEM HERO GRADIENTE GENÉRICO) -->
        <div class="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div class="flex flex-wrap items-center gap-2">
              <h2 class="text-xl font-bold tracking-tight text-slate-900 dark:text-white">Visão Geral da Operação</h2>
              @if (d.assinatura?.status === 'TRIAL' && (d.assinatura?.diasRestantesTrial ?? 0) > 0) {
                <span class="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                  <span class="h-1.5 w-1.5 rounded-full bg-amber-500"></span>
                  Trial · {{ d.assinatura?.diasRestantesTrial }} dia(s) restante(s)
                </span>
              }
            </div>
            <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {{ mesAtualRotulo }} · Atualização automática de campo a cada 30s
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <a routerLink="/relatorios" class="btn-secondary">
              <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M12 18v-6m-3 3 3 3 3-3"/></svg>
              Relatórios ESG
            </a>
            <a routerLink="/rotas" class="btn-primary">
              <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
              Nova Rota
            </a>
          </div>
        </div>

        <!-- CHECKLIST DE ONBOARDING COMPACTO (EXIBIDO ATÉ CONCLUIR OS 4 PASSOS) -->
        @if (d.onboarding && !d.onboarding.concluido) {
          <div class="card p-5 space-y-3.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 class="text-xs font-bold text-slate-900 dark:text-white">Configuração Inicial da Operação</h3>
                <p class="text-[11px] text-slate-500 dark:text-slate-400">Conclua os passos abaixo para ativar a otimização completa da sua frota.</p>
              </div>
              <span class="badge tabular-nums">{{ d.onboarding.progressoPct }}% concluído</span>
            </div>
            <div class="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div class="h-full rounded-full transition-all" style="background-color: var(--brand-primary)" [style.width.%]="d.onboarding.progressoPct"></div>
            </div>
            <div class="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              @for (passo of d.onboarding.passos; track passo.id) {
                <a [routerLink]="passo.rota"
                   class="flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs transition-colors"
                   [class]="passo.concluido
                     ? 'border-emerald-200/80 bg-emerald-50/40 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/20 dark:text-emerald-300'
                     : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'">
                  <span class="flex min-w-0 items-center gap-2 font-medium">
                    <span class="flex h-4 w-4 shrink-0 items-center justify-center rounded-full"
                          [class]="passo.concluido ? 'bg-emerald-600 text-white' : 'border border-slate-300 dark:border-slate-600'">
                      @if (passo.concluido) {
                        <svg class="h-2.5 w-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>
                      }
                    </span>
                    <span class="truncate">{{ passo.titulo }}</span>
                  </span>
                  @if (!passo.concluido) {
                    <span class="shrink-0 text-[11px] font-semibold" style="color: var(--brand-secondary)">→</span>
                  }
                </a>
              }
            </div>
          </div>
        }

        <!-- 4 KPIs EXECUTIVOS (BORDA 1PX + TABULAR-NUMS + SPARKLINES) -->
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <!-- KPI 1: Economia no Mês -->
          <div class="card p-5">
            <p class="text-xs font-medium text-slate-500 dark:text-slate-400">Economia no Mês</p>
            <div class="mt-2 flex items-end justify-between gap-2">
              <p class="text-2xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-white">
                R$ {{ (d.roi?.economiaTotalReais ?? 0) | number: '1.2-2' }}
              </p>
              <svg viewBox="0 0 72 24" class="h-6 w-16 shrink-0" aria-hidden="true">
                <polyline fill="none" stroke="var(--brand-primary)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"
                          [attr.points]="sparkEconomia()" />
              </svg>
            </div>
            <div class="mt-2 flex items-center gap-1.5 text-[11px]">
              @if (d.roi?.variacaoEconomiaPct !== undefined) {
                <span class="font-semibold tabular-nums"
                      [class]="(d.roi?.variacaoEconomiaPct ?? 0) >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'">
                  {{ (d.roi?.variacaoEconomiaPct ?? 0) >= 0 ? '+' : '' }}{{ d.roi?.variacaoEconomiaPct }}%
                </span>
                <span class="text-slate-400">vs mês ant.</span>
              } @else {
                <span class="text-slate-400">Combustível + ganho EV</span>
              }
            </div>
          </div>

          <!-- KPI 2: CO2 Evitado -->
          <div class="card p-5">
            <p class="text-xs font-medium text-slate-500 dark:text-slate-400">CO₂ Evitado no Mês</p>
            <div class="mt-2 flex items-end justify-between gap-2">
              <p class="text-2xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-white">
                {{ (d.roi?.reducaoCo2Kg ?? d.reducaoMensalCo2Kg) | number: '1.0-1' }} <span class="text-sm font-medium text-slate-400">kg</span>
              </p>
              <svg viewBox="0 0 72 24" class="h-6 w-16 shrink-0" aria-hidden="true">
                <polyline fill="none" stroke="#0284c7" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"
                          [attr.points]="sparkCo2()" />
              </svg>
            </div>
            <p class="mt-2 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              {{ (d.roi?.distanciaOtimizadaKm ?? 0) | number: '1.0-1' }} km planejados no mês
            </p>
          </div>

          <!-- KPI 3: Execução em Campo -->
          <div class="card p-5">
            <p class="text-xs font-medium text-slate-500 dark:text-slate-400">Execução em Campo</p>
            <p class="mt-2 text-2xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-white">
              {{ d.campoAoVivo?.paradasConcluidas ?? 0 }}
              <span class="text-sm font-medium text-slate-400">/ {{ d.campoAoVivo?.paradasTotal ?? 0 }}</span>
            </p>
            <div class="mt-2.5 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div class="h-full rounded-full transition-all" style="background-color: var(--brand-primary)"
                   [style.width.%]="d.campoAoVivo?.taxaConclusaoPct ?? 0"></div>
            </div>
            <p class="mt-1.5 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              {{ d.campoAoVivo?.taxaConclusaoPct ?? 0 }}% finalizadas · {{ d.campoAoVivo?.diasEmAndamento ?? 0 }} em rota
            </p>
          </div>

          <!-- KPI 4: Frota & Equipe -->
          <div class="card p-5">
            <p class="text-xs font-medium text-slate-500 dark:text-slate-400">Frota &amp; Operação</p>
            <p class="mt-2 text-2xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-white">
              {{ d.frota }} <span class="text-sm font-medium text-slate-400">veículo(s)</span>
            </p>
            <p class="mt-2 truncate text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              {{ d.colaboradores }} técnico(s) · {{ d.clientes }} cliente(s) · {{ d.rotas }} rota(s)
            </p>
          </div>
        </div>

        <!-- GRADE ANALÍTICA: ECONOMIA 6 MESES (8 COLS) + COMPOSIÇÃO DA FROTA (4 COLS) -->
        <div class="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <!-- Gráfico de Economia Operacional (Últimos 6 Meses) -->
          <div class="card p-5 lg:col-span-8">
            <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 class="text-sm font-bold text-slate-900 dark:text-white">Economia Operacional (Últimos 6 Meses)</h3>
                <p class="text-[11px] text-slate-500 dark:text-slate-400">Combustível economizado pela roteirização + vantagem da frota elétrica</p>
              </div>
              <span class="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                Total 6m: R$ {{ totalEconomia6m() | number: '1.2-2' }}
              </span>
            </div>

            <div class="w-full overflow-x-auto">
              <svg viewBox="0 0 560 184" class="h-48 w-full min-w-[440px]">
                @for (g of gradeY(); track g.y) {
                  <line x1="48" [attr.y1]="g.y" x2="544" [attr.y2]="g.y"
                        stroke="currentColor" stroke-width="1" [attr.stroke-dasharray]="g.base ? null : '3 3'"
                        class="text-slate-200 dark:text-slate-800" />
                  <text x="40" [attr.y]="g.y + 3.5" text-anchor="end"
                        class="fill-slate-400 text-[10px] font-medium">{{ g.rotulo }}</text>
                }
                @for (b of barrasEconomia(); track b.periodo) {
                  <g>
                    <rect [attr.x]="b.x" [attr.y]="b.y" width="38" [attr.height]="b.h" rx="5"
                          [attr.fill]="b.ehAtual ? 'var(--brand-primary)' : '#cbd5e1'"
                          [class]="b.ehAtual ? '' : 'dark:fill-slate-700'" />
                    <text [attr.x]="b.cx" [attr.y]="b.y - 7" text-anchor="middle"
                          class="text-[10px] font-semibold"
                          [class]="b.ehAtual ? 'fill-slate-900 dark:fill-white' : 'fill-slate-500 dark:fill-slate-400'">
                      {{ formatarCurto(b.economiaReais) }}
                    </text>
                    <text [attr.x]="b.cx" y="168" text-anchor="middle"
                          class="text-[11px]"
                          [class]="b.ehAtual ? 'fill-slate-900 font-bold dark:fill-white' : 'fill-slate-500 font-medium dark:fill-slate-400'">
                      {{ b.rotulo }}
                    </text>
                  </g>
                }
              </svg>
            </div>
          </div>

          <!-- Composição da Frota (Donut Fino) -->
          <div class="card flex flex-col justify-between p-5 lg:col-span-4">
            <div>
              <h3 class="text-sm font-bold text-slate-900 dark:text-white">Composição da Frota</h3>
              <p class="text-[11px] text-slate-500 dark:text-slate-400">Priorização automática de menor custo e emissão</p>
            </div>

            <div class="my-4 flex items-center gap-5">
              <div class="relative h-28 w-28 shrink-0">
                <svg viewBox="0 0 120 120" class="h-full w-full -rotate-90">
                  <circle cx="60" cy="60" r="44" fill="none" stroke="currentColor" stroke-width="14" class="text-slate-100 dark:text-slate-800" />
                  @for (f of fatiasFrota(); track f.rotulo) {
                    <circle cx="60" cy="60" r="44" fill="none"
                            [attr.stroke]="f.cor"
                            stroke-width="14"
                            [attr.stroke-dasharray]="f.dashArray"
                            [attr.stroke-dashoffset]="f.dashOffset" />
                  }
                </svg>
                <div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span class="text-lg font-bold text-slate-900 tabular-nums dark:text-white">{{ d.frotaComposicao?.total ?? d.frota }}</span>
                  <span class="text-[10px] text-slate-400">veículos</span>
                </div>
              </div>

              <div class="flex-1 space-y-2.5 text-xs">
                <div class="flex items-center justify-between gap-2">
                  <span class="flex items-center gap-2 text-slate-600 dark:text-slate-300"><span class="h-2.5 w-2.5 rounded-full bg-emerald-600"></span> Elétricos</span>
                  <strong class="text-slate-900 tabular-nums dark:text-white">{{ d.frotaComposicao?.eletricos ?? 0 }}</strong>
                </div>
                <div class="flex items-center justify-between gap-2">
                  <span class="flex items-center gap-2 text-slate-600 dark:text-slate-300"><span class="h-2.5 w-2.5 rounded-full bg-sky-600"></span> Híbridos</span>
                  <strong class="text-slate-900 tabular-nums dark:text-white">{{ d.frotaComposicao?.hibridos ?? 0 }}</strong>
                </div>
                <div class="flex items-center justify-between gap-2">
                  <span class="flex items-center gap-2 text-slate-600 dark:text-slate-300"><span class="h-2.5 w-2.5 rounded-full bg-slate-800 dark:bg-slate-400"></span> Combustão</span>
                  <strong class="text-slate-900 tabular-nums dark:text-white">{{ d.frotaComposicao?.combustao ?? 0 }}</strong>
                </div>
              </div>
            </div>

            <div class="flex items-center justify-between border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
              <span class="text-slate-500 dark:text-slate-400">Custo médio estimado / km</span>
              <strong class="font-bold text-slate-900 tabular-nums dark:text-white">
                R$ {{ (d.frotaComposicao?.custoMedioKmReais ?? 0) | number: '1.2-2' }}/km
              </strong>
            </div>
          </div>
        </div>

        <!-- GRADE INFERIOR: AO VIVO DE CAMPO (8 COLS) + COTAS DO PLANO (4 COLS) -->
        <div class="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <!-- Painel Ao Vivo de Campo -->
          @if (d.campoAoVivo; as campo) {
            <div class="card overflow-hidden lg:col-span-8">
              <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
                <div class="flex items-center gap-2">
                  <span class="relative flex h-2 w-2">
                    <span class="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
                    <span class="relative inline-flex h-2 w-2 rounded-full bg-emerald-500"></span>
                  </span>
                  <h3 class="text-sm font-bold text-slate-900 dark:text-white">Atividades Recentes em Campo</h3>
                </div>
                <div class="flex items-center gap-2">
                  <button type="button" (click)="carregar()" class="btn-secondary py-1.5! text-[11px]">Atualizar</button>
                  <a routerLink="/rotas" class="text-xs font-semibold hover:underline" style="color: var(--brand-secondary)">Abrir rotas →</a>
                </div>
              </div>

              <!-- Resumo compacto inline -->
              <div class="grid grid-cols-2 divide-x divide-slate-100 border-b border-slate-100 bg-slate-50/60 text-xs sm:grid-cols-4 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-800/30">
                <div class="px-4 py-2.5"><span class="text-slate-500">Em rota:</span> <strong class="ml-1 text-slate-900 tabular-nums dark:text-white">{{ campo.diasEmAndamento }}</strong></div>
                <div class="px-4 py-2.5"><span class="text-slate-500">Concluídas:</span> <strong class="ml-1 text-emerald-700 tabular-nums dark:text-emerald-400">{{ campo.paradasConcluidas }}</strong></div>
                <div class="px-4 py-2.5"><span class="text-slate-500">Em atend.:</span> <strong class="ml-1 text-sky-700 tabular-nums dark:text-sky-400">{{ campo.paradasEmAtendimento }}</strong></div>
                <div class="px-4 py-2.5"><span class="text-slate-500">Ocorrências:</span> <strong class="ml-1 text-red-600 tabular-nums dark:text-red-400">{{ campo.paradasNaoAtendidas }}</strong></div>
              </div>

              @if (campo.ultimasExecucoes.length) {
                <div class="divide-y divide-slate-100 dark:divide-slate-800">
                  @for (ev of campo.ultimasExecucoes; track ev.rotaId + ev.dia + ev.clienteNome) {
                    <div class="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs">
                      <div class="min-w-0">
                        <span class="font-semibold text-slate-900 dark:text-white">{{ ev.clienteNome }}</span>
                        <span class="text-slate-400"> · {{ ev.tipoServico }} · {{ ev.rotaNome }} (Dia {{ ev.dia }} · {{ ev.placa }})</span>
                        @if (ev.motivoNaoAtendimento) {
                          <span class="block text-[11px] text-red-500">Motivo: {{ ev.motivoNaoAtendimento }}</span>
                        }
                      </div>
                      <span class="inline-flex shrink-0 items-center gap-1.5 text-[11px] font-semibold"
                            [class]="ev.status === 'CONCLUIDA' ? 'text-emerald-700 dark:text-emerald-400'
                              : ev.status === 'EM_ATENDIMENTO' ? 'text-sky-700 dark:text-sky-400'
                              : 'text-red-600 dark:text-red-400'">
                        <span class="h-1.5 w-1.5 rounded-full"
                              [class]="ev.status === 'CONCLUIDA' ? 'bg-emerald-600' : ev.status === 'EM_ATENDIMENTO' ? 'bg-sky-600' : 'bg-red-500'"></span>
                        {{ ev.status === 'CONCLUIDA' ? 'Concluída' : (ev.status === 'EM_ATENDIMENTO' ? 'Em atendimento' : 'Não atendida') }}
                      </span>
                    </div>
                  }
                </div>
              } @else {
                <div class="px-5 py-8 text-center text-xs text-slate-400">
                  Nenhum check-in em campo registrado nas rotas recentes. Envie um Magic Link em <strong class="text-slate-600 dark:text-slate-300">Gestão de Rotas</strong> para acompanhar em tempo real.
                </div>
              }
            </div>
          }

          <!-- Cotas da Assinatura -->
          @if (d.assinatura; as a) {
            <div class="card flex flex-col justify-between p-5 lg:col-span-4">
              <div class="space-y-4">
                <div class="flex items-center justify-between">
                  <div>
                    <h3 class="text-sm font-bold text-slate-900 dark:text-white">Cotas · Plano {{ a.plano }}</h3>
                    <p class="text-[11px] text-slate-500 dark:text-slate-400">Consumo atual da sua assinatura</p>
                  </div>
                  <a routerLink="/assinatura" class="text-xs font-semibold hover:underline" style="color: var(--brand-secondary)">Gerenciar</a>
                </div>

                <div class="space-y-3.5 text-xs">
                  <div class="space-y-1.5">
                    <div class="flex justify-between"><span class="text-slate-500 dark:text-slate-400">Veículos ativos</span><strong class="text-slate-900 tabular-nums dark:text-white">{{ a.uso.veiculos }} / {{ a.limites.maxVeiculos }}</strong></div>
                    <div class="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div class="h-full rounded-full bg-slate-800 dark:bg-emerald-500" [style.width.%]="pct(a.uso.veiculos, a.limites.maxVeiculos)"></div>
                    </div>
                  </div>
                  <div class="space-y-1.5">
                    <div class="flex justify-between"><span class="text-slate-500 dark:text-slate-400">Usuários com login</span><strong class="text-slate-900 tabular-nums dark:text-white">{{ a.uso.usuarios }} / {{ a.limites.maxUsuarios }}</strong></div>
                    <div class="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div class="h-full rounded-full bg-slate-800 dark:bg-emerald-500" [style.width.%]="pct(a.uso.usuarios, a.limites.maxUsuarios)"></div>
                    </div>
                  </div>
                  <div class="space-y-1.5">
                    <div class="flex justify-between"><span class="text-slate-500 dark:text-slate-400">Rotas no mês</span><strong class="text-slate-900 tabular-nums dark:text-white">{{ a.uso.rotasMes }} / {{ a.limites.maxRotasMes }}</strong></div>
                    <div class="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div class="h-full rounded-full" style="background-color: var(--brand-primary)" [style.width.%]="pct(a.uso.rotasMes, a.limites.maxRotasMes)"></div>
                    </div>
                  </div>
                </div>
              </div>

              <div class="mt-5 border-t border-slate-100 pt-3 text-[11px] text-slate-400 dark:border-slate-800">
                Status da conta: <strong class="text-slate-700 dark:text-slate-200">{{ a.status }}</strong>
              </div>
            </div>
          }
        </div>
      </div>
    } @else if (!erro()) {
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        @for (i of [1, 2, 3, 4]; track i) {
          <div class="card h-28 animate-pulse p-5"></div>
        }
      </div>
    }`,
})
export class Dashboard implements OnInit, OnDestroy {
  private api = inject(Api);
  d = signal<Dados | null>(null);
  erro = signal('');
  private timer: ReturnType<typeof setInterval> | null = null;

  readonly mesAtualRotulo = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' })
    .format(new Date())
    .replace(/^\w/, (c) => c.toUpperCase());

  totalEconomia6m = computed(() =>
    (this.d()?.economiaMensal ?? []).reduce((s, m) => s + (m.economiaReais || 0), 0),
  );

  private escalaGrafico = computed(() => {
    const lista = this.d()?.economiaMensal ?? [];
    const max = Math.max(30, ...lista.map((m) => m.economiaReais || 0));
    if (max <= 100) return Math.ceil(max / 30) * 30;
    if (max <= 500) return Math.ceil(max / 100) * 100;
    return Math.ceil(max / 500) * 500;
  });

  gradeY = computed(() => {
    const max = this.escalaGrafico();
    return [0, 1, 2, 3].map((i) => {
      const val = max * (1 - i / 3);
      return {
        y: 24 + i * 41,
        base: i === 3,
        rotulo: val === 0 ? 'R$ 0' : this.formatarCurto(val),
      };
    });
  });

  barrasEconomia = computed(() => {
    const lista = this.d()?.economiaMensal ?? [];
    const max = this.escalaGrafico();
    const baseY = 147;
    const hMax = 123;
    return lista.map((m, idx) => {
      const cx = 88 + idx * 82;
      const h = Math.max(m.economiaReais > 0 ? 6 : 2, Math.round((m.economiaReais / max) * hMax));
      return {
        ...m,
        cx,
        x: cx - 19,
        h,
        y: baseY - h,
        ehAtual: idx === lista.length - 1,
      };
    });
  });

  sparkEconomia = computed(() => this.montarSparkline((this.d()?.economiaMensal ?? []).map((m) => m.economiaReais)));
  sparkCo2 = computed(() => this.montarSparkline((this.d()?.economiaMensal ?? []).map((m) => m.reducaoCo2Kg)));

  fatiasFrota = computed(() => {
    const fc = this.d()?.frotaComposicao;
    const circ = 2 * Math.PI * 44;
    if (!fc || fc.total <= 0) return [];
    const itens = [
      { rotulo: 'Elétricos', val: fc.eletricos, cor: '#059669' },
      { rotulo: 'Híbridos', val: fc.hibridos, cor: '#0284c7' },
      { rotulo: 'Combustão', val: fc.combustao, cor: '#1e293b' },
    ].filter((i) => i.val > 0);
    let acum = 0;
    return itens.map((it) => {
      const len = (it.val / fc.total) * circ;
      const off = -acum;
      acum += len;
      return {
        rotulo: it.rotulo,
        cor: it.cor,
        dashArray: `${len.toFixed(2)} ${(circ - len).toFixed(2)}`,
        dashOffset: Number(off.toFixed(2)),
      };
    });
  });

  ngOnInit() {
    this.carregar();
    this.timer = setInterval(() => this.carregar(), 30_000);
  }

  ngOnDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  pct(a: number, b: number) {
    return b > 0 ? Math.min(100, Math.round((a / b) * 100)) : 0;
  }

  formatarCurto(v: number) {
    if (v >= 1000) return `R$ ${(v / 1000).toFixed(1).replace('.', ',')}k`;
    return `R$ ${Math.round(v).toLocaleString('pt-BR')}`;
  }

  private montarSparkline(vals: number[]): string {
    if (!vals.length) return '2,20 70,20';
    const max = Math.max(1, ...vals);
    const passo = vals.length > 1 ? 68 / (vals.length - 1) : 68;
    return vals
      .map((v, i) => {
        const x = (2 + i * passo).toFixed(1);
        const y = (21 - (v / max) * 17).toFixed(1);
        return `${x},${y}`;
      })
      .join(' ');
  }

  carregar() {
    this.api.get<Dados>('dashboard').subscribe({
      next: (r) => this.d.set(r),
      error: (e) => this.erro.set(mensagemErro(e)),
    });
  }
}
