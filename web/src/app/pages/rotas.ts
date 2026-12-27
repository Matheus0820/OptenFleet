import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, OnDestroy, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, mensagemErro } from '../core/api';
import { Auth } from '../core/auth';
import { Horizonte, Rota, SemaforoOcupacao, StatusRota, SugestoesEquipeResposta } from '../core/models';
import { Alerta, ConfirmModal, DatePickerPtBr, Modal } from '../shared/ui';

const hoje = () => new Date().toISOString().slice(0, 10);
const h = (min: number) => `${Math.floor((min || 0) / 60)}h${String((min || 0) % 60).padStart(2, '0')}`;

interface JobAtivo {
  id: string;
  nome: string;
  status: StatusRota;
  progressoPct: number;
  etapaAtual: string;
  etaSegundos: number;
  erroMensagem?: string;
}

@Component({
  selector: 'app-rotas',
  imports: [FormsModule, DatePipe, DecimalPipe, Alerta, Modal, ConfirmModal, DatePickerPtBr],
  template: `
    <div class="mb-6 flex flex-wrap items-center justify-between gap-4">
      <div>
        <h2 class="text-lg font-bold text-gray-800 dark:text-white">Planejamento de Rotas & Alocação de Equipes</h2>
        <p class="text-xs text-gray-400">Otimização multi-custo com prioridade elétrica, alocação automática de equipe (CP-SAT) e realocação instantânea.</p>
      </div>
      @if (auth.temPermissao('rotas:gerar')) {
        <button class="btn-dark" type="button" (click)="abrir()">+ Gerar Rota Otimizada</button>
      }
    </div>

    <app-alerta [texto]="erro()" />
    <app-alerta [texto]="aviso()" tipo="aviso" />

    <!-- CARD DE PROGRESSO EM BACKGROUND (SSE + ETA) -->
    @if (jobAtivo(); as job) {
      <div class="mb-6 rounded-3xl border border-emerald-200 bg-emerald-50/70 p-5 shadow-sm dark:border-emerald-900/60 dark:bg-emerald-950/30">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-3">
            <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-500 text-white">
              @if (job.status === 'ERRO') {
                <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
              } @else {
                <svg class="h-5 w-5 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
              }
            </span>
            <div>
              <p class="text-sm font-black text-gray-900 dark:text-white">
                {{ job.nome }}
                <span class="ml-2 rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-gray-900 dark:text-emerald-300">
                  {{ job.progressoPct }}%
                </span>
              </p>
              <p class="text-xs text-gray-600 dark:text-gray-300">{{ job.erroMensagem || job.etapaAtual }}</p>
            </div>
          </div>
          <div class="text-right">
            @if (job.status !== 'ERRO' && job.status !== 'CONCLUIDA') {
              <p class="text-[10px] font-bold uppercase tracking-wider text-gray-400">Previsão de retorno (ETA)</p>
              <p class="text-base font-black text-emerald-700 dark:text-emerald-300">~{{ job.etaSegundos }}s</p>
            } @else {
              <button type="button" class="text-xs font-bold text-gray-500 hover:text-gray-800" (click)="jobAtivo.set(null)">Dispensar</button>
            }
          </div>
        </div>
        <div class="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/80 dark:bg-gray-800">
          <div class="h-full rounded-full transition-all duration-300"
               [class]="job.status === 'ERRO' ? 'bg-red-500' : 'bg-emerald-500'"
               [style.width.%]="job.progressoPct"></div>
        </div>
      </div>
    }

    <div class="card mt-4 overflow-x-auto">
      <table class="w-full min-w-[780px] text-left text-sm">
        <thead class="bg-gray-50 text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:bg-gray-800">
          <tr>
            <th class="px-6 py-4">Nome da Rota</th>
            <th class="px-6 py-4">Execução</th>
            <th class="px-6 py-4">Destinos</th>
            <th class="px-6 py-4">Distância</th>
            <th class="px-6 py-4">Custo Total</th>
            <th class="px-6 py-4">CO₂</th>
            <th class="px-6 py-4"></th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-50 dark:divide-gray-800">
          @for (r of itens(); track r.id) {
            <tr class="cursor-pointer transition-colors hover:bg-gray-50/50 dark:hover:bg-gray-800/50" (click)="ver(r.id)">
              <td class="px-6 py-4 font-black text-gray-800 dark:text-white">
                <div class="flex items-center gap-2">
                  <span>{{ r.nome }}</span>
                  @if (r.status && r.status !== 'CONCLUIDA') {
                    <span class="rounded-full px-2 py-0.5 text-[10px] font-bold"
                          [class]="r.status === 'ERRO' ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-700'">
                      {{ r.status === 'ERRO' ? 'Erro' : (r.progressoPct ?? 10) + '%' }}
                    </span>
                  }
                </div>
                <span class="block text-[10px] font-normal text-gray-400">desde {{ r.dataInicio | date: 'dd/MM/yyyy' : 'UTC' }}</span>
              </td>
              <td class="px-6 py-4"><span class="badge">{{ r.horizonte }}</span></td>
              <td class="px-6 py-4 font-medium text-gray-500 dark:text-gray-400">{{ r.resumo.atendidos ?? 0 }}/{{ r.resumo.destinos ?? 0 }} pontos</td>
              <td class="px-6 py-4 text-gray-500 dark:text-gray-400">{{ (r.resumo.distanciaKm ?? 0) | number: '1.0-1' }} km</td>
              <td class="px-6 py-4 font-bold text-gray-800 dark:text-gray-200">R$ {{ (r.resumo.custoTotalReais ?? 0) | number: '1.2-2' }}</td>
              <td class="px-6 py-4 font-black text-emerald-600 dark:text-emerald-400">{{ (r.resumo.co2Kg ?? 0) | number: '1.0-1' }} kg</td>
              <td class="px-6 py-4 text-right">
                @if (auth.temPermissao('rotas:excluir')) {
                  <button class="p-2 text-red-300 hover:text-red-500" type="button" [attr.aria-label]="'Remover ' + r.nome" (click)="pedirRemocao(r, $event)">
                    <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6"/></svg>
                  </button>
                }
              </td>
            </tr>
          } @empty {
            <tr><td colspan="7" class="px-8 py-8 text-center text-gray-400">Nenhuma rota gerada ainda.</td></tr>
          }
        </tbody>
      </table>
    </div>

    <!-- DETALHE DA ROTA SELECIONADA -->
    @if (detalhe(); as r) {
      <section class="animate-fadeIn mt-8 space-y-6" aria-label="Detalhe da rota">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-2">
            <h3 class="text-lg font-bold text-gray-800 dark:text-white">{{ r.nome }}</h3>
            <span class="badge">{{ r.horizonte }}</span>
            @if (r.fonteMatriz) {
              <span class="rounded-full bg-gray-100 px-2.5 py-0.5 text-[10px] font-bold uppercase text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                Motor: {{ rotuloFonte(r.fonteMatriz) }}
              </span>
            }
          </div>
          <button class="text-xs font-bold text-gray-400 hover:text-gray-600" type="button" (click)="detalhe.set(null)">
            Fechar
            <svg class="ml-1 inline h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m18 6-12 12M6 6l12 12"/></svg>
          </button>
        </div>

        <!-- KPIs EXECUTIVOS DA ROTA -->
        <div class="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
          <div class="card p-5">
            <p class="label">Custo Total</p>
            <p class="text-xl font-black text-gray-900 dark:text-white">R$ {{ (r.resumo.custoTotalReais ?? 0) | number: '1.2-2' }}</p>
            <p class="mt-0.5 text-[10px] text-gray-400">Energ/Comb R$ {{ (r.resumo.custoEnergiaCombustivelReais ?? 0) | number: '1.0-0' }} · MO R$ {{ (r.resumo.custoMaoDeObraReais ?? 0) | number: '1.0-0' }}</p>
          </div>
          <div class="card p-5">
            <p class="label">Distância</p>
            <p class="text-xl font-black dark:text-white">{{ r.resumo.distanciaKm | number: '1.0-1' }} km</p>
            <p class="mt-0.5 text-[10px] text-gray-400">{{ r.resumo.veiculosUsados }} veículo(s) · {{ r.resumo.atendidos }}/{{ r.resumo.destinos }} pts</p>
          </div>
          <div class="card p-5">
            <p class="label">Tempo & Jornada</p>
            <p class="text-xl font-black dark:text-white">{{ tempo(r.resumo.tempoMin) }}</p>
            <p class="mt-0.5 text-[10px] text-gray-400">{{ (r.resumo.horasDebitadasEquipe ?? 0) | number: '1.1-1' }}h debitadas c/ margem</p>
          </div>
          <div class="card p-5">
            <p class="label">Energia / Comb.</p>
            <p class="text-xl font-black dark:text-white">
              @if ((r.resumo.kwhTotal ?? 0) > 0) {
                {{ r.resumo.kwhTotal | number: '1.1-1' }} kWh
              } @else {
                {{ r.resumo.litros | number: '1.1-1' }} L
              }
            </p>
            <p class="mt-0.5 text-[10px] text-gray-400">
              @if ((r.resumo.kwhTotal ?? 0) > 0 && r.resumo.litros > 0) { + {{ r.resumo.litros | number: '1.1-1' }} L comb. }
              @else if ((r.resumo.economiaEvReais ?? 0) > 0) { Economia EV: R$ {{ r.resumo.economiaEvReais | number: '1.2-2' }} }
              @else { Consumo estimado }
            </p>
          </div>
          <div class="card p-5">
            <p class="label">Emissões Multigás</p>
            <p class="text-xl font-black dark:text-white">{{ r.resumo.co2Kg | number: '1.0-2' }} kg CO₂</p>
            <p class="mt-0.5 text-[10px] text-gray-400">NOx {{ (r.resumo.noxG ?? 0) | number: '1.0-1' }}g · CO {{ (r.resumo.coG ?? 0) | number: '1.0-1' }}g</p>
          </div>
          <div class="rounded-3xl bg-emerald-500 p-5 text-white">
            <p class="text-[10px] font-black uppercase tracking-widest opacity-80">CO₂ Evitado</p>
            <p class="text-xl font-black">{{ r.resumo.reducaoCo2Kg | number: '1.0-1' }} kg</p>
            @if ((r.resumo.economiaEvReais ?? 0) > 0) {
              <p class="mt-0.5 text-[10px] font-bold opacity-90">R$ {{ r.resumo.economiaEvReais | number: '1.2-2' }} econ. EV</p>
            }
          </div>
        </div>

        @if (r.fonteMatriz === 'haversine') {
          <app-alerta tipo="aviso" texto="Distâncias estimadas em linha reta (provedor de mapas indisponível no momento da geração). Gere novamente para usar distâncias reais por via." />
        }

        @if (r.alertasVia?.length) {
          <div class="rounded-2xl border border-blue-100 bg-blue-50/70 p-4 text-xs text-blue-800 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-200">
            <p class="mb-1 text-[10px] font-black uppercase tracking-widest text-blue-600 dark:text-blue-300">Condições de Via, Trânsito & Altura</p>
            @for (al of r.alertasVia; track al) { <p>• {{ al }}</p> }
          </div>
        }

        @if (r.naoAtendidos?.length) {
          <div class="rounded-2xl border border-amber-200 bg-amber-50 p-5 dark:border-amber-900 dark:bg-amber-900/20">
            <p class="mb-2 text-xs font-black uppercase tracking-widest text-amber-700 dark:text-amber-300">Não atendidos neste horizonte ({{ r.naoAtendidos!.length }})</p>
            @for (n of r.naoAtendidos; track n.cliente) { <p class="text-sm text-amber-800 dark:text-amber-200"><b>{{ n.nome }}</b> — {{ n.motivo }}</p> }
          </div>
        }

        <!-- CARTÕES POR (DIA, VEÍCULO) COM EQUIPE ALOCADA & REALOCAÇÃO INSTANTÂNEA -->
        <div class="grid grid-cols-1 gap-5 lg:grid-cols-2">
          @for (d of r.dias; track d.dia + d.placa; let diaIdx = $index) {
            <div class="card flex flex-col justify-between rounded-[28px] p-6">
              <div>
                <div class="mb-4 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div class="flex flex-wrap items-center gap-2">
                      <p class="text-sm font-black dark:text-white">Dia {{ d.dia }} · {{ d.data | date: 'EEE dd/MM' : 'UTC' }}</p>
                      <span class="badge gap-1" [class]="d.propulsao === 'ELETRICO' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300'">
                        @if (d.propulsao === 'ELETRICO') {
                          <svg class="h-3 w-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8Z"/></svg>
                          Elétrico
                        } @else {
                          <svg class="h-3 w-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 22V6a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 22h10M13 10h2a2 2 0 0 1 2 2v5a2 2 0 0 0 4 0V9l-3-3"/><path d="M6 10h4"/></svg>
                          {{ d.propulsao || 'Combustão' }}
                        }
                      </span>
                    </div>
                    <p class="mt-1 text-[11px] text-gray-400">
                      {{ d.modelo }} · {{ d.placa }} · {{ d.distanciaKm | number: '1.0-1' }} km · {{ d.co2Kg | number: '1.0-2' }} kg CO₂ ·
                      <strong class="text-gray-700 dark:text-gray-200">R$ {{ (d.custoTotalReais ?? 0) | number: '1.2-2' }}</strong>
                    </p>
                  </div>
                  <a [href]="d.mapsUrl" target="_blank" rel="noopener noreferrer" class="text-xs font-bold uppercase tracking-tighter text-blue-500 hover:underline dark:text-blue-400">Google Maps ↗</a>
                </div>

                <!-- EQUIPE ALOCADA (CP-SAT) + BOTÃO REALOCAR -->
                <div class="mb-4 rounded-2xl border border-gray-100 bg-gray-50/80 p-3.5 dark:border-gray-800 dark:bg-gray-800/50">
                  <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p class="text-[10px] font-black uppercase tracking-widest text-gray-400">Equipe Alocada & Jornada</p>
                      <p class="text-[11px] text-gray-500 dark:text-gray-400">
                        Previsto {{ tempo(d.tempoMin) }} + margem {{ d.margemImprevistoMin ?? 0 }} min = <strong class="text-gray-800 dark:text-white">{{ tempo(d.tempoDebitadoMin ?? d.tempoMin) }} debitados</strong>
                      </p>
                    </div>
                    @if (auth.temPermissao('rotas:gerar')) {
                      <button type="button" (click)="abrirRealocacao(r.id, diaIdx)"
                              class="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-[11px] font-bold text-gray-700 transition-colors hover:border-emerald-400 hover:text-emerald-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200">
                        <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 3l4 4-4 4"/><path d="M20 7H4"/><path d="M8 21l-4-4 4-4"/><path d="M4 17h16"/></svg>
                        Realocar Equipe
                      </button>
                    }
                  </div>

                  @if (d.equipe?.length) {
                    <div class="flex flex-wrap gap-1.5">
                      @for (m of d.equipe; track m.colaboradorId) {
                        <span class="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-2.5 py-1 text-xs font-bold text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200">
                          {{ m.nome }}
                          <span class="text-[10px] font-normal text-gray-400">({{ m.funcao }})</span>
                          @if (m.motorista) {
                            <span class="rounded-md bg-amber-50 px-1.5 py-0.5 text-[9px] font-black uppercase text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">Motorista</span>
                          }
                        </span>
                      }
                    </div>
                  } @else {
                    <p class="text-xs italic text-gray-400">Nenhum colaborador alocado automaticamente.</p>
                  }

                  @if (d.avisosEquipe?.length) {
                    <div class="mt-2 space-y-0.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                      @for (av of d.avisosEquipe; track av) { <p>• {{ av }}</p> }
                    </div>
                  }
                </div>

                <!-- SEQUÊNCIA DE PARADAS -->
                <ol class="space-y-2 border-l-2 border-emerald-200 pl-4 dark:border-emerald-900">
                  @for (p of d.paradas; track p.cliente) {
                    <li class="flex flex-wrap items-center gap-2 text-sm">
                      <span class="font-mono text-xs font-black text-emerald-600 dark:text-emerald-400">{{ p.chegada }}–{{ p.saida }}</span>
                      <span class="font-bold dark:text-white">{{ p.nome }}</span>
                      <span class="rounded-full px-2 py-0.5 text-[10px] font-bold"
                            [style.backgroundColor]="(p.corServico || '#10b981') + '1a'"
                            [style.color]="p.corServico || '#059669'">
                        {{ p.tipoServico }}
                      </span>
                    </li>
                  }
                </ol>
              </div>
            </div>
          }
        </div>
      </section>
    }

    <!-- MODAL GERAR ROTA (COM MODO BACKGROUND + ETA) -->
    @if (aberto()) {
      <app-modal titulo="Gerar Rota Otimizada"
                 subtitulo="O motor minimiza custo operacional, prioriza veículos elétricos e aloca automaticamente a equipe via CP-SAT."
                 (fechar)="!gerando() && aberto.set(false)">
        <form class="space-y-4" (ngSubmit)="gerar()">
          <div>
            <label class="label" for="nome">Nome da rota</label>
            <input id="nome" class="input" name="nome" [(ngModel)]="f.nome" required placeholder="Rota Solar Semana 1" />
          </div>
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label class="label" for="hz">Horizonte</label>
              <select id="hz" class="input" name="hz" [(ngModel)]="f.horizonte">
                <option value="Diário">Diário (1 dia útil)</option>
                <option value="Semanal">Semanal (5 dias úteis)</option>
                <option value="Mensal">Mensal (22 dias úteis)</option>
              </select>
            </div>
            <div>
              <label class="label" for="di">Data de início</label>
              <app-date-picker inputId="di" [(valor)]="f.dataInicio" placeholder="dd/mm/aaaa" />
            </div>
          </div>
          <p class="text-[11px] leading-relaxed text-gray-400">
            A geração roda em segundo plano no servidor com barra de progresso e previsão de retorno (ETA). Os débitos de jornada (tempo previsto + margem de imprevistos) são registrados automaticamente no Banco de Horas.
          </p>
          <app-alerta [texto]="erroModal()" />
          <button class="btn-primary w-full justify-center" type="submit" [disabled]="gerando()">
            {{ gerando() ? 'Enfileirando otimização…' : 'Iniciar otimização em background' }}
          </button>
        </form>
      </app-modal>
    }

    <!-- MODAL REALOCAÇÃO INSTANTÂNEA DE EQUIPE (SEM RECALCULAR SOLVER) -->
    @if (realocacaoAberto()) {
      <app-modal titulo="Realocar Equipe na Rota Pronta"
                 subtitulo="Troque colaboradores em caso de imprevisto sem recalcular o solver. O Banco de Horas é estornado e debitado atomicamente."
                 largura="largo"
                 (fechar)="realocacaoAberto.set(false)">
        @if (carregandoSugestoes()) {
          <p class="py-6 text-center text-sm text-gray-400">Calculando ranking de substitutos e ocupação mensal…</p>
        } @else if (sugestoes(); as sug) {
          <div class="space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-gray-50 p-3.5 text-xs dark:bg-gray-800/60">
              <div>
                <p class="font-black text-gray-800 dark:text-white">Dia {{ sug.dia }} ({{ formatarDataBr(sug.data) }}) · {{ sug.modelo }} ({{ sug.placa }})</p>
                <p class="text-[11px] text-gray-500 dark:text-gray-400">
                  Carga debitada: <strong>{{ tempo(sug.tempoDebitadoMin) }}</strong> ({{ tempo(sug.tempoMin) }} + {{ sug.margemImprevistoMin }} min margem) · Máx. {{ sug.assentosMaximo }} assento(s)
                </p>
              </div>
              <div class="flex flex-wrap gap-1.5">
                @for (sk of sug.requisitos.habilidadesObrigatorias; track sk) {
                  <span class="rounded-lg bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">Exige: {{ sk }}</span>
                }
              </div>
            </div>

            <div class="max-h-72 space-y-2 overflow-y-auto pr-1">
              @for (c of sug.candidatos; track c.colaboradorId) {
                <label class="flex cursor-pointer flex-wrap items-center justify-between gap-3 rounded-2xl border p-3 transition-colors"
                       [class]="!c.elegivel ? 'cursor-not-allowed border-gray-100 bg-gray-50 opacity-55 dark:border-gray-800 dark:bg-gray-900/40' : (selecionadosRealoc().includes(c.colaboradorId) ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30' : 'border-gray-100 bg-white hover:border-gray-300 dark:border-gray-800 dark:bg-gray-900')">
                  <div class="flex items-center gap-3">
                    <input type="checkbox"
                           class="h-4 w-4 accent-emerald-500"
                           [disabled]="!c.elegivel"
                           [checked]="selecionadosRealoc().includes(c.colaboradorId)"
                           (change)="alternarCandidato(c.colaboradorId)" />
                    <div>
                      <div class="flex flex-wrap items-center gap-1.5">
                        <span class="text-xs font-black text-gray-800 dark:text-white">{{ c.nome }}</span>
                        <span class="text-[10px] font-bold uppercase text-gray-400">{{ c.funcao }}</span>
                        @if (c.podeDirigir) {
                          <span class="rounded bg-amber-50 px-1.5 py-0.5 text-[9px] font-black text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">CNH {{ c.categoriaCnh || 'OK' }}</span>
                        }
                        @if (c.jaAlocadoAqui) {
                          <span class="rounded bg-blue-50 px-1.5 py-0.5 text-[9px] font-bold text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">Atual</span>
                        }
                        @if (c.ausenteNaData) {
                          <span class="rounded bg-red-50 px-1.5 py-0.5 text-[9px] font-bold text-red-600">Ausente na data</span>
                        }
                        @if (c.conflitoNoDia) {
                          <span class="rounded bg-red-50 px-1.5 py-0.5 text-[9px] font-bold text-red-600">Em outro veículo</span>
                        }
                      </div>
                      @if (c.habilidades.length) {
                        <p class="mt-0.5 text-[10px] text-gray-400">Skills: {{ c.habilidades.join(', ') }}</p>
                      }
                    </div>
                  </div>
                  <div class="text-right">
                    <p class="text-xs font-bold text-gray-700 dark:text-gray-200">
                      {{ c.ocupacaoAtualPct | number: '1.0-1' }}% →
                      <strong [class]="corTextoSemaforo(c.semaforoProjetado)">{{ c.ocupacaoProjetadaPct | number: '1.0-1' }}%</strong>
                    </p>
                    <p class="text-[10px] text-gray-400">{{ rotuloSemaforo(c.semaforoProjetado) }}</p>
                  </div>
                </label>
              }
            </div>

            <div>
              <label class="label" for="motRealoc">Motivo da realocação (opcional — salvo na auditoria)</label>
              <input id="motRealoc" class="input" name="motRealoc" [(ngModel)]="motivoRealoc" placeholder="Ex.: Imprevisto operacional / atestado médico" />
            </div>

            <app-alerta [texto]="erroRealoc()" />

            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-xs text-gray-500 dark:text-gray-400">Selecionados: <strong>{{ selecionadosRealoc().length }}</strong> / {{ sug.assentosMaximo }} assentos</span>
              <button type="button" class="btn-primary" [disabled]="salvandoRealoc() || !selecionadosRealoc().length" (click)="confirmarRealocacao()">
                {{ salvandoRealoc() ? 'Atualizando equipe…' : 'Confirmar realocação instantânea' }}
              </button>
            </div>
          </div>
        }
      </app-modal>
    }

    @if (alvoRemocao(); as r) {
      <app-confirmar titulo="Remover rota"
                     [mensagem]="'Deseja remover a rota &quot;' + r.nome + '&quot;? Os débitos de banco de horas vinculados serão estornados automaticamente.'"
                     [carregando]="removendo()"
                     (cancelar)="alvoRemocao.set(null)"
                     (confirmar)="confirmarRemocao()" />
    }
  `,
})
export class Rotas implements OnDestroy {
  private api = inject(Api);
  private http = inject(HttpClient);
  auth = inject(Auth);

