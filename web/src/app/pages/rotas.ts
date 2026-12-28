import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, mensagemErro } from '../core/api';
import { Auth } from '../core/auth';
import { DiaRota, Horizonte, MagicLinkResposta, Rota, SemaforoOcupacao, StatusRota, SugestoesEquipeResposta } from '../core/models';
import { MapaRota } from '../shared/mapa-rota';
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

interface ExportLinksDia {
  dia: number;
  placa: string;
  trechosGoogleMaps: { trecho: number; rotulo: string; url: string }[];
  urlWhatsApp: string;
  paradas: { ordem: number; nome: string; waze: string; googleMaps: string; appleMaps: string }[];
}

@Component({
  selector: 'app-rotas',
  imports: [FormsModule, DatePipe, DecimalPipe, Alerta, Modal, ConfirmModal, DatePickerPtBr, MapaRota],
  template: `
    <div class="mb-5 flex flex-wrap items-center justify-between gap-4">
      <div>
        <h2 class="text-xl font-bold tracking-tight text-slate-900 dark:text-white">Rotas & Alocação</h2>
        <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Planejamento multi-custo com mapa interativo, equipe alocada, Modo Campo e exportação multi-plataforma.</p>
      </div>
      @if (auth.temPermissao('rotas:gerar')) {
        <button class="btn-primary" type="button" (click)="abrir()">
          <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
          Gerar Rota Otimizada
        </button>
      }
    </div>

    <app-alerta [texto]="erro()" />
    <app-alerta [texto]="aviso()" tipo="aviso" />

    <!-- Faixa compacta de 4 micro-KPIs -->
    <div class="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
      <div class="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900/90">
        <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400">Rotas cadastradas</p>
        <p class="mt-1 text-xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">{{ itens().length }}</p>
        <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{{ totalDestinosAtendidos() }} paradas programadas</p>
      </div>
      <div class="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900/90">
        <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400">Distância planejada</p>
        <p class="mt-1 text-xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">{{ distanciaTotalKm() | number: '1.0-1' }} km</p>
        <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">Malha viária otimizada</p>
      </div>
      <div class="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900/90">
        <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400">Custo operacional</p>
        <p class="mt-1 text-xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">R$ {{ custoTotalReais() | number: '1.2-2' }}</p>
        <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">Energia, combustível e equipe</p>
      </div>
      <div class="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900/90">
        <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400">CO₂ evitado</p>
        <p class="mt-1 text-xl font-bold tracking-tight tabular-nums text-emerald-600 dark:text-emerald-400">{{ reducaoCo2TotalKg() | number: '1.0-1' }} kg</p>
        <p class="mt-0.5 text-[11px] font-medium text-emerald-600/80 dark:text-emerald-400/80">Economia ambiental acumulada</p>
      </div>
    </div>

    <!-- CARD DE PROGRESSO EM BACKGROUND (SSE + ETA) -->
    @if (jobAtivo(); as job) {
      <div class="mb-5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-3">
            <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white">
              @if (job.status === 'ERRO') {
                <svg class="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
              } @else {
                <svg class="h-4.5 w-4.5 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
              }
            </span>
            <div>
              <p class="text-sm font-semibold text-slate-900 dark:text-white">
                {{ job.nome }}
                <span class="ml-2 rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold tabular-nums text-emerald-700 dark:bg-slate-900 dark:text-emerald-300">
                  {{ job.progressoPct }}%
                </span>
              </p>
              <p class="text-xs text-slate-600 dark:text-slate-300">{{ job.erroMensagem || job.etapaAtual }}</p>
            </div>
          </div>
          <div class="text-right">
            @if (job.status !== 'ERRO' && job.status !== 'CONCLUIDA') {
              <p class="text-[11px] font-medium text-slate-500">Previsão (ETA)</p>
              <p class="text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-300">~{{ job.etaSegundos }}s</p>
            } @else {
              <button type="button" class="text-xs font-semibold text-slate-500 hover:text-slate-900" (click)="jobAtivo.set(null)">Dispensar</button>
            }
          </div>
        </div>
        <div class="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/80 dark:bg-slate-800">
          <div class="h-full rounded-full transition-all duration-300"
               [class]="job.status === 'ERRO' ? 'bg-red-500' : 'bg-emerald-500'"
               [style.width.%]="job.progressoPct"></div>
        </div>
      </div>
    }

    <!-- Barra de busca e filtros -->
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div class="relative w-full max-w-xs">
        <svg class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
        <input type="text"
               class="input py-2! pl-9! text-xs!"
               [ngModel]="busca()"
               (ngModelChange)="busca.set($event)"
               placeholder="Buscar rota por nome…" />
      </div>
      <div class="flex flex-wrap items-center gap-1.5">
        @for (op of filtrosHorizonte; track op.id) {
          <button type="button" (click)="filtroHorizonte.set(op.id)"
                  class="rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors"
                  [class]="filtroHorizonte() === op.id
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-500 dark:bg-emerald-600'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'">
            {{ op.rotulo }}
          </button>
        }
      </div>
    </div>

    <div class="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/90">
      <table class="w-full min-w-[780px] text-left text-sm">
        <thead class="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          <tr>
            <th class="px-5 py-3">Rota</th>
            <th class="px-5 py-3">Horizonte</th>
            <th class="px-5 py-3">Cobertura</th>
            <th class="px-5 py-3">Distância</th>
            <th class="px-5 py-3">Custo total</th>
            <th class="px-5 py-3">Emissão CO₂</th>
            <th class="px-5 py-3 text-right">Ações</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100 dark:divide-slate-800/80">
          @for (r of itensFiltrados(); track r.id) {
            <tr class="cursor-pointer transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                [class]="detalhe()?.id === r.id ? 'bg-emerald-50/40 dark:bg-emerald-950/20' : ''"
                (click)="ver(r.id)">
              <td class="px-5 py-3.5">
                <div class="flex items-center gap-2">
                  <span class="font-semibold text-slate-900 dark:text-white">{{ r.nome }}</span>
                  @if (r.status && r.status !== 'CONCLUIDA') {
                    <span class="rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums"
                          [class]="r.status === 'ERRO' ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-700'">
                      {{ r.status === 'ERRO' ? 'Erro' : (r.progressoPct ?? 10) + '%' }}
                    </span>
                  }
                </div>
                <span class="mt-0.5 block text-[11px] tabular-nums text-slate-400">Início em {{ r.dataInicio | date: 'dd/MM/yyyy' : 'UTC' }}</span>
              </td>
              <td class="px-5 py-3.5">
                <span class="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <span class="h-1.5 w-1.5 rounded-full"
                        [class]="r.horizonte === 'Diário' ? 'bg-emerald-500' : (r.horizonte === 'Semanal' ? 'bg-blue-500' : 'bg-amber-500')"></span>
                  {{ r.horizonte }}
                </span>
              </td>
              <td class="px-5 py-3.5">
                <div class="flex items-center gap-2 tabular-nums">
                  <div class="h-1.5 w-14 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div class="h-full rounded-full"
                         [class]="r.resumo.atendidos >= r.resumo.destinos ? 'bg-emerald-500' : 'bg-amber-500'"
                         [style.width.%]="r.resumo.destinos ? (r.resumo.atendidos / r.resumo.destinos) * 100 : 0"></div>
                  </div>
                  <span class="text-xs font-medium text-slate-700 dark:text-slate-300">{{ r.resumo.atendidos }}/{{ r.resumo.destinos }}</span>
                </div>
              </td>
              <td class="px-5 py-3.5 text-xs tabular-nums text-slate-600 dark:text-slate-300">{{ r.resumo.distanciaKm | number: '1.0-1' }} km</td>
              <td class="px-5 py-3.5 text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">R$ {{ (r.resumo.custoTotalReais ?? 0) | number: '1.2-2' }}</td>
              <td class="px-5 py-3.5 text-xs font-semibold tabular-nums"
                  [class]="r.resumo.co2Kg === 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-300'">
                {{ r.resumo.co2Kg | number: '1.0-1' }} kg
              </td>
              <td class="px-5 py-3.5 text-right">
                <div class="inline-flex items-center gap-1">
                  <button type="button" title="Abrir mapa e detalhes" [attr.aria-label]="'Abrir mapa de ' + r.nome" (click)="ver(r.id); $event.stopPropagation()"
                          class="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-emerald-50 hover:text-emerald-600 dark:hover:bg-emerald-950/40 dark:hover:text-emerald-400">
                    <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/></svg>
                  </button>
                  @if (auth.temPermissao('rotas:excluir')) {
                    <button class="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                            type="button" title="Remover rota" [attr.aria-label]="'Remover ' + r.nome" (click)="pedirRemocao(r, $event)">
                      <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6"/></svg>
                    </button>
                  }
                </div>
              </td>
            </tr>
          } @empty {
            <tr>
              <td colspan="7" class="px-5 py-10 text-center text-xs text-slate-400">
                {{ busca() || filtroHorizonte() !== 'TODAS' ? 'Nenhuma rota encontrada com os filtros aplicados.' : 'Nenhuma rota gerada ainda.' }}
              </td>
            </tr>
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
            @if (temDiaEmAndamento()) {
              <span class="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                <span class="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500"></span>
                Ao vivo (atualiza a cada 10s)
              </span>
            }
          </div>
          <div class="flex items-center gap-3">
            <button type="button" (click)="ver(r.id)"
                    class="rounded-xl border border-gray-200 px-3 py-1.5 text-xs font-bold text-gray-600 hover:border-emerald-400 hover:text-emerald-600 dark:border-gray-700 dark:text-gray-300">
              Atualizar agora
            </button>
            <button class="text-xs font-bold text-gray-400 hover:text-gray-600" type="button" (click)="fecharDetalhe()">
              Fechar
              <svg class="ml-1 inline h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m18 6-12 12M6 6l12 12"/></svg>
            </button>
          </div>
        </div>

        <!-- KPIs EXECUTIVOS -->
        <div class="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <div class="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/90">
            <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400">Custo total</p>
            <p class="mt-1 text-lg font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">R$ {{ (r.resumo.custoTotalReais ?? 0) | number: '1.2-2' }}</p>
            <p class="mt-0.5 text-[10px] tabular-nums text-slate-400">Energ/Comb R$ {{ (r.resumo.custoEnergiaCombustivelReais ?? 0) | number: '1.0-0' }} · MO R$ {{ (r.resumo.custoMaoDeObraReais ?? 0) | number: '1.0-0' }}</p>
          </div>
          <div class="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/90">
            <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400">Distância</p>
            <p class="mt-1 text-lg font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">{{ r.resumo.distanciaKm | number: '1.0-1' }} km</p>
            <p class="mt-0.5 text-[10px] tabular-nums text-slate-400">{{ r.resumo.veiculosUsados }} veículo(s) · {{ r.resumo.atendidos }}/{{ r.resumo.destinos }} pts</p>
          </div>
          <div class="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/90">
            <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400">Tempo & Jornada</p>
            <p class="mt-1 text-lg font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">{{ tempo(r.resumo.tempoMin) }}</p>
            <p class="mt-0.5 text-[10px] tabular-nums text-slate-400">{{ (r.resumo.horasDebitadasEquipe ?? 0) | number: '1.1-1' }}h debitadas c/ margem</p>
          </div>
          <div class="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/90">
            <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400">Energia / Comb.</p>
            <p class="mt-1 text-lg font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">
              @if ((r.resumo.kwhTotal ?? 0) > 0) { {{ r.resumo.kwhTotal | number: '1.1-1' }} kWh }
              @else { {{ r.resumo.litros | number: '1.1-1' }} L }
            </p>
            <p class="mt-0.5 text-[10px] text-slate-400">
              @if ((r.resumo.kwhTotal ?? 0) > 0 && r.resumo.litros > 0) { + {{ r.resumo.litros | number: '1.1-1' }} L comb. }
              @else if ((r.resumo.economiaEvReais ?? 0) > 0) { Economia EV: R$ {{ r.resumo.economiaEvReais | number: '1.2-2' }} }
              @else { Consumo estimado }
            </p>
          </div>
          <div class="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/90">
            <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400">Emissões Multigás</p>
            <p class="mt-1 text-lg font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">{{ r.resumo.co2Kg | number: '1.0-2' }} kg CO₂</p>
            <p class="mt-0.5 text-[10px] tabular-nums text-slate-400">NOx {{ (r.resumo.noxG ?? 0) | number: '1.0-1' }}g · CO {{ (r.resumo.coG ?? 0) | number: '1.0-1' }}g</p>
          </div>
          <div class="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
            <p class="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">CO₂ evitado</p>
            <p class="mt-1 text-lg font-bold tracking-tight tabular-nums text-emerald-700 dark:text-emerald-300">{{ r.resumo.reducaoCo2Kg | number: '1.0-1' }} kg</p>
            @if ((r.resumo.economiaEvReais ?? 0) > 0) {
              <p class="mt-0.5 text-[10px] font-medium tabular-nums text-emerald-700/80 dark:text-emerald-400">R$ {{ r.resumo.economiaEvReais | number: '1.2-2' }} econ. EV</p>
            }
          </div>
        </div>

        <!-- MAPA INTERATIVO PERSONALIZADO (LEAFLET) -->
        @if (r.dias?.length) {
          <app-mapa-rota [rota]="r" />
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

        <!-- CARTÕES POR (DIA, VEÍCULO) -->
        <div class="grid grid-cols-1 gap-5 lg:grid-cols-2">
          @for (d of r.dias; track d.dia + d.placa; let diaIdx = $index) {
            <div class="card flex flex-col justify-between rounded-[28px] p-6">
              <div>
                <div class="mb-3 flex flex-wrap items-start justify-between gap-2">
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
                      @if (d.statusExecucao && d.statusExecucao !== 'PLANEJADA') {
                        <span class="rounded-full px-2 py-0.5 text-[10px] font-bold"
                              [class]="d.statusExecucao === 'CONCLUIDA' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200' : 'bg-blue-50 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'">
                          {{ d.statusExecucao === 'CONCLUIDA' ? 'Concluída em campo' : 'Em andamento' }}
                        </span>
                      }
                    </div>
                    <p class="mt-1 text-[11px] text-gray-400">
                      {{ d.modelo }} · {{ d.placa }} · {{ d.distanciaKm | number: '1.0-1' }} km · {{ d.co2Kg | number: '1.0-2' }} kg CO₂ ·
                      <strong class="text-gray-700 dark:text-gray-200">R$ {{ (d.custoTotalReais ?? 0) | number: '1.2-2' }}</strong>
                    </p>
                    @if (d.statusExecucao && d.statusExecucao !== 'PLANEJADA') {
                      <div class="mt-2 flex items-center gap-2">
                        <div class="h-1.5 w-32 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
                          <div class="h-full rounded-full bg-emerald-500 transition-all" [style.width.%]="progressoDiaPct(d)"></div>
                        </div>
                        <span class="text-[10px] font-bold text-gray-500 dark:text-gray-400">
                          {{ concluidasDia(d) }}/{{ d.paradas.length }} paradas
                          @if (d.ultimaPosicao?.atualizadaEm) {
                            · GPS {{ d.ultimaPosicao!.atualizadaEm | date: 'HH:mm:ss' }}
                          }
                        </span>
                      </div>
                    }
                  </div>
                </div>

                <!-- BARRA DE EXPORTAÇÃO MULTI-PLATAFORMA + MODO CAMPO -->
                <div class="mb-4 flex flex-wrap items-center gap-1.5">
                  @if (auth.temPermissao('rotas:gerar')) {
                    <button type="button" (click)="abrirMagicLink(r.id, diaIdx, d)"
                            class="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white transition-colors hover:bg-emerald-700">
                      <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/></svg>
                      Modo Campo / WhatsApp
                    </button>
                  }
                  <button type="button" (click)="abrirExportarLinks(r.id, diaIdx, d)"
                          class="inline-flex items-center gap-1 rounded-xl border border-gray-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-gray-600 hover:border-blue-400 hover:text-blue-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300">
                    <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>
                    Maps / Waze
                  </button>
                  <button type="button" (click)="baixarArquivo(r.id, diaIdx, 'csv', r.nome, d)"
                          class="rounded-xl border border-gray-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-gray-600 hover:border-emerald-400 hover:text-emerald-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300">
                    CSV
                  </button>
                  <button type="button" (click)="baixarArquivo(r.id, diaIdx, 'gpx', r.nome, d)"
                          class="rounded-xl border border-gray-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-gray-600 hover:border-emerald-400 hover:text-emerald-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300">
                    GPX
                  </button>
                </div>

                <!-- EQUIPE ALOCADA (CP-SAT) + REALOCAÇÃO INSTANTÂNEA -->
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
                  @for (p of d.paradas; track p.cliente; let pIdx = $index) {
                    <li class="flex flex-wrap items-center gap-2 text-sm">
                      <span class="font-mono text-xs font-black text-emerald-600 dark:text-emerald-400">{{ p.chegada }}–{{ p.saida }}</span>
                      <span class="font-bold dark:text-white">{{ p.nome }}</span>
                      <span class="rounded-full px-2 py-0.5 text-[10px] font-bold"
                            [style.backgroundColor]="(p.corServico || '#10b981') + '1a'"
                            [style.color]="p.corServico || '#059669'">
                        {{ p.tipoServico }}
                      </span>
                      @if (p.statusExecucao && p.statusExecucao !== 'PENDENTE') {
                        <span class="rounded-full px-2 py-0.5 text-[10px] font-bold"
                              [class]="p.statusExecucao === 'CONCLUIDA' ? 'bg-emerald-50 text-emerald-700' : (p.statusExecucao === 'NAO_ATENDIDA' ? 'bg-red-50 text-red-600' : 'bg-blue-50 text-blue-700')">
                          {{ p.statusExecucao === 'CONCLUIDA' ? 'Concluída' : (p.statusExecucao === 'NAO_ATENDIDA' ? 'Não atendida' : 'Em atendimento') }}
                        </span>
                      }
                      @if (p.checkinEm && p.statusExecucao === 'EM_ATENDIMENTO') {
                        <span class="text-[10px] font-semibold text-blue-600 dark:text-blue-300">
                          Chegou {{ p.checkinEm | date: 'HH:mm' }}
                          @if (p.previsaoTerminoEm) { · prev. {{ p.previsaoTerminoEm | date: 'HH:mm' }} }
                        </span>
                      }
                      @if (p.checkoutEm && p.statusExecucao === 'CONCLUIDA') {
                        <span class="text-[10px] font-semibold text-gray-400">
                          Fim {{ p.checkoutEm | date: 'HH:mm' }}
                        </span>
                      }
                      @if (p.avaliacaoCliente?.nota) {
                        <span class="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                              [title]="p.avaliacaoCliente?.comentario || 'Avaliação do cliente'">
                          ★ {{ p.avaliacaoCliente!.nota }}/5
                        </span>
                      }
                      @if (auth.temPermissao('rotas:gerar')) {
                        <button type="button" (click)="abrirLinkCliente(r.id, diaIdx, pIdx)"
                                class="ml-auto inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2 py-0.5 text-[10px] font-bold text-emerald-700 transition-colors hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
                          Link do Cliente
                        </button>
                      }
                    </li>
                  }
                </ol>
              </div>
            </div>
          }
        </div>
      </section>
    }

    <!-- MODAL LINK DE ACOMPANHAMENTO DO CLIENTE -->
    @if (clienteLinkModalAberto()) {
      <app-modal titulo="Link de Acompanhamento do Cliente"
                 subtitulo="O cliente acompanha a aproximação da equipe com privacidade e deixa de ver a rota após a chegada e conclusão."
                 (fechar)="clienteLinkModalAberto.set(false)">
        @if (gerandoClienteLink()) {
          <p class="py-6 text-center text-sm text-gray-400">Gerando link seguro para o cliente…</p>
        } @else if (clienteLinkDados(); as cl) {
          <div class="space-y-4">
            <div class="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-900 dark:bg-emerald-950/30">
              <p class="label">Link exclusivo para {{ cl.clienteNome }}</p>
              <div class="mt-1.5 flex items-center gap-2">
                <input class="input font-mono text-xs" [value]="cl.urlAcompanhamento" readonly />
                <button type="button" (click)="copiarLinkCliente(cl.urlAcompanhamento)" class="btn-dark shrink-0 py-2.5! text-xs">
                  {{ copiadoClienteLink() ? 'Copiado!' : 'Copiar' }}
                </button>
              </div>
            </div>

            <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <a [href]="cl.urlAcompanhamento" target="_blank" rel="noopener noreferrer"
                 class="btn-primary w-full justify-center text-center">
                Visualizar tela do cliente ↗
              </a>
              <a [href]="cl.urlWhatsApp" target="_blank" rel="noopener noreferrer"
                 class="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-emerald-300 bg-white px-4 py-3 text-xs font-black text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-gray-900 dark:text-emerald-300">
                Enviar no WhatsApp ↗
              </a>
            </div>
          </div>
        }
      </app-modal>
    }

    <!-- MODAL MAGIC LINK / MODO CAMPO / WHATSAPP -->
    @if (magicModalAberto()) {
      <app-modal titulo="Enviar Roteiro ao Motorista (Modo Campo)"
                 subtitulo="Gere um link seguro e temporário (256 bits) para o colaborador abrir no celular sem precisar de login."
                 (fechar)="magicModalAberto.set(false)">
        @if (gerandoMagic()) {
          <p class="py-6 text-center text-sm text-gray-400">Gerando Magic Link seguro…</p>
        } @else if (magicDados(); as ml) {
          <div class="space-y-4">
            <div class="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-900 dark:bg-emerald-950/30">
              <p class="label">Link do Modo Execução em Campo (válido até {{ ml.expiraEm | date: 'dd/MM/yyyy HH:mm' }})</p>
              <div class="mt-1.5 flex items-center gap-2">
                <input class="input font-mono text-xs" [value]="ml.urlCampo" readonly />
                <button type="button" (click)="copiarMagicLink(ml.urlCampo)" class="btn-dark shrink-0 py-2.5! text-xs">
                  {{ copiadoMagic() ? 'Copiado!' : 'Copiar' }}
                </button>
              </div>
            </div>

            <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <a [href]="ml.urlCampo" target="_blank" rel="noopener noreferrer"
                 class="btn-primary w-full justify-center text-center">
                Abrir Modo Campo agora ↗
              </a>
              <a [href]="ml.urlWhatsApp" target="_blank" rel="noopener noreferrer"
                 class="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-emerald-300 bg-white px-4 py-3 text-xs font-black text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-gray-900 dark:text-emerald-300">
                Enviar no WhatsApp ↗
              </a>
            </div>

            <div class="border-t border-gray-100 pt-3 text-right dark:border-gray-800">
              <button type="button" (click)="revogarMagicLinkAtual()" class="text-xs font-bold text-red-400 hover:text-red-600">
                Revogar links ativos deste dia
              </button>
            </div>
          </div>
        }
      </app-modal>
    }

    <!-- MODAL EXPORTAÇÃO MULTI-PLATAFORMA (MAPS EM TRECHOS + WAZE + APPLE MAPS) -->
    @if (exportLinksModal(); as ex) {
      <app-modal [titulo]="'Navegação — Dia ' + ex.dia + ' (' + ex.placa + ')'"
                 subtitulo="Abra a rota completa em trechos no Google Maps ou navegue parada a parada no Waze / Apple Maps."
                 largura="largo"
                 (fechar)="exportLinksModal.set(null)">
        <div class="space-y-4">
          <div>
            <p class="label mb-2">Google Maps (trechos automáticos respeitando limite de 9 paradas)</p>
            <div class="flex flex-wrap gap-2">
              @for (t of ex.trechosGoogleMaps; track t.trecho) {
                <a [href]="t.url" target="_blank" rel="noopener noreferrer" class="btn-primary py-2! text-xs">
                  {{ t.rotulo }} ↗
                </a>
              }
            </div>
          </div>

          <div class="border-t border-gray-100 pt-3 dark:border-gray-800">
            <p class="label mb-2">Links individuais por parada (Waze · Google Maps · Apple Maps)</p>
            <div class="max-h-64 divide-y divide-gray-100 overflow-y-auto rounded-2xl border border-gray-100 dark:divide-gray-800 dark:border-gray-800">
              @for (p of ex.paradas; track p.ordem) {
                <div class="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
                  <span class="font-bold text-gray-800 dark:text-white">{{ p.ordem }}. {{ p.nome }}</span>
                  <div class="flex items-center gap-3 font-bold">
                    <a [href]="p.waze" target="_blank" rel="noopener noreferrer" class="text-cyan-600 hover:underline dark:text-cyan-400">Waze ↗</a>
                    <a [href]="p.googleMaps" target="_blank" rel="noopener noreferrer" class="text-blue-600 hover:underline dark:text-blue-400">Google Maps ↗</a>
                    <a [href]="p.appleMaps" target="_blank" rel="noopener noreferrer" class="text-gray-600 hover:underline dark:text-gray-300">Apple Maps ↗</a>
                  </div>
                </div>
              }
            </div>
          </div>
        </div>
      </app-modal>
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
            A geração roda em segundo plano no servidor com barra de progresso e previsão de retorno (ETA). Os débitos de jornada são registrados automaticamente no Banco de Horas.
          </p>
          <app-alerta [texto]="erroModal()" />
          <button class="btn-primary w-full justify-center" type="submit" [disabled]="gerando()">
            {{ gerando() ? 'Enfileirando otimização…' : 'Iniciar otimização em background' }}
          </button>
        </form>
      </app-modal>
    }

    <!-- MODAL REALOCAÇÃO INSTANTÂNEA DE EQUIPE -->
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
  private timerAoVivo: ReturnType<typeof setInterval> | null = null;

  // Realocação instantânea
  realocacaoAberto = signal(false);
  carregandoSugestoes = signal(false);
  sugestoes = signal<SugestoesEquipeResposta | null>(null);
  selecionadosRealoc = signal<string[]>([]);
  motivoRealoc = '';
  erroRealoc = signal('');
  salvandoRealoc = signal(false);

  // Magic Link & Exportação Multi-Plataforma
  magicModalAberto = signal(false);
  gerandoMagic = signal(false);
  magicDados = signal<MagicLinkResposta | null>(null);
  magicAlvo: { rotaId: string; diaIdx: number } | null = null;
  copiadoMagic = signal(false);
  exportLinksModal = signal<ExportLinksDia | null>(null);

  f: { nome: string; horizonte: Horizonte; dataInicio: string } = { nome: '', horizonte: 'Semanal', dataInicio: hoje() };
  tempo = h;

  busca = signal('');
  filtroHorizonte = signal<'TODAS' | Horizonte>('TODAS');
  readonly filtrosHorizonte: { id: 'TODAS' | Horizonte; rotulo: string }[] = [
    { id: 'TODAS', rotulo: 'Todas' },
    { id: 'Diário', rotulo: 'Diário' },
    { id: 'Semanal', rotulo: 'Semanal' },
    { id: 'Mensal', rotulo: 'Mensal' },
  ];

  totalDestinosAtendidos = computed(() => this.itens().reduce((s, r) => s + (r.resumo?.atendidos ?? 0), 0));
  distanciaTotalKm = computed(() => this.itens().reduce((s, r) => s + (r.resumo?.distanciaKm ?? 0), 0));
  custoTotalReais = computed(() => this.itens().reduce((s, r) => s + (r.resumo?.custoTotalReais ?? 0), 0));
  reducaoCo2TotalKg = computed(() => this.itens().reduce((s, r) => s + (r.resumo?.reducaoCo2Kg ?? 0), 0));

  itensFiltrados = computed(() => {
    const q = this.busca().trim().toLowerCase();
    const hor = this.filtroHorizonte();
    return this.itens().filter((r) => {
      if (hor !== 'TODAS' && r.horizonte !== hor) return false;
      if (!q) return true;
      return `${r.nome} ${r.horizonte}`.toLowerCase().includes(q);
    });
  });

  temDiaEmAndamento = computed(() =>
    (this.detalhe()?.dias ?? []).some((d) => d.statusExecucao === 'EM_ANDAMENTO'),
  );

  constructor() { this.carregar(); }

  ngOnDestroy() {
    this.encerrarMonitorJob();
    this.pararMonitorAoVivo();
  }

  concluidasDia(d: DiaRota) {
    return (d.paradas ?? []).filter((p) => p.statusExecucao === 'CONCLUIDA' || p.statusExecucao === 'NAO_ATENDIDA').length;
  }

  progressoDiaPct(d: DiaRota) {
    const total = d.paradas?.length || 1;
    return Math.round((this.concluidasDia(d) / total) * 100);
  }

  fecharDetalhe() {
    this.pararMonitorAoVivo();
    this.detalhe.set(null);
  }

  private pararMonitorAoVivo() {
    if (this.timerAoVivo) {
      clearInterval(this.timerAoVivo);
      this.timerAoVivo = null;
    }
  }

  private sincronizarMonitorAoVivo(r: Rota) {
    const ativo = (r.dias ?? []).some((d) => d.statusExecucao === 'EM_ANDAMENTO');
    if (!ativo) {
      this.pararMonitorAoVivo();
      return;
    }
    if (this.timerAoVivo) return;
    this.timerAoVivo = setInterval(() => {
      const atual = this.detalhe();
      if (!atual?.id) { this.pararMonitorAoVivo(); return; }
      this.api.get<Rota>(`rotas/${atual.id}`).subscribe({
        next: (novo) => {
          this.detalhe.set(novo);
          if (!(novo.dias ?? []).some((d) => d.statusExecucao === 'EM_ANDAMENTO')) {
            this.pararMonitorAoVivo();
          }
        },
        error: () => {},
      });
    }, 10_000);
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
    this.pararMonitorAoVivo();
    this.api.get<Rota>(`rotas/${id}`).subscribe({
      next: (r) => {
        this.detalhe.set(r);
        this.sincronizarMonitorAoVivo(r);
      },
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
      this.timerPoll = setInterval(() => {
        this.http.get<JobAtivo>(`/api/rotas/${rotaId}/status`).subscribe({
          next: (st) => this.aplicarEventoJob(st),
          error: () => this.encerrarMonitorJob(),
        });
      }, 1200);
    }
  }

  // --- Magic Link & Exportações ---
  abrirMagicLink(rotaId: string, diaIdx: number, _d: DiaRota) {
    this.magicAlvo = { rotaId, diaIdx };
    this.magicDados.set(null);
    this.copiadoMagic.set(false);
    this.gerandoMagic.set(true);
    this.magicModalAberto.set(true);

    this.http.post<MagicLinkResposta>(`/api/rotas/${rotaId}/dias/${diaIdx}/magic-link`, {}).subscribe({
      next: (r) => { this.magicDados.set(r); this.gerandoMagic.set(false); },
      error: (e) => { this.erro.set(mensagemErro(e)); this.gerandoMagic.set(false); this.magicModalAberto.set(false); },
    });
  }

  copiarMagicLink(url: string) {
    navigator.clipboard?.writeText(url);
    this.copiadoMagic.set(true);
    setTimeout(() => this.copiadoMagic.set(false), 2000);
  }

  revogarMagicLinkAtual() {
    if (!this.magicAlvo) return;
    const { rotaId, diaIdx } = this.magicAlvo;
    this.http.delete<{ revogados: number }>(`/api/rotas/${rotaId}/dias/${diaIdx}/magic-link`).subscribe({
      next: (r) => {
        this.magicModalAberto.set(false);
        this.aviso.set(`Links de campo revogados com sucesso (${r.revogados}).`);
      },
      error: (e) => this.erro.set(mensagemErro(e)),
    });
  }

  abrirExportarLinks(rotaId: string, diaIdx: number, d: DiaRota) {
    this.http.get<Omit<ExportLinksDia, 'dia' | 'placa'>>(`/api/rotas/${rotaId}/dias/${diaIdx}/exportar?formato=links`).subscribe({
      next: (r) => this.exportLinksModal.set({ dia: d.dia, placa: d.placa, ...r }),
      error: (e) => this.erro.set(mensagemErro(e)),
    });
  }

  baixarArquivo(rotaId: string, diaIdx: number, formato: 'csv' | 'gpx', nomeRota: string, d: DiaRota) {
    this.http.get(`/api/rotas/${rotaId}/dias/${diaIdx}/exportar?formato=${formato}`, { responseType: 'blob' }).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${nomeRota.replace(/[^a-zA-Z0-9_-]+/g, '_')}-dia-${d.dia}-${d.placa}.${formato}`;
        a.click();
        URL.revokeObjectURL(url);
      },
      error: (e) => this.erro.set(mensagemErro(e)),
    });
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

  clienteLinkModalAberto = signal(false);
  gerandoClienteLink = signal(false);
  copiadoClienteLink = signal(false);
  clienteLinkDados = signal<{ urlAcompanhamento: string; urlWhatsApp: string; clienteNome: string } | null>(null);

  abrirLinkCliente(rotaId: string, diaIdx: number, paradaIdx: number) {
    this.clienteLinkModalAberto.set(true);
    this.gerandoClienteLink.set(true);
    this.copiadoClienteLink.set(false);
    this.clienteLinkDados.set(null);
    this.http.post<{ urlAcompanhamento: string; urlWhatsApp: string; clienteNome: string }>(
      `/api/rotas/${rotaId}/dias/${diaIdx}/paradas/${paradaIdx}/link-cliente`,
      {},
    ).subscribe({
      next: (res) => {
        this.clienteLinkDados.set(res);
        this.gerandoClienteLink.set(false);
      },
      error: (e) => {
        this.erro.set(mensagemErro(e));
        this.gerandoClienteLink.set(false);
        this.clienteLinkModalAberto.set(false);
      },
    });
  }

  copiarLinkCliente(url: string) {
    navigator.clipboard?.writeText(url).then(() => {
      this.copiadoClienteLink.set(true);
      setTimeout(() => this.copiadoClienteLink.set(false), 2000);
    }).catch(() => {});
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
