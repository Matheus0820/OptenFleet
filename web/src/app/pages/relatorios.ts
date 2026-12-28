import { DatePipe, DecimalPipe, KeyValuePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, mensagemErro } from '../core/api';
import { Auth } from '../core/auth';
import { RelEmissoes, RelEquipe, RelatorioAssinadoItem } from '../core/models';
import { Alerta } from '../shared/ui';

type TipoRel = 'EMISSOES' | 'EQUIPE' | 'COMPLETO';
type FormatoRel = 'PDF' | 'XLSX';

@Component({
  selector: 'app-relatorios',
  imports: [FormsModule, DatePipe, DecimalPipe, KeyValuePipe, RouterLink, Alerta],
  template: `
    <div class="mb-5 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div>
        <h2 class="text-xl font-bold tracking-tight text-slate-900 dark:text-white">Relatórios Gerenciais & ESG</h2>
        <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Exporte relatórios executivos em PDF assinado digitalmente (com QR Code) ou em Planilha Excel (.xlsx).</p>
      </div>
      @if (auth.temPermissao('relatorios:exportar')) {
        <div class="flex flex-col gap-2 sm:flex-row sm:items-center">
          <select aria-label="Escopo do relatório para exportação"
                  class="input py-2! text-xs! sm:w-52"
                  [(ngModel)]="escopoExportacao"
                  name="escopoExport">
            <option value="COMPLETO">Executivo Completo (ESG + Equipe)</option>
            <option value="EMISSOES">Somente Emissões & Custos</option>
            <option value="EQUIPE">Somente Equipe & Jornada</option>
          </select>
          <div class="flex flex-wrap gap-2">
            <button type="button" class="btn-primary flex-1 justify-center sm:flex-none"
                    [disabled]="!!exportando()" (click)="exportar('PDF')">
              <svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M12 18v-6m-3 3 3 3 3-3"/>
              </svg>
              {{ exportando() === 'PDF' ? 'Gerando PDF…' : 'Baixar PDF Assinado' }}
            </button>
            <button type="button" class="btn-dark flex-1 justify-center sm:flex-none"
                    [disabled]="!!exportando()" (click)="exportar('XLSX')">
              <svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/>
              </svg>
              {{ exportando() === 'XLSX' ? 'Gerando Planilha…' : 'Planilha (.xlsx)' }}
            </button>
          </div>
        </div>
      }
    </div>

    <app-alerta [texto]="erro()" />

    @if (ultimoEmitido(); as ult) {
      <div class="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/30">
        <div>
          <p class="font-semibold text-emerald-800 dark:text-emerald-300">
            {{ ult.formato === 'XLSX' ? 'Planilha Excel (.xlsx) assinada e baixada com sucesso!' : 'Relatório PDF assinado digitalmente e baixado com sucesso!' }}
          </p>
          <p class="mt-0.5 text-emerald-700/80 dark:text-emerald-400">
            Código: <b class="font-mono">{{ ult.codigo }}</b> · SHA-256: <span class="font-mono">{{ ult.hashSha256.slice(0, 16) }}…</span>
          </p>
        </div>
        <a [routerLink]="['/validar', ult.codigo]" target="_blank" rel="noopener"
           class="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700">
          Validar autenticidade
          <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
        </a>
      </div>
    }

    <!-- Abas segmentadas editoriais -->
    <div class="mb-5 inline-flex flex-wrap rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
      <button type="button" (click)="aba.set('emissoes')"
              class="rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors"
              [class]="aba() === 'emissoes' ? 'bg-slate-900 text-white dark:bg-emerald-600' : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'">
        Emissões & Custos
      </button>
      <button type="button" (click)="aba.set('equipe')"
              class="rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors"
              [class]="aba() === 'equipe' ? 'bg-slate-900 text-white dark:bg-emerald-600' : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'">
        Equipe & Jornada
      </button>
      <button type="button" (click)="aba.set('documentos')"
              class="rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors"
              [class]="aba() === 'documentos' ? 'bg-slate-900 text-white dark:bg-emerald-600' : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'">
        Documentos Assinados ({{ historico().length }})
      </button>
    </div>

    @if (aba() === 'emissoes' && em(); as e) {
      <div class="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div class="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900/90">
          <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400">CO₂ emitido (total)</p>
          <p class="mt-1 text-xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">{{ e.totais.co2Kg | number: '1.0-1' }} kg</p>
          <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">Pegada operacional</p>
        </div>
        <div class="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/30">
          <p class="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">CO₂ evitado (total)</p>
          <p class="mt-1 text-xl font-bold tracking-tight tabular-nums text-emerald-700 dark:text-emerald-300">{{ e.totais.reducaoCo2Kg | number: '1.0-1' }} kg</p>
          <p class="mt-0.5 text-[11px] text-emerald-700/80 dark:text-emerald-400">Otimização + frota EV</p>
        </div>
        <div class="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900/90">
          <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400">Distância (total)</p>
          <p class="mt-1 text-xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">{{ e.totais.distanciaKm | number: '1.0-1' }} km</p>
          <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">Km rodados em rota</p>
        </div>
        <div class="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900/90">
          <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400">Custo est. combustível</p>
          <p class="mt-1 text-xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">R$ {{ custoCombustivel() | number: '1.2-2' }}</p>
          <p class="mt-0.5 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">Ref.: R$ {{ precoLitro() | number: '1.2-2' }}/L</p>
        </div>
      </div>

      <!-- Gráficos Comparativos (Emissões & Custos) -->
      @if (mesesGrafico().length) {
        <div class="mb-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <!-- Gráfico 1: CO₂ Emitido × CO₂ Evitado -->
          <div class="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/90">
            <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 class="text-sm font-semibold text-slate-900 dark:text-white">CO₂ Emitido × CO₂ Evitado</h3>
                <p class="text-[11px] text-slate-500 dark:text-slate-400">Comparativo mensal em kg de CO₂</p>
              </div>
              <div class="flex items-center gap-3 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <span class="inline-flex items-center gap-1.5"><span class="h-2 w-2 rounded-full bg-slate-400 dark:bg-slate-500"></span>Emitido</span>
                <span class="inline-flex items-center gap-1.5"><span class="h-2 w-2 rounded-full bg-emerald-500"></span>Evitado</span>
              </div>
            </div>

            <div class="flex h-44 items-end gap-3 border-b border-slate-100 px-2 pb-2 pt-4 dark:border-slate-800">
              @for (m of mesesGrafico(); track m.periodo) {
                <div class="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                  <div class="flex h-full w-full max-w-[72px] items-end justify-center gap-1.5">
                    <div class="flex h-full flex-1 flex-col items-center justify-end">
                      <span class="mb-1 text-[10px] font-semibold tabular-nums text-slate-500 dark:text-slate-400">{{ m.co2Kg | number: '1.0-1' }}</span>
                      <div class="w-full rounded-t-md bg-slate-300 transition-all dark:bg-slate-600"
                           [style.height.%]="m.pctCo2"
                           [style.min-height.px]="m.co2Kg > 0 ? 6 : 3"
                           [title]="'CO₂ emitido: ' + m.co2Kg + ' kg'"></div>
                    </div>
                    <div class="flex h-full flex-1 flex-col items-center justify-end">
                      <span class="mb-1 text-[10px] font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">{{ m.reducaoCo2Kg | number: '1.0-1' }}</span>
                      <div class="w-full rounded-t-md bg-emerald-500 transition-all"
                           [style.height.%]="m.pctEvitado"
                           [style.min-height.px]="m.reducaoCo2Kg > 0 ? 6 : 3"
                           [title]="'CO₂ evitado: ' + m.reducaoCo2Kg + ' kg'"></div>
                    </div>
                  </div>
                </div>
              }
            </div>
            <div class="mt-2 flex gap-3 px-2">
              @for (m of mesesGrafico(); track m.periodo) {
                <div class="flex-1 text-center text-[11px] font-medium tabular-nums text-slate-500 dark:text-slate-400">{{ m.rotulo }}</div>
              }
            </div>
          </div>

          <!-- Gráfico 2: Distância (km) × Custo de Combustível -->
          <div class="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/90">
            <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 class="text-sm font-semibold text-slate-900 dark:text-white">Distância × Custo de Combustível</h3>
                <p class="text-[11px] text-slate-500 dark:text-slate-400">Km rodados frente ao gasto estimado por mês</p>
              </div>
              <div class="flex items-center gap-3 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <span class="inline-flex items-center gap-1.5"><span class="h-2 w-2 rounded-full bg-blue-500"></span>Distância (km)</span>
                <span class="inline-flex items-center gap-1.5"><span class="h-2 w-2 rounded-full bg-amber-500"></span>Custo (R$)</span>
              </div>
            </div>

            <div class="flex h-44 items-end gap-3 border-b border-slate-100 px-2 pb-2 pt-4 dark:border-slate-800">
              @for (m of mesesGrafico(); track m.periodo) {
                <div class="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                  <div class="flex h-full w-full max-w-[72px] items-end justify-center gap-1.5">
                    <div class="flex h-full flex-1 flex-col items-center justify-end">
                      <span class="mb-1 text-[10px] font-semibold tabular-nums text-blue-600 dark:text-blue-400">{{ m.distanciaKm | number: '1.0-1' }}</span>
                      <div class="w-full rounded-t-md bg-blue-500/85 transition-all"
                           [style.height.%]="m.pctDist"
                           [style.min-height.px]="m.distanciaKm > 0 ? 6 : 3"
                           [title]="'Distância: ' + m.distanciaKm + ' km'"></div>
                    </div>
                    <div class="flex h-full flex-1 flex-col items-center justify-end">
                      <span class="mb-1 text-[10px] font-semibold tabular-nums text-amber-600 dark:text-amber-400">{{ m.custoComb | number: '1.0-0' }}</span>
                      <div class="w-full rounded-t-md bg-amber-400 transition-all dark:bg-amber-500"
                           [style.height.%]="m.pctCusto"
                           [style.min-height.px]="m.custoComb > 0 ? 6 : 3"
                           [title]="'Combustível est.: R$ ' + m.custoComb.toFixed(2)"></div>
                    </div>
                  </div>
                </div>
              }
            </div>
            <div class="mt-2 flex gap-3 px-2">
              @for (m of mesesGrafico(); track m.periodo) {
                <div class="flex-1 text-center text-[11px] font-medium tabular-nums text-slate-500 dark:text-slate-400">{{ m.rotulo }}</div>
              }
            </div>
          </div>
        </div>
      }

      <div class="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/90">
        <table class="w-full min-w-[640px] text-left text-sm">
          <thead class="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            <tr>
              <th class="px-5 py-3">Mês</th>
              <th class="px-5 py-3">Rotas</th>
              <th class="px-5 py-3">Distância</th>
              <th class="px-5 py-3">Combustível</th>
              <th class="px-5 py-3">CO₂ Emitido</th>
              <th class="px-5 py-3">CO₂ Evitado</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 tabular-nums dark:divide-slate-800/80">
            @for (m of e.meses; track m.periodo) {
              <tr class="transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                <td class="px-5 py-3.5 font-semibold text-slate-900 dark:text-white">{{ m.periodo }}</td>
                <td class="px-5 py-3.5 text-xs text-slate-600 dark:text-slate-300">{{ m.rotas }}</td>
                <td class="px-5 py-3.5 text-xs text-slate-600 dark:text-slate-300">{{ m.distanciaKm | number: '1.0-1' }} km</td>
                <td class="px-5 py-3.5 text-xs text-slate-600 dark:text-slate-300">{{ m.litros | number: '1.0-1' }} L</td>
                <td class="px-5 py-3.5 text-xs font-semibold text-slate-800 dark:text-slate-200">{{ m.co2Kg | number: '1.0-1' }} kg</td>
                <td class="px-5 py-3.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">{{ m.reducaoCo2Kg | number: '1.0-1' }} kg</td>
              </tr>
            } @empty {
              <tr><td colspan="6" class="px-5 py-10 text-center text-xs text-slate-400">Sem rotas geradas no período.</td></tr>
            }
          </tbody>
        </table>
      </div>
    }

    @if (aba() === 'equipe' && eq(); as q) {
      <div class="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div class="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900/90">
          <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400">Colaboradores</p>
          <p class="mt-1 text-xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">{{ q.colaboradores }}</p>
          <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">Força de trabalho ativa</p>
        </div>
        <div class="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900/90">
          <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400">Horas semanais contratadas</p>
          <p class="mt-1 text-xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">{{ q.horasSemanaisContratadas }} h</p>
          <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">Capacidade nominal</p>
        </div>
        <div class="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/30">
          <p class="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">Horas em rota no mês</p>
          <p class="mt-1 text-xl font-bold tracking-tight tabular-nums text-emerald-700 dark:text-emerald-300">{{ q.horasEmRotaNoMes | number: '1.0-1' }} h</p>
          <p class="mt-0.5 text-[11px] text-emerald-700/80 dark:text-emerald-400">Tempo alocado em campo</p>
        </div>
      </div>

      <!-- Gráficos Comparativos (Equipe & Jornada) -->
      @if (q.detalhe.length) {
        <div class="mb-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <!-- Gráfico 3: Distribuição da Equipe por Função (Donut SVG) -->
          <div class="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/90">
            <div class="mb-4">
              <h3 class="text-sm font-semibold text-slate-900 dark:text-white">Distribuição da Equipe por Função</h3>
              <p class="text-[11px] text-slate-500 dark:text-slate-400">Proporção de colaboradores e horas semanais por cargo</p>
            </div>
            <div class="flex flex-col items-center gap-5 sm:flex-row">
              <div class="relative h-36 w-36 shrink-0">
                <svg viewBox="0 0 120 120" class="h-full w-full -rotate-90" aria-label="Gráfico de distribuição por função">
                  <circle cx="60" cy="60" r="46" fill="none" stroke="currentColor" stroke-width="14" class="text-slate-100 dark:text-slate-800" />
                  @for (seg of donutFuncoes(); track seg.funcao) {
                    <circle cx="60" cy="60" r="46" fill="none" [attr.stroke]="seg.cor" stroke-width="14"
                            [attr.stroke-dasharray]="seg.dashArray" [attr.stroke-dashoffset]="seg.dashOffset"
                            stroke-linecap="butt" />
                  }
                </svg>
                <div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span class="text-xl font-bold tabular-nums text-slate-900 dark:text-white">{{ q.colaboradores }}</span>
                  <span class="text-[10px] font-medium text-slate-400">membros</span>
                </div>
              </div>
              <div class="w-full flex-1 space-y-2 text-xs">
                @for (seg of donutFuncoes(); track seg.funcao) {
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-2 min-w-0">
                      <span class="h-2.5 w-2.5 shrink-0 rounded-full" [style.backgroundColor]="seg.cor"></span>
                      <span class="truncate font-medium text-slate-700 dark:text-slate-200">{{ seg.funcao }}</span>
                    </div>
                    <span class="shrink-0 tabular-nums text-slate-500 dark:text-slate-400">
                      <strong class="text-slate-900 dark:text-white">{{ seg.qtd }}</strong> ({{ seg.pct }}%) · {{ seg.horas }}h
                    </span>
                  </div>
                }
              </div>
            </div>
          </div>

          <!-- Gráfico 4: Comparativo de Carga Semanal por Colaborador -->
          <div class="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/90">
            <div class="mb-4 flex items-center justify-between gap-2">
              <div>
                <h3 class="text-sm font-semibold text-slate-900 dark:text-white">Carga Semanal por Colaborador</h3>
                <p class="text-[11px] text-slate-500 dark:text-slate-400">Comparativo frente à referência de 44h semanais</p>
              </div>
              <span class="rounded-md bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold tabular-nums text-slate-600 dark:bg-slate-800 dark:text-slate-300">Ref. 44h</span>
            </div>
            <div class="space-y-3">
              @for (d of q.detalhe; track d.nome + d.jornada) {
                <div>
                  <div class="mb-1 flex items-center justify-between text-xs">
                    <span class="truncate font-medium text-slate-700 dark:text-slate-200">{{ d.nome }} <span class="text-[11px] text-slate-400">· {{ d.funcao }}</span></span>
                    <span class="shrink-0 font-semibold tabular-nums text-slate-900 dark:text-white">{{ d.cargaSemanalHoras }} h</span>
                  </div>
                  <div class="relative h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div class="h-full rounded-full transition-all"
                         [class]="d.cargaSemanalHoras >= 40 ? 'bg-emerald-500' : 'bg-blue-500'"
                         [style.width.%]="Math.min(100, (d.cargaSemanalHoras / 44) * 100)"></div>
                  </div>
                </div>
              }
            </div>
          </div>
        </div>
      }

      <div class="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/90">
        <table class="w-full min-w-[560px] text-left text-sm">
          <thead class="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            <tr>
              <th class="px-5 py-3">Colaborador</th>
              <th class="px-5 py-3">Função</th>
              <th class="px-5 py-3">Jornada</th>
              <th class="px-5 py-3">Carga semanal</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 tabular-nums dark:divide-slate-800/80">
            @for (d of q.detalhe; track d.nome + d.jornada) {
              <tr class="transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                <td class="px-5 py-3.5 font-semibold text-slate-900 dark:text-white">{{ d.nome }}</td>
                <td class="px-5 py-3.5">
                  <span class="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    {{ d.funcao }}
                  </span>
                </td>
                <td class="px-5 py-3.5 text-xs text-slate-600 dark:text-slate-300">{{ d.jornada }}</td>
                <td class="px-5 py-3.5 text-xs font-semibold text-slate-800 dark:text-slate-200">{{ d.cargaSemanalHoras }} h</td>
              </tr>
            } @empty {
              <tr><td colspan="4" class="px-5 py-10 text-center text-xs text-slate-400">Sem colaboradores cadastrados.</td></tr>
            }
          </tbody>
        </table>
      </div>
      <p class="mt-3 text-[11px] text-slate-400">Por função: @for (f of q.porFuncao | keyvalue; track f.key) { {{ f.key }} ({{ f.value.colaboradores }}) · }</p>
    }

    <!-- Histórico de Relatórios Assinados Emitidos -->
    @if (aba() === 'documentos') {
      <div class="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/90">
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div>
            <h3 class="text-sm font-semibold text-slate-900 dark:text-white">Documentos Assinados Digitalmente</h3>
            <p class="text-[11px] text-slate-500 dark:text-slate-400">Cada PDF ou planilha recebe assinatura criptográfica Ed25519 + SHA-256 e código público de verificação.</p>
          </div>
          <span class="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
            {{ historico().length }} emitidos
          </span>
        </div>
        <table class="w-full min-w-[760px] text-left text-xs">
          <thead class="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            <tr>
              <th class="px-5 py-3">Emitido em</th>
              <th class="px-5 py-3">Código</th>
              <th class="px-5 py-3">Formato</th>
              <th class="px-5 py-3">Escopo</th>
              <th class="px-5 py-3">Emissor</th>
              <th class="px-5 py-3">Hash SHA-256</th>
              <th class="px-5 py-3 text-right">Verificação</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 dark:divide-slate-800/80">
            @for (h of historico(); track h.id) {
              <tr class="transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                <td class="whitespace-nowrap px-5 py-3.5 tabular-nums text-slate-500 dark:text-slate-400">{{ h.emitidoEm | date: 'dd/MM/yy HH:mm' }}</td>
                <td class="whitespace-nowrap px-5 py-3.5 font-mono font-semibold text-slate-900 dark:text-white">{{ h.codigo }}</td>
                <td class="px-5 py-3.5">
                  <span class="inline-flex whitespace-nowrap rounded-md px-2 py-0.5 font-mono text-[10.5px] font-semibold"
                        [class]="h.formato === 'XLSX' ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'">
                    {{ h.formato === 'XLSX' ? 'XLSX' : 'PDF' }}
                  </span>
                </td>
                <td class="px-5 py-3.5 text-slate-700 dark:text-slate-300">{{ rotuloTipo(h.tipo) }}</td>
                <td class="px-5 py-3.5 text-slate-600 dark:text-slate-300">{{ h.emitidoPorNome }}</td>
                <td class="px-5 py-3.5 font-mono text-[11px] text-slate-400" [title]="h.hashSha256">{{ h.hashSha256.slice(0, 16) }}…</td>
                <td class="px-5 py-3.5 text-right">
                  <a [routerLink]="['/validar', h.codigo]" target="_blank" rel="noopener"
                     class="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition-colors hover:border-emerald-300 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    Validar QR
                    <svg class="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
                  </a>
                </td>
              </tr>
            } @empty {
              <tr><td colspan="7" class="px-5 py-10 text-center text-xs text-slate-400">Nenhum documento assinado emitido ainda. Use os botões acima para baixar em PDF ou Planilha (.xlsx).</td></tr>
            }
          </tbody>
        </table>
      </div>
    }`,
})
export class Relatorios {
  private api = inject(Api);
  private http = inject(HttpClient);
  auth = inject(Auth);