  itens = signal<Rota[]>([]);
  detalhe = signal<Rota | null>(null);
  erro = signal('');
  aviso = signal('');
  erroModal = signal('');
  aberto = signal(false);
  gerando = signal(false);
  alvoRemocao = signal<Rota | null>(null);
  removendo = signal(false);

  // Job assíncrono (SSE + ETA)
  jobAtivo = signal<JobAtivo | null>(null);
  private abortSse: AbortController | null = null;
  private timerPoll: ReturnType<typeof setInterval> | null = null;

  // Realocação instantânea
  realocacaoAberto = signal(false);
  carregandoSugestoes = signal(false);
  sugestoes = signal<SugestoesEquipeResposta | null>(null);
  selecionadosRealoc = signal<string[]>([]);
  motivoRealoc = '';
  erroRealoc = signal('');
  salvandoRealoc = signal(false);

  f: { nome: string; horizonte: Horizonte; dataInicio: string } = { nome: '', horizonte: 'Semanal', dataInicio: hoje() };
  tempo = h;

  constructor() { this.carregar(); }

  ngOnDestroy() {
    this.encerrarMonitorJob();
  }

  formatarDataBr(iso: string) { const [y, m, d] = (iso || '').split('-'); return y && m && d ? `${d}/${m}/${y}` : iso; }

