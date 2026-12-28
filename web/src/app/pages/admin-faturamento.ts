import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { mensagemErro } from '../core/api';
import { AdminFaturamentoRelatorio } from '../core/models';
import { Alerta } from '../shared/ui';

interface FatiaDonut {
  rotulo: string;
  valorReais: number;
  quantidade: number;
  percentual: number;
  cor: string;
  dashArray: string;
  dashOffset: number;
}

const CIRC = 2 * Math.PI * 56; // ~351.86

function montarFatias(itens: { rotulo: string; valorReais: number; quantidade: number; percentual: number; cor: string }[]): FatiaDonut[] {
  const total = itens.reduce((t, i) => t + i.valorReais, 0);
  if (total <= 0) return [];
  let acum = 0;
  return itens
    .filter((i) => i.valorReais > 0)
    .map((i) => {
      const len = (i.valorReais / total) * CIRC;
      const offset = -acum;
      acum += len;
      return {
        ...i,
        dashArray: `${len.toFixed(2)} ${(CIRC - len).toFixed(2)}`,
        dashOffset: Number(offset.toFixed(2)),
      };
    });
}

@Component({
  selector: 'app-admin-faturamento',
  imports: [FormsModule, DecimalPipe, DatePipe, Alerta],
  template: `
    <div class="space-y-6">
      <!-- Barra de Competência + Exportações PDF / Excel -->
      <div class="card flex flex-wrap items-end justify-between gap-4 p-5">
        <div class="flex flex-wrap items-end gap-3">
          <div>
            <label class="label" for="mesFat">Mês de competência</label>
            <input id="mesFat" type="month" class="input w-48!" name="mesFat"
                   [ngModel]="mesSelecionado()" (ngModelChange)="aoMudarMes($event)" />
          </div>
          <button type="button" (click)="irParaMesOffset(0)"
                  class="rounded-xl border border-gray-200 px-3 py-2.5 text-xs font-bold text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800">
            Mês atual
          </button>
          <button type="button" (click)="irParaMesOffset(-1)"
                  class="rounded-xl border border-gray-200 px-3 py-2.5 text-xs font-bold text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800">
            Mês anterior
          </button>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <button type="button" (click)="exportar('pdf')" [disabled]="exportando() === 'pdf' || carregando()"
                  class="btn-primary py-2.5!">
            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M12 18v-6m-3 3 3 3 3-3"/></svg>
            {{ exportando() === 'pdf' ? 'Gerando PDF…' : 'Exportar PDF' }}
          </button>
          <button type="button" (click)="exportar('planilha')" [disabled]="exportando() === 'planilha' || carregando()"
                  class="btn-dark py-2.5!">
            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/></svg>
            {{ exportando() === 'planilha' ? 'Gerando Excel…' : 'Exportar Planilha (.xlsx)' }}
          </button>
        </div>
      </div>

      <app-alerta [texto]="erro()" />
      <app-alerta [texto]="sucesso()" tipo="aviso" />

      @if (rel(); as r) {
        <!-- 4 KPIs Executivos -->
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div class="card p-5">
            <p class="label">Faturamento do Mês ({{ r.rotuloMes }})</p>
            <p class="mt-1 text-2xl font-black text-gray-900 dark:text-white">R$ {{ r.kpis.faturamentoMesReais | number: '1.2-2' }}</p>
            <div class="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
              <span class="whitespace-nowrap rounded-full px-2 py-0.5 font-black"
                    [class]="r.kpis.variacaoMesAnteriorPct >= 0
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                      : 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300'">
                {{ r.kpis.variacaoMesAnteriorPct >= 0 ? '+' : '' }}{{ r.kpis.variacaoMesAnteriorPct }}% vs mês ant.
              </span>
              <span class="whitespace-nowrap text-gray-400">{{ r.kpis.faturasPagas }} paga(s)</span>
            </div>
          </div>

          <div class="card p-5">
            <p class="label">MRR Estimado (Recorrente)</p>
            <p class="mt-1 text-2xl font-black text-emerald-600 dark:text-emerald-400">R$ {{ r.kpis.mrrEstimadoReais | number: '1.2-2' }}</p>
            <p class="mt-1.5 text-[11px] text-gray-400">{{ r.kpis.empresasPagantes }} pagante(s) · {{ r.kpis.empresasGratuitas }} gratuita(s)/trial</p>
          </div>

          <div class="card p-5">
            <p class="label">Ticket Médio</p>
            <p class="mt-1 text-2xl font-black text-gray-900 dark:text-white">R$ {{ r.kpis.ticketMedioReais | number: '1.2-2' }}</p>
            <p class="mt-1.5 text-[11px] text-gray-400">Média por cobrança liquidada</p>
          </div>

          <div class="card p-5">
            <p class="label">Pendente / Em Aberto</p>
            <p class="mt-1 text-2xl font-black text-amber-600 dark:text-amber-400">R$ {{ r.kpis.valorPendenteReais | number: '1.2-2' }}</p>
            <p class="mt-1.5 text-[11px] text-gray-400">{{ r.kpis.faturasPendentes }} fatura(s) aguardando pagamento</p>
          </div>
        </div>

        <!-- 2 GRÁFICOS DE PIZZA (DONUT) LADO A LADO: POR PLANO E POR FIDELIDADE -->
        <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <!-- Pizza 1: Por Tipo de Plano -->
          <div class="card p-6">
            <h3 class="text-sm font-black text-gray-800 dark:text-white">Faturamento por Tipo de Plano</h3>
            <p class="text-xs text-gray-400">Participação de Starter, Pro e Enterprise na receita paga de {{ r.rotuloMes }}.</p>

            <div class="mt-5 flex flex-col items-center gap-6 sm:flex-row">
              <div class="relative h-40 w-40 shrink-0">
                <svg viewBox="0 0 144 144" class="h-full w-full -rotate-90">
                  <circle cx="72" cy="72" r="56" fill="none" stroke="currentColor" stroke-width="20" class="text-gray-100 dark:text-gray-800" />
                  @for (f of fatiasPlano(); track f.rotulo) {
                    <circle cx="72" cy="72" r="56" fill="none"
                            [attr.stroke]="f.cor"
                            stroke-width="20"
                            [attr.stroke-dasharray]="f.dashArray"
                            [attr.stroke-dashoffset]="f.dashOffset" />
                  }
                </svg>
                <div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span class="text-[9px] font-black uppercase tracking-wider text-gray-400">Total</span>
                  <span class="text-xs font-black text-gray-900 dark:text-white">R$ {{ formatarCurto(r.kpis.faturamentoMesReais) }}</span>
                </div>
              </div>

              <div class="w-full flex-1 space-y-2.5">
                @for (p of r.porPlano; track p.plano) {
                  <div class="flex items-center justify-between gap-2 rounded-xl bg-gray-50/80 px-3 py-2 text-xs dark:bg-gray-800/50">
                    <div class="flex items-center gap-2">
                      <span class="h-3 w-3 shrink-0 rounded-full" [style.backgroundColor]="p.cor"></span>
                      <span class="font-bold text-gray-800 dark:text-white">{{ p.plano }}</span>
                      <span class="text-[10px] text-gray-400">({{ p.quantidade }})</span>
                    </div>
                    <div class="shrink-0 whitespace-nowrap text-right">
                      <span class="font-black text-gray-900 dark:text-white">R$ {{ p.valorReais | number: '1.2-2' }}</span>
                      <span class="ml-1.5 text-[10px] font-bold text-gray-400">{{ p.percentual }}%</span>
                    </div>
                  </div>
                }
              </div>
            </div>
          </div>

          <!-- Pizza 2: Por Tipo de Fidelidade (Mensal x Anual) -->
          <div class="card p-6">
            <h3 class="text-sm font-black text-gray-800 dark:text-white">Faturamento por Tipo de Fidelidade</h3>
            <p class="text-xs text-gray-400">Comparativo entre assinaturas Mensais e Anuais em {{ r.rotuloMes }}.</p>

            <div class="mt-5 flex flex-col items-center gap-6 sm:flex-row">
              <div class="relative h-40 w-40 shrink-0">
                <svg viewBox="0 0 144 144" class="h-full w-full -rotate-90">
                  <circle cx="72" cy="72" r="56" fill="none" stroke="currentColor" stroke-width="20" class="text-gray-100 dark:text-gray-800" />
                  @for (f of fatiasFidelidade(); track f.rotulo) {
                    <circle cx="72" cy="72" r="56" fill="none"
                            [attr.stroke]="f.cor"
                            stroke-width="20"
                            [attr.stroke-dasharray]="f.dashArray"
                            [attr.stroke-dashoffset]="f.dashOffset" />
                  }
                </svg>
                <div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span class="text-[9px] font-black uppercase tracking-wider text-gray-400">Total</span>
                  <span class="text-xs font-black text-gray-900 dark:text-white">R$ {{ formatarCurto(r.kpis.faturamentoMesReais) }}</span>
                </div>
              </div>

              <div class="w-full flex-1 space-y-2.5">
                @for (c of r.porFidelidade; track c.ciclo) {
                  <div class="flex items-center justify-between gap-2 rounded-xl bg-gray-50/80 px-3 py-2.5 text-xs dark:bg-gray-800/50">
                    <div class="flex items-center gap-2">
                      <span class="h-3 w-3 shrink-0 rounded-full" [style.backgroundColor]="c.cor"></span>
                      <span class="font-bold text-gray-800 dark:text-white">{{ c.rotulo }}</span>
                      <span class="text-[10px] text-gray-400">({{ c.quantidade }})</span>
                    </div>
                    <div class="shrink-0 whitespace-nowrap text-right">
                      <span class="font-black text-gray-900 dark:text-white">R$ {{ c.valorReais | number: '1.2-2' }}</span>
                      <span class="ml-1.5 text-[10px] font-bold text-gray-400">{{ c.percentual }}%</span>
                    </div>
                  </div>
                }
              </div>
            </div>
          </div>
        </div>

        <!-- GRÁFICO DE EVOLUÇÃO MENSAL (ÚLTIMOS 6 MESES — BARRAS EMPILHADAS + LINHA DE TENDÊNCIA) -->
        <div class="card p-6">
          <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 class="text-sm font-black text-gray-800 dark:text-white">Evolução Mensal do Faturamento (Últimos 6 Meses)</h3>
              <p class="text-xs text-gray-400">Receita paga mês a mês separada por fidelidade Mensal e Anual com curva de tendência.</p>
            </div>
            <div class="flex items-center gap-4 text-[11px] font-bold text-gray-500 dark:text-gray-300">
              <span class="inline-flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-sm bg-emerald-600"></span> Anual</span>
              <span class="inline-flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-sm bg-amber-500"></span> Mensal</span>
              <span class="inline-flex items-center gap-1.5"><span class="h-0.5 w-4 bg-slate-800 dark:bg-emerald-300"></span> Tendência</span>
            </div>
          </div>

          <div class="w-full overflow-x-auto">
            <svg viewBox="0 0 660 240" class="h-60 w-full min-w-[540px]">
              <!-- Linhas horizontais de grade -->
              @for (g of [0, 1, 2, 3, 4]; track g) {
                <line x1="48" [attr.y1]="28 + g * 42" x2="640" [attr.y2]="28 + g * 42"
                      stroke="currentColor" stroke-dasharray="3 3" stroke-width="1"
                      class="text-gray-200 dark:text-gray-800" />
              }

              <!-- Barras empilhadas (Anual na base + Mensal no topo) -->
              @for (b of barrasEvolucao(); track b.periodo) {
                <g>
                  @if (b.hAnual > 0) {
                    <rect [attr.x]="b.x" [attr.y]="b.yAnual" width="46" [attr.height]="b.hAnual" rx="4" fill="#059669" />
                  }
                  @if (b.hMensal > 0) {
                    <rect [attr.x]="b.x" [attr.y]="b.yMensal" width="46" [attr.height]="b.hMensal" rx="4" fill="#f59e0b" />
                  }
                  <text [attr.x]="b.cx" [attr.y]="b.yTopo - 14" text-anchor="middle"
                        class="fill-gray-700 text-[10px] font-bold dark:fill-gray-200">
                    R$ {{ formatarCurto(b.totalReais) }}
                  </text>
                  <text [attr.x]="b.cx" y="216" text-anchor="middle"
                        class="fill-gray-500 text-[11px] font-bold dark:fill-gray-400">
                    {{ b.rotulo }}
                  </text>
                </g>
              }

              <!-- Linha de tendência conectando os topos -->
              @if (linhaTendencia()) {
                <polyline [attr.points]="linhaTendencia()" fill="none" stroke="#0f172a" stroke-width="2.2" class="dark:stroke-emerald-300" />
                @for (b of barrasEvolucao(); track b.periodo) {
                  <circle [attr.cx]="b.cx" [attr.cy]="b.yTopo" r="4" fill="#10b981" stroke="#ffffff" stroke-width="1.8" />
                }
              }
            </svg>
          </div>
        </div>

        <!-- TABELA DETALHADA DAS FATURAS DO MÊS -->
        <div class="card overflow-hidden">
          <div class="flex items-center justify-between border-b border-gray-100 px-6 py-4 dark:border-gray-800">
            <h3 class="text-sm font-bold text-gray-800 dark:text-white">Detalhamento das Faturas ({{ r.rotuloMes }})</h3>
            <span class="text-xs font-bold text-gray-400">{{ r.faturasMes.length }} registro(s)</span>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full min-w-[700px] text-left text-xs">
              <thead class="bg-gray-50 text-[10px] font-black uppercase tracking-widest text-gray-400 dark:bg-gray-800">
                <tr>
                  <th class="th">Empresa</th>
                  <th class="th">Plano</th>
                  <th class="th">Fidelidade</th>
                  <th class="th">Forma Pagto</th>
                  <th class="th">Data</th>
                  <th class="th">Status</th>
                  <th class="th text-right">Valor</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-gray-50 dark:divide-gray-800">
                @for (f of r.faturasMes; track f.id) {
                  <tr class="hover:bg-gray-50/50 dark:hover:bg-gray-800/40">
                    <td class="px-6 py-3 font-bold text-gray-800 dark:text-white">{{ f.empresaNome }}</td>
                    <td class="px-6 py-3">{{ f.plano }}</td>
                    <td class="px-6 py-3">
                      <span class="rounded-full px-2 py-0.5 text-[10px] font-bold"
                            [class]="f.ciclo === 'ANUAL' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300' : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'">
                        {{ f.ciclo === 'ANUAL' ? 'Anual' : 'Mensal' }}
                      </span>
                    </td>
                    <td class="px-6 py-3 text-gray-500">{{ f.formaPagamento }}</td>
                    <td class="px-6 py-3 text-gray-500">{{ (f.pagaEm || f.createdAt) | date: 'dd/MM/yyyy' }}</td>
                    <td class="px-6 py-3">
                      <span class="rounded-full px-2 py-0.5 text-[10px] font-black"
                            [class]="f.status === 'PAGA' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : f.status === 'PENDENTE' ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                              : 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300'">
                        {{ f.status }}
                      </span>
                    </td>
                    <td class="px-6 py-3 text-right font-black text-gray-900 dark:text-white">R$ {{ f.valorReais | number: '1.2-2' }}</td>
                  </tr>
                } @empty {
                  <tr><td colspan="7" class="px-6 py-8 text-center text-gray-400">Nenhuma fatura registrada nesta competência.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      } @else if (carregando()) {
        <p class="text-sm text-gray-400">Carregando relatório de faturamento…</p>
      }
    </div>
  `,
})
export class AdminFaturamento implements OnInit {
  private http = inject(HttpClient);