  aba = signal<'emissoes' | 'equipe' | 'documentos'>('emissoes');
  escopoExportacao: TipoRel = 'COMPLETO';
  em = signal<RelEmissoes | null>(null);
  eq = signal<RelEquipe | null>(null);
  historico = signal<RelatorioAssinadoItem[]>([]);
  exportando = signal<FormatoRel | null>(null);
  ultimoEmitido = signal<{ codigo: string; hashSha256: string; formato: FormatoRel } | null>(null);
  erro = signal('');

  Math = Math;
  precoLitro = computed(() => this.auth.empresa()?.tarifas?.combustivelPorLitro ?? 6.19);
  custoCombustivel = computed(() => {
    const meses = this.em()?.meses ?? [];
    const litros = meses.reduce((t, m) => t + (m.litros ?? 0), 0);
    return litros * this.precoLitro();
  });

  mesesGrafico = computed(() => {
    const meses = (this.em()?.meses ?? []).slice(0, 6).reverse();
    const preco = this.precoLitro();
    const maxCo2 = Math.max(1, ...meses.flatMap((m) => [m.co2Kg ?? 0, m.reducaoCo2Kg ?? 0]));
    const maxDist = Math.max(1, ...meses.map((m) => m.distanciaKm ?? 0));
    const custos = meses.map((m) => (m.litros ?? 0) * preco);
    const maxCusto = Math.max(1, ...custos);
    return meses.map((m, i) => {
      const [ano, mes] = (m.periodo || '').split('-');
      const custoComb = custos[i];
      return {
        periodo: m.periodo,
        rotulo: mes && ano ? `${mes}/${ano.slice(2)}` : m.periodo,
        co2Kg: m.co2Kg ?? 0,
        reducaoCo2Kg: m.reducaoCo2Kg ?? 0,
        distanciaKm: m.distanciaKm ?? 0,
        custoComb,
        pctCo2: Math.round(((m.co2Kg ?? 0) / maxCo2) * 86),
        pctEvitado: Math.round(((m.reducaoCo2Kg ?? 0) / maxCo2) * 86),
        pctDist: Math.round(((m.distanciaKm ?? 0) / maxDist) * 86),
        pctCusto: Math.round((custoComb / maxCusto) * 86),
      };
    });
  });