  rotuloFonte(fonte?: string) {
    switch (fonte) {
      case 'here': return 'HERE (Trânsito + Altura)';
      case 'osrm': return 'OSRM + Fator Trânsito';
      case 'valhalla': return 'Valhalla';
      default: return 'Estimativa Haversine';
    }
  }

  rotuloSemaforo(s: SemaforoOcupacao) {
    switch (s) {
      case 'HORA_EXTRA': return 'Hora Extra (>100%)';
      case 'ATENCAO': return 'Atenção (85–100%)';
      case 'SAUDAVEL': return 'Faixa Saudável';
      default: return 'Ocioso (<50%)';
    }
  }

  corTextoSemaforo(s: SemaforoOcupacao) {
    switch (s) {
      case 'HORA_EXTRA': return 'text-red-600 dark:text-red-400';
      case 'ATENCAO': return 'text-amber-600 dark:text-amber-400';
      case 'SAUDAVEL': return 'text-emerald-600 dark:text-emerald-400';
      default: return 'text-blue-600 dark:text-blue-400';
    }
  }

  carregar() {
    this.api.list<Rota>('rotas').subscribe({
      next: (r) => this.itens.set(r),
      error: (e) => this.erro.set(mensagemErro(e)),
    });
  }

  abrir() {
    this.f = { nome: '', horizonte: 'Semanal', dataInicio: hoje() };
    this.erroModal.set('');
    this.aberto.set(true);
  }