  mesSelecionado = signal(new Date().toISOString().slice(0, 7));
  rel = signal<AdminFaturamentoRelatorio | null>(null);
  carregando = signal(false);
  exportando = signal<'pdf' | 'planilha' | null>(null);
  erro = signal('');
  sucesso = signal('');

  fatiasPlano = computed(() =>
    montarFatias((this.rel()?.porPlano ?? []).map((p) => ({
      rotulo: p.plano,
      valorReais: p.valorReais,
      quantidade: p.quantidade,
      percentual: p.percentual,
      cor: p.cor,
    }))),
  );

  fatiasFidelidade = computed(() =>
    montarFatias((this.rel()?.porFidelidade ?? []).map((c) => ({
      rotulo: c.rotulo,
      valorReais: c.valorReais,
      quantidade: c.quantidade,
      percentual: c.percentual,
      cor: c.cor,
    }))),
  );

  barrasEvolucao = computed(() => {
    const lista = this.rel()?.evolucaoMensal ?? [];
    if (!lista.length) return [];
    const maxVal = Math.max(100, ...lista.map((m) => m.totalReais));
    const baseY = 196;
    const alturaMax = 144;
    return lista.map((m, idx) => {
      const x = 68 + idx * 96;
      const hAnual = Math.round((m.anualReais / maxVal) * alturaMax);
      const hMensal = Math.round((m.mensalReais / maxVal) * alturaMax);
      const yAnual = baseY - hAnual;
      const yMensal = yAnual - hMensal;
      return {
        ...m,
        x,
        cx: x + 23,
        hAnual,
        hMensal,
        yAnual,
        yMensal,
        yTopo: yMensal,
      };
    });
  });