  donutFuncoes = computed(() => {
    const porFuncao = this.eq()?.porFuncao ?? {};
    const entradas = Object.entries(porFuncao);
    const total = entradas.reduce((s, [, v]) => s + (v.colaboradores ?? 0), 0) || 1;
    const cores = ['#10b981', '#3b82f6', '#f59e0b', '#8b5cf6', '#06b6d4', '#ec4899'];
    const circ = 2 * Math.PI * 46;
    let acumulado = 0;
    return entradas.map(([funcao, v], idx) => {
      const qtd = v.colaboradores ?? 0;
      const frac = qtd / total;
      const len = frac * circ;
      const offset = -acumulado;
      acumulado += len;
      return {
        funcao,
        qtd,
        horas: v.horasSemanais ?? 0,
        pct: Math.round(frac * 100),
        cor: cores[idx % cores.length],
        dashArray: `${len.toFixed(1)} ${(circ - len).toFixed(1)}`,
        dashOffset: offset.toFixed(1),
      };
    });
  });

  constructor() {
    const falha = (e: unknown) => this.erro.set(mensagemErro(e));
    this.api.get<RelEmissoes>('relatorios/emissoes').subscribe({ next: (r) => this.em.set(r), error: falha });
    this.api.get<RelEquipe>('relatorios/equipe').subscribe({ next: (r) => this.eq.set(r), error: falha });
    this.carregarHistorico();
  }