  ver(id: string) {
    this.erro.set('');
    this.api.get<Rota>(`rotas/${id}`).subscribe({
      next: (r) => this.detalhe.set(r),
      error: (e) => this.erro.set(mensagemErro(e)),
    });
  }

  gerar() {
    this.gerando.set(true);
    this.erroModal.set('');
    this.aviso.set('');
    this.api.create<Rota>('rotas', { ...this.f, assincrono: true }).subscribe({
      next: (r) => {
        this.aberto.set(false);
        this.gerando.set(false);
        this.carregar();
        if (r.status === 'CONCLUIDA') {
          this.detalhe.set(r);
          return;
        }
        this.jobAtivo.set({
          id: r.id,
          nome: r.nome,
          status: r.status ?? 'NA_FILA',
          progressoPct: r.progressoPct ?? 10,
          etapaAtual: r.etapaAtual ?? 'Na fila de otimização…',
          etaSegundos: r.etaSegundos ?? 8,
        });
        this.acompanharJobViaSse(r.id);
      },
      error: (e) => { this.erroModal.set(mensagemErro(e)); this.gerando.set(false); },
    });
  }

  private encerrarMonitorJob() {
    this.abortSse?.abort();
    this.abortSse = null;
    if (this.timerPoll) {
      clearInterval(this.timerPoll);
      this.timerPoll = null;
    }
  }