  linhaTendencia = computed(() => {
    const b = this.barrasEvolucao();
    if (b.length < 2) return '';
    return b.map((item) => `${item.cx},${item.yTopo}`).join(' ');
  });

  ngOnInit() {
    this.carregar();
  }

  formatarCurto(v: number) {
    if (v >= 1000) return `${(v / 1000).toFixed(1).replace('.', ',')}k`;
    return Math.round(v).toLocaleString('pt-BR');
  }

  aoMudarMes(ym: string) {
    if (!ym) return;
    this.mesSelecionado.set(ym);
    this.carregar();
  }

  irParaMesOffset(offset: number) {
    const d = new Date();
    const alvo = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + offset, 1));
    const ym = `${alvo.getUTCFullYear()}-${String(alvo.getUTCMonth() + 1).padStart(2, '0')}`;
    this.aoMudarMes(ym);
  }

  carregar() {
    this.carregando.set(true);
    this.erro.set('');
    const params = new HttpParams().set('mes', this.mesSelecionado());
    this.http.get<AdminFaturamentoRelatorio>('/api/admin/faturamento', { params }).subscribe({
      next: (r) => { this.rel.set(r); this.carregando.set(false); },
      error: (e) => { this.erro.set(mensagemErro(e)); this.carregando.set(false); },
    });
  }

  exportar(tipo: 'pdf' | 'planilha') {
    this.exportando.set(tipo);
    this.erro.set('');
    this.sucesso.set('');
    const params = new HttpParams().set('mes', this.mesSelecionado());
    const ext = tipo === 'pdf' ? 'pdf' : 'xlsx';
    this.http.get(`/api/admin/faturamento/${tipo}`, { params, responseType: 'blob' }).subscribe({
      next: (blob) => {
        this.exportando.set(null);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `opten-faturamento-${this.mesSelecionado()}.${ext}`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        this.sucesso.set(tipo === 'pdf' ? 'Relatório de faturamento em PDF baixado!' : 'Planilha de faturamento (.xlsx) baixada!');
      },
      error: (e) => {
        this.exportando.set(null);
        this.erro.set(mensagemErro(e));
      },
    });
  }
}