  rotuloTipo(t: TipoRel) {
    if (t === 'EMISSOES') return 'Emissões & Custos';
    if (t === 'EQUIPE') return 'Equipe';
    return 'Completo';
  }

  carregarHistorico() {
    this.api.list<RelatorioAssinadoItem>('relatorios/historico').subscribe({
      next: (r) => this.historico.set(r),
      error: () => {},
    });
  }

  exportar(formato: FormatoRel) {
    this.exportando.set(formato);
    this.erro.set('');
    const endpoint = formato === 'XLSX' ? '/api/relatorios/planilha' : '/api/relatorios/pdf';
    const ext = formato === 'XLSX' ? 'xlsx' : 'pdf';
    const tipo = this.escopoExportacao;

    this.http.post(endpoint, { tipo }, { observe: 'response', responseType: 'blob' }).subscribe({
      next: (resp) => {
        const blob = resp.body;
        const codigo = resp.headers.get('X-Opten-Codigo') || '';
        const hashSha256 = resp.headers.get('X-Opten-Hash-Sha256') || '';
        if (blob) {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `opten-relatorio-${tipo.toLowerCase()}-${(codigo || 'assinado').toLowerCase()}.${ext}`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
        if (codigo) this.ultimoEmitido.set({ codigo, hashSha256, formato });
        this.exportando.set(null);
        this.carregarHistorico();
      },
      error: (e) => {
        this.erro.set(mensagemErro(e));
        this.exportando.set(null);
      },
    });
  }
}