  private aplicarEventoJob(ev: Partial<JobAtivo> & { id?: string; rotaId?: string }) {
    const atual = this.jobAtivo();
    const id = ev.rotaId || ev.id || atual?.id;
    if (!id) return;
    const status = (ev.status ?? atual?.status ?? 'PROCESSANDO') as StatusRota;
    this.jobAtivo.set({
      id,
      nome: atual?.nome ?? 'Rota',
      status,
      progressoPct: ev.progressoPct ?? atual?.progressoPct ?? 50,
      etapaAtual: ev.etapaAtual ?? atual?.etapaAtual ?? 'Processando…',
      etaSegundos: ev.etaSegundos ?? 0,
      erroMensagem: ev.erroMensagem ?? '',
    });

    if (status === 'CONCLUIDA') {
      this.encerrarMonitorJob();
      this.aviso.set(`Rota "${atual?.nome ?? ''}" otimizada com sucesso! Equipe alocada e horas debitadas no Banco de Horas.`);
      setTimeout(() => this.jobAtivo.set(null), 1500);
      this.carregar();
      this.ver(id);
    } else if (status === 'ERRO') {
      this.encerrarMonitorJob();
      this.carregar();
    }
  }

  private async acompanharJobViaSse(rotaId: string) {
    this.encerrarMonitorJob();
    const ctrl = new AbortController();
    this.abortSse = ctrl;
    const token = this.auth.token();

    try {
      const resp = await fetch(`/api/rotas/${rotaId}/eventos`, {
        headers: {
          Accept: 'text/event-stream',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        signal: ctrl.signal,
      });
      if (!resp.ok || !resp.body) throw new Error('SSE indisponível');

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const partes = buffer.split('\n\n');
        buffer = partes.pop() ?? '';
        for (const bloco of partes) {
          const linha = bloco.split('\n').find((l) => l.startsWith('data:'));
          if (!linha) continue;
          try {
            const ev = JSON.parse(linha.slice(5).trim());
            this.aplicarEventoJob(ev);
          } catch { /* ignora ping */ }
        }
      }
    } catch {
      if (ctrl.signal.aborted) return;
      // Fallback automático para polling leve se o SSE cair
      this.timerPoll = setInterval(() => {
        this.http.get<JobAtivo>(`/api/rotas/${rotaId}/status`).subscribe({
          next: (st) => this.aplicarEventoJob(st),
          error: () => this.encerrarMonitorJob(),
        });
      }, 1200);
    }
  }

