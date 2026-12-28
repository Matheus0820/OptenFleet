import { DecimalPipe } from '@angular/common';
import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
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
        <!-- CARD DE ROI & ASSINATURA (CONVERSÃO TRIAL -> PAGO) -->
        @if (d.roi; as roi) {
          <div class="relative overflow-hidden rounded-[28px] p-6 text-white shadow-xl"
               style="background: linear-gradient(135deg, var(--brand-primary), var(--brand-secondary))">
            <div class="flex flex-wrap items-center justify-between gap-4">
              <div class="space-y-1">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="rounded-full bg-white/20 px-3 py-0.5 text-[10px] font-black uppercase tracking-wider">
                    Retorno Operacional no Mês (ROI)
                  </span>
                  @if (d.assinatura?.status === 'TRIAL' && (d.assinatura?.diasRestantesTrial ?? 0) > 0) {
                    <span class="rounded-full bg-amber-400 px-2.5 py-0.5 text-[10px] font-black text-amber-950">
                      Trial: {{ d.assinatura?.diasRestantesTrial }} dia(s) restante(s)
                    </span>
                  }
                </div>
                <p class="text-2xl font-black sm:text-3xl">
                  R$ {{ roi.economiaTotalReais | number: '1.2-2' }} economizados · {{ roi.reducaoCo2Kg | number: '1.0-1' }} kg CO₂ evitados
                </p>
                <p class="text-xs opacity-90">
                  Combustível evitado pela otimização: R$ {{ roi.economiaCombustivelReais | number: '1.2-2' }}
                  @if (roi.economiaEvReais > 0) { · Ganho com frota elétrica: R$ {{ roi.economiaEvReais | number: '1.2-2' }} }
                  · {{ roi.distanciaOtimizadaKm | number: '1.0-1' }} km planejados no mês
                </p>
              </div>
              <a routerLink="/assinatura"
                 class="inline-flex shrink-0 items-center gap-2 rounded-2xl bg-white px-4 py-2.5 text-xs font-black text-gray-900 shadow-md transition hover:bg-gray-50">
                Gerenciar Plano {{ d.assinatura?.plano }}
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M5 12h14m-7-7 7 7-7 7"/></svg>
              </a>
            </div>
          </div>
        }

        <!-- CHECKLIST DE ONBOARDING GUIADO (EXIBIDO ATÉ CONCLUIR OS 4 PASSOS) -->
        @if (d.onboarding && !d.onboarding.concluido) {
          <div class="card space-y-4 p-6">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 class="text-sm font-black text-gray-800 dark:text-white">Primeiros Passos da Sua Operação</h3>
                <p class="text-xs text-gray-400">Conclua a configuração inicial para começar a economizar combustível e horas de equipe.</p>
              </div>
              <span class="badge">{{ d.onboarding.progressoPct }}% concluído</span>
            </div>
            <div class="h-2 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
              <div class="h-full rounded-full transition-all" style="background-color: var(--brand-primary)" [style.width.%]="d.onboarding.progressoPct"></div>
            </div>
            <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              @for (passo of d.onboarding.passos; track passo.id) {
                <a [routerLink]="passo.rota"
                   class="flex items-center justify-between gap-3 rounded-2xl border p-3.5 text-xs transition"
                   [class]="passo.concluido
                     ? 'border-emerald-200 bg-emerald-50/50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/20 dark:text-emerald-300'
                     : 'border-gray-200 bg-white text-gray-700 hover:border-emerald-400 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200'">
                  <span class="flex items-center gap-2.5 font-bold">
                    <span class="flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
                          [class]="passo.concluido ? 'bg-emerald-600 text-white' : 'border-2 border-gray-300 dark:border-gray-600'">
                      @if (passo.concluido) {
                        <svg class="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>
                      }
                    </span>
                    {{ passo.titulo }}
                  </span>
                  @if (!passo.concluido) {
                    <span class="text-[11px] font-black text-emerald-600">Fazer →</span>
                  }
                </a>
              }
            </div>
          </div>
        }

        <!-- KPIs PRINCIPAIS -->
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div class="card p-6"><h4 class="mb-1 text-[10px] font-black uppercase tracking-widest text-gray-400">Rotas</h4><p class="text-4xl font-black dark:text-white">{{ d.rotas }}</p></div>
          <div class="card p-6"><h4 class="mb-1 text-[10px] font-black uppercase tracking-widest text-gray-400">Colaboradores</h4><p class="text-4xl font-black dark:text-white">{{ d.colaboradores }}</p></div>
          <div class="card p-6"><h4 class="mb-1 text-[10px] font-black uppercase tracking-widest text-gray-400">Clientes</h4><p class="text-4xl font-black dark:text-white">{{ d.clientes }}</p></div>
          <div class="rounded-3xl bg-emerald-500 p-6 text-white shadow-xl shadow-emerald-100 dark:shadow-none">
            <h4 class="mb-1 text-[10px] font-black uppercase tracking-widest opacity-80">Frota Ativa</h4><p class="text-4xl font-black">{{ d.frota }}</p>
          </div>
        </div>

        <!-- PAINEL AO VIVO DE EXECUÇÃO EM CAMPO -->
        @if (d.campoAoVivo; as campo) {
          <div class="card space-y-4 p-6">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="flex items-center gap-2.5">
                <span class="relative flex h-2.5 w-2.5">
                  <span class="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
                  <span class="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500"></span>
                </span>
                <div>
                  <h3 class="text-sm font-black text-gray-800 dark:text-white">Acompanhamento Ao Vivo de Campo</h3>
                  <p class="text-[11px] text-gray-400">Progresso das paradas das rotas mais recentes (atualização automática a cada 30s).</p>
                </div>
              </div>
              <div class="flex items-center gap-2">
                <button type="button" (click)="carregar()" class="rounded-xl border border-gray-200 px-3 py-1.5 text-[11px] font-bold text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800">
                  Atualizar agora
                </button>
                <a routerLink="/rotas" class="text-xs font-bold text-emerald-600 hover:underline dark:text-emerald-400">Abrir Rotas →</a>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div class="rounded-2xl bg-gray-50 p-3.5 dark:bg-gray-800/50">
                <p class="text-[10px] font-black uppercase text-gray-400">Em Campo Agora</p>
                <p class="mt-1 text-2xl font-black text-gray-900 dark:text-white">{{ campo.diasEmAndamento }}</p>
                <p class="text-[10px] text-gray-400">veículo(s) em rota</p>
              </div>
              <div class="rounded-2xl bg-emerald-50/70 p-3.5 dark:bg-emerald-950/30">
                <p class="text-[10px] font-black uppercase text-emerald-600 dark:text-emerald-400">Concluídas</p>
                <p class="mt-1 text-2xl font-black text-emerald-700 dark:text-emerald-300">{{ campo.paradasConcluidas }} / {{ campo.paradasTotal }}</p>
                <p class="text-[10px] text-emerald-600/80">{{ campo.taxaConclusaoPct }}% finalizadas</p>
              </div>
              <div class="rounded-2xl bg-blue-50/70 p-3.5 dark:bg-blue-950/30">
                <p class="text-[10px] font-black uppercase text-blue-600 dark:text-blue-400">Em Atendimento</p>
                <p class="mt-1 text-2xl font-black text-blue-700 dark:text-blue-300">{{ campo.paradasEmAtendimento }}</p>
                <p class="text-[10px] text-blue-600/80">check-in ativo</p>
              </div>
              <div class="rounded-2xl bg-red-50/70 p-3.5 dark:bg-red-950/30">
                <p class="text-[10px] font-black uppercase text-red-600 dark:text-red-400">Ocorrências</p>
                <p class="mt-1 text-2xl font-black text-red-700 dark:text-red-300">{{ campo.paradasNaoAtendidas }}</p>
                <p class="text-[10px] text-red-600/80">não atendidas</p>
              </div>
            </div>

            @if (campo.ultimasExecucoes.length) {
              <div class="divide-y divide-gray-100 rounded-2xl border border-gray-100 dark:divide-gray-800 dark:border-gray-800">
                @for (ev of campo.ultimasExecucoes; track ev.rotaId + ev.dia + ev.clienteNome) {
                  <div class="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
                    <div>
                      <span class="font-bold text-gray-800 dark:text-white">{{ ev.clienteNome }}</span>
                      <span class="text-gray-400"> · {{ ev.tipoServico }} · {{ ev.rotaNome }} (Dia {{ ev.dia }} · {{ ev.placa }})</span>
                      @if (ev.motivoNaoAtendimento) {
                        <span class="block text-[11px] text-red-500">Motivo: {{ ev.motivoNaoAtendimento }}</span>
                      }
                    </div>
                    <span class="rounded-full px-2.5 py-0.5 text-[10px] font-black"
                          [class]="ev.status === 'CONCLUIDA' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : ev.status === 'EM_ATENDIMENTO' ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                            : 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300'">
                      {{ ev.status === 'CONCLUIDA' ? 'Concluída' : (ev.status === 'EM_ATENDIMENTO' ? 'Em atendimento' : 'Não atendida') }}
                    </span>
                  </div>
                }
              </div>
            } @else {
              <p class="text-xs text-gray-400">Nenhum check-in em campo registrado nas rotas recentes. Envie um Magic Link em <strong>Gestão de Rotas</strong> para acompanhar aqui em tempo real.</p>
            }
          </div>
        }

        <!-- COTAS DA ASSINATURA -->
        @if (d.assinatura; as a) {
          <div class="card grid grid-cols-1 gap-4 p-6 sm:grid-cols-3">
            <div><p class="label">Veículos (Plano {{ a.plano }})</p><p class="text-lg font-black dark:text-white">{{ a.uso.veiculos }} / {{ a.limites.maxVeiculos }}</p></div>
            <div><p class="label">Usuários com login</p><p class="text-lg font-black dark:text-white">{{ a.uso.usuarios }} / {{ a.limites.maxUsuarios }}</p></div>
            <div><p class="label">Rotas geradas no mês</p><p class="text-lg font-black dark:text-white">{{ a.uso.rotasMes }} / {{ a.limites.maxRotasMes }}</p></div>
          </div>
        }
      </div>
    } @else if (!erro()) {
      <p class="text-sm text-gray-400">Carregando…</p>
    }`,
})
export class Dashboard implements OnInit, OnDestroy {
  private api = inject(Api);
  d = signal<Dados | null>(null);
  erro = signal('');
  private timer: ReturnType<typeof setInterval> | null = null;

  ngOnInit() {
    this.carregar();
    this.timer = setInterval(() => this.carregar(), 30_000);
  }

  ngOnDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  carregar() {
    this.api.get<Dados>('dashboard').subscribe({
      next: (r) => this.d.set(r),
      error: (e) => this.erro.set(mensagemErro(e)),
    });
  }
}