  // --- Realocação Instantânea ---
  abrirRealocacao(rotaId: string, diaIdx: number) {
    this.realocacaoAberto.set(true);
    this.carregandoSugestoes.set(true);
    this.erroRealoc.set('');
    this.motivoRealoc = '';
    this.sugestoes.set(null);

    this.http.get<SugestoesEquipeResposta>(`/api/rotas/${rotaId}/dias/${diaIdx}/sugestoes-equipe`).subscribe({
      next: (r) => {
        this.sugestoes.set(r);
        this.selecionadosRealoc.set((r.equipeAtual ?? []).map((m) => m.colaboradorId));
        this.carregandoSugestoes.set(false);
      },
      error: (e) => {
        this.erroRealoc.set(mensagemErro(e));
        this.carregandoSugestoes.set(false);
      },
    });
  }

  alternarCandidato(colabId: string) {
    const atual = [...this.selecionadosRealoc()];
    const idx = atual.indexOf(colabId);
    if (idx >= 0) atual.splice(idx, 1);
    else atual.push(colabId);
    this.selecionadosRealoc.set(atual);
  }

  confirmarRealocacao() {
    const sug = this.sugestoes();
    if (!sug) return;
    this.salvandoRealoc.set(true);
    this.erroRealoc.set('');
    this.http.patch<{ rota: Rota; estornados: number; debitados: number }>(
      `/api/rotas/${sug.rotaId}/dias/${sug.diaIdx}/equipe`,
      { colaboradorIds: this.selecionadosRealoc(), motivo: this.motivoRealoc },
    ).subscribe({
      next: (res) => {
        this.salvandoRealoc.set(false);
        this.realocacaoAberto.set(false);
        this.detalhe.set(res.rota);
        this.carregar();
        this.aviso.set(`Equipe do Dia ${sug.dia} realocada instantaneamente (sem recalcular o solver): ${res.estornados} estorno(s) e ${res.debitados} débito(s) no Banco de Horas.`);
      },
      error: (e) => {
        this.erroRealoc.set(mensagemErro(e));
        this.salvandoRealoc.set(false);
      },
    });
  }

  pedirRemocao(r: Rota, ev: Event) {
    ev.stopPropagation();
    this.alvoRemocao.set(r);
  }

  confirmarRemocao() {
    const r = this.alvoRemocao();
    if (!r) return;
    this.removendo.set(true);
    this.api.remove('rotas', r.id).subscribe({
      next: () => {
        if (this.detalhe()?.id === r.id) this.detalhe.set(null);
        this.removendo.set(false);
        this.alvoRemocao.set(null);
        this.carregar();
      },
      error: (e) => {
        this.removendo.set(false);
        this.alvoRemocao.set(null);
        this.erro.set(mensagemErro(e));
      },
    });
  }
}
