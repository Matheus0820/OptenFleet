import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { mensagemErro } from '../core/api';
import { Auth } from '../core/auth';
import { FaturaItem, PlanoCatalogo, PlanoEmpresa, ResumoAssinaturaResposta } from '../core/models';
import { Alerta, Modal } from '../shared/ui';

@Component({
  selector: 'app-assinatura',
  imports: [FormsModule, DecimalPipe, DatePipe, Alerta, Modal],
  template: `
    <div class="space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 class="text-xl font-bold tracking-tight text-slate-900 dark:text-white">Assinatura, Planos & Faturamento</h2>
          <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Acompanhe suas cotas, faça upgrade instantâneo e consulte o histórico de faturas (Pix, Boleto ou Cartão).</p>
        </div>

        @if (resumo(); as r) {
          <div class="flex flex-wrap items-center gap-2.5">
            <span class="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
              <span class="h-1.5 w-1.5 rounded-full" [class]="r.modoGateway === 'ASAAS' ? 'bg-emerald-500' : 'bg-blue-500'"></span>
              {{ r.modoGateway === 'ASAAS' ? 'Asaas Conectado' : 'Modo Simulado' }}
            </span>

            <!-- Toggle Mensal / Anual -->
            <div class="inline-flex rounded-lg border border-slate-200 bg-white p-1 text-xs font-semibold dark:border-slate-800 dark:bg-slate-900">
              <button type="button" (click)="ciclo.set('MENSAL')"
                      class="rounded-md px-3 py-1.5 transition-colors"
                      [class]="ciclo() === 'MENSAL' ? 'bg-slate-900 text-white dark:bg-emerald-600' : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'">
                Mensal
              </button>
              <button type="button" (click)="ciclo.set('ANUAL')"
                      class="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors"
                      [class]="ciclo() === 'ANUAL' ? 'bg-emerald-600 text-white' : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'">
                Anual
                <span class="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">até -{{ r.descontoAnualPct }}%</span>
              </button>
            </div>
          </div>
        }
      </div>

      <app-alerta [texto]="erro()" />
      <app-alerta [texto]="sucesso()" tipo="aviso" />

      @if (resumo(); as r) {
        <!-- Card de Status Atual + Cotas -->
        <div class="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/90">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400">Plano Atual da Empresa</p>
              <div class="mt-1 flex flex-wrap items-center gap-2">
                <span class="text-xl font-bold tracking-tight text-slate-900 dark:text-white">Opt.en {{ r.empresa.plano }}</span>
                <span class="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <span class="h-1.5 w-1.5 rounded-full" [class]="r.empresa.status === 'ATIVA' ? 'bg-emerald-500' : 'bg-amber-500'"></span>
                  {{ r.empresa.status }}
                </span>
                @if (r.empresa.status === 'TRIAL' && r.empresa.diasRestantesTrial > 0) {
                  <span class="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                    {{ r.empresa.diasRestantesTrial }} dia(s) restante(s) no Trial
                  </span>
                }
              </div>
            </div>
            @if (r.empresa.billing?.proximaCobrancaEm) {
              <p class="text-xs tabular-nums text-slate-500 dark:text-slate-400">
                Próxima renovação: <strong class="text-slate-700 dark:text-slate-200">{{ r.empresa.billing?.proximaCobrancaEm | date: 'dd/MM/yyyy' }}</strong>
              </p>
            }
          </div>

          <div class="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-3 dark:border-slate-800">
            <div class="rounded-lg bg-slate-50/80 px-3.5 py-2.5 dark:bg-slate-800/50">
              <p class="text-[11px] text-slate-500 dark:text-slate-400">Limite de veículos</p>
              <p class="mt-0.5 text-sm font-bold tabular-nums text-slate-900 dark:text-white">{{ r.empresa.limites.maxVeiculos }} veículos</p>
            </div>
            <div class="rounded-lg bg-slate-50/80 px-3.5 py-2.5 dark:bg-slate-800/50">
              <p class="text-[11px] text-slate-500 dark:text-slate-400">Usuários com login</p>
              <p class="mt-0.5 text-sm font-bold tabular-nums text-slate-900 dark:text-white">{{ r.empresa.limites.maxUsuarios }} usuários</p>
            </div>
            <div class="rounded-lg bg-slate-50/80 px-3.5 py-2.5 dark:bg-slate-800/50">
              <p class="text-[11px] text-slate-500 dark:text-slate-400">Rotas otimizadas / mês</p>
              <p class="mt-0.5 text-sm font-bold tabular-nums text-slate-900 dark:text-white">{{ r.empresa.limites.maxRotasMes }} rotas</p>
            </div>
          </div>
        </div>

        <!-- Grade dos 4 Planos (Gratuito + Starter + Pro + Enterprise) -->
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          @for (p of r.planos; track p.id) {
            <div class="relative flex flex-col justify-between rounded-xl border bg-white p-5 transition-colors dark:bg-slate-900/90"
                 [class]="p.destaque ? 'border-emerald-500 ring-1 ring-emerald-500/20' : 'border-slate-200 dark:border-slate-800'">
              <div>
                <div class="flex items-center justify-between gap-2">
                  <h3 class="text-sm font-bold text-slate-900 dark:text-white">{{ p.nome }}</h3>
                  @if (r.empresa.plano === p.id && r.empresa.status === 'ATIVA') {
                    <span class="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10.5px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">Plano Atual</span>
                  } @else if (p.gratuito) {
                    <span class="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10.5px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">Sem assinatura</span>
                  } @else if (p.destaque) {
                    <span class="rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10.5px] font-semibold text-white">Mais Popular</span>
                  }
                </div>
                <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">{{ p.tagline }}</p>

                <div class="mt-4 flex items-baseline gap-1 tabular-nums">
                  <span class="text-xs font-semibold text-slate-400">R$</span>
                  <span class="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                    {{ p.gratuito ? 0 : (ciclo() === 'ANUAL' ? p.precoAnualMensal : p.precoMensal) }}
                  </span>
                  <span class="text-xs text-slate-400">/mês</span>
                </div>
                @if (p.gratuito) {
                  <p class="mt-1 text-[11px] text-slate-500 dark:text-slate-400">Grátis para sempre · sem cartão</p>
                } @else if (ciclo() === 'ANUAL') {
                  <p class="mt-1 text-[11px] font-medium tabular-nums text-emerald-600 dark:text-emerald-400">
                    Anual: R$ {{ p.precoAnualTotal | number: '1.0-0' }} · economize R$ {{ (p.economiaAnualReais ?? 0) | number: '1.0-0' }}/ano (-{{ p.descontoAnualPct ?? r.descontoAnualPct }}%)
                  </p>
                } @else {
                  <p class="mt-1 text-[11px] text-slate-400">Sem fidelidade · cancele quando quiser</p>
                }

                <ul class="mt-4 space-y-2 border-t border-slate-100 pt-4 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
                  @for (rec of p.recursos; track rec) {
                    <li class="flex items-start gap-2">
                      <svg class="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
                      <span>{{ rec }}</span>
                    </li>
                  }
                </ul>
              </div>

              @if (p.gratuito) {
                <button type="button" (click)="ativarGratuito()"
                        [disabled]="processando() || (r.empresa.plano === 'Gratuito' && r.empresa.status === 'ATIVA')"
                        class="mt-5 w-full rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  {{ r.empresa.plano === 'Gratuito' && r.empresa.status === 'ATIVA' ? 'Plano Gratuito Ativo' : 'Usar Plano Gratuito' }}
                </button>
              } @else {
                <button type="button" (click)="abrirCheckout(p)"
                        class="mt-5 w-full justify-center"
                        [class]="p.destaque ? 'btn-primary' : 'btn-dark'">
                  {{ r.empresa.plano === p.id && r.empresa.status === 'ATIVA' ? 'Renovar / Alterar Ciclo' : 'Assinar Plano ' + p.nome }}
                </button>
              }
            </div>
          }
        </div>

        <!-- Histórico de Faturas -->
        <div class="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/90">
          <div class="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <h3 class="text-sm font-semibold text-slate-900 dark:text-white">Histórico de Cobranças & Faturas</h3>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full min-w-[680px] text-left text-xs">
              <thead class="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                <tr>
                  <th class="px-5 py-3">Data</th>
                  <th class="px-5 py-3">Plano / Ciclo</th>
                  <th class="px-5 py-3">Pagamento</th>
                  <th class="px-5 py-3">Valor</th>
                  <th class="px-5 py-3">Status</th>
                  <th class="px-5 py-3 text-right">Ação</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 dark:divide-slate-800/80">
                @for (fat of r.faturas; track fat.id) {
                  <tr class="transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td class="px-5 py-3.5 tabular-nums text-slate-500">{{ fat.createdAt | date: 'dd/MM/yyyy HH:mm' }}</td>
                    <td class="px-5 py-3.5 font-semibold text-slate-900 dark:text-white">{{ fat.plano }} · {{ fat.ciclo }}</td>
                    <td class="px-5 py-3.5 text-slate-600 dark:text-slate-300">{{ fat.formaPagamento }} ({{ fat.provedor }})</td>
                    <td class="px-5 py-3.5 font-semibold tabular-nums text-slate-900 dark:text-white">R$ {{ fat.valorReais | number: '1.2-2' }}</td>
                    <td class="px-5 py-3.5">
                      <span class="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[10.5px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        <span class="h-1.5 w-1.5 rounded-full"
                              [class]="fat.status === 'PAGA' ? 'bg-emerald-500' : fat.status === 'PENDENTE' ? 'bg-amber-500' : 'bg-red-500'"></span>
                        {{ fat.status }}
                      </span>
                    </td>
                    <td class="px-5 py-3.5 text-right">
                      @if (fat.status === 'PENDENTE') {
                        <button type="button" (click)="verFatura(fat)" class="font-semibold text-emerald-600 hover:underline dark:text-emerald-400">
                          Pagar / Detalhes
                        </button>
                      } @else if (fat.pagaEm) {
                        <span class="text-[11px] tabular-nums text-slate-400">Pago em {{ fat.pagaEm | date: 'dd/MM/yyyy' }}</span>
                      }
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="6" class="px-5 py-10 text-center text-xs text-slate-400">Nenhuma fatura gerada ainda.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      }
    </div>

    <!-- MODAL CHECKOUT / PAGAMENTO -->
    @if (planoModal(); as pm) {
      <app-modal [titulo]="'Assinar Plano ' + pm.nome"
                 [subtitulo]="'Ciclo ' + ciclo() + ' · Valor: R$ ' + (ciclo() === 'ANUAL' ? pm.precoAnualTotal : pm.precoMensal)"
                 (fechar)="planoModal.set(null)">
        @if (!faturaGerada()) {
          <form class="space-y-4" (ngSubmit)="gerarCobranca(pm.id)">
            <div>
              <label class="label">Forma de pagamento</label>
              <div class="grid grid-cols-3 gap-2">
                @for (fp of formas; track fp.id) {
                  <button type="button" (click)="formaPagamento = fp.id"
                          class="rounded-2xl border p-3 text-center transition"
                          [class]="formaPagamento === fp.id ? 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200' : 'border-gray-200 text-gray-600 dark:border-gray-700 dark:text-gray-300'">
                    <p class="text-xs font-black">{{ fp.nome }}</p>
                    <p class="mt-0.5 text-[10px] opacity-70">{{ fp.obs }}</p>
                  </button>
                }
              </div>
            </div>
            <div class="rounded-2xl bg-gray-50 p-3.5 text-xs text-gray-600 dark:bg-gray-800/60 dark:text-gray-300">
              <p class="font-bold text-gray-800 dark:text-white">Ativação imediata após confirmação</p>
              <p class="mt-1">Assim que o pagamento for confirmado, as novas quotas ({{ pm.limites.maxVeiculos }} veículos, {{ pm.limites.maxUsuarios }} usuários, {{ pm.limites.maxRotasMes }} rotas/mês) são liberadas automaticamente.</p>
            </div>
            <button type="submit" class="btn-primary w-full justify-center" [disabled]="processando()">
              {{ processando() ? 'Gerando cobrança…' : 'Gerar Cobrança' }}
            </button>
          </form>
        } @else {
          @if (faturaGerada(); as fat) {
            <div class="space-y-4">
              <div class="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
                <p class="font-black">Cobrança gerada ({{ fat.formaPagamento }}) · R$ {{ fat.valorReais | number: '1.2-2' }}</p>
                <p class="mt-1 opacity-85">Vencimento: {{ fat.vencimentoEm | date: 'dd/MM/yyyy' }} · Provedor: {{ fat.provedor }}</p>
              </div>

              @if (fat.pixCopiaECola) {
                <div>
                  <label class="label">Pix Copia e Cola</label>
                  <div class="flex gap-2">
                    <input class="input font-mono text-[11px]" [value]="fat.pixCopiaECola" readonly />
                    <button type="button" (click)="copiar(fat.pixCopiaECola)" class="btn-dark shrink-0 px-3!">Copiar</button>
                  </div>
                </div>
              }
              @if (fat.linhaDigitavel) {
                <div>
                  <label class="label">Linha digitável do Boleto</label>
                  <div class="flex gap-2">
                    <input class="input font-mono text-[11px]" [value]="fat.linhaDigitavel" readonly />
                    <button type="button" (click)="copiar(fat.linhaDigitavel)" class="btn-dark shrink-0 px-3!">Copiar</button>
                  </div>
                </div>
              }
              @if (fat.urlFatura) {
                <a [href]="fat.urlFatura" target="_blank" rel="noopener noreferrer" class="btn-primary w-full justify-center">
                  Abrir fatura oficial no Asaas
                </a>
              }

              @if (fat.provedor === 'SIMULADO' && fat.status === 'PENDENTE') {
                <div class="border-t border-gray-100 pt-4 dark:border-gray-800">
                  <p class="mb-2 text-[11px] text-gray-400">Ambiente em Modo Simulado: clique abaixo para testar a confirmação automática de pagamento e upgrade de quotas.</p>
                  <button type="button" (click)="simularPagamento(fat.id)" [disabled]="processando()"
                          class="btn-primary w-full justify-center">
                    {{ processando() ? 'Confirmando…' : 'Simular pagamento aprovado (Sandbox)' }}
                  </button>
                </div>
              }
            </div>
          }
        }
      </app-modal>
    }
  `,
})
export class AssinaturaPage implements OnInit {
  private http = inject(HttpClient);
  private auth = inject(Auth);

  resumo = signal<ResumoAssinaturaResposta | null>(null);
  ciclo = signal<'MENSAL' | 'ANUAL'>('MENSAL');
  erro = signal('');
  sucesso = signal('');
  processando = signal(false);

  planoModal = signal<PlanoCatalogo | null>(null);
  faturaGerada = signal<FaturaItem | null>(null);
  formaPagamento: 'PIX' | 'BOLETO' | 'CARTAO' = 'PIX';

  formas: { id: 'PIX' | 'BOLETO' | 'CARTAO'; nome: string; obs: string }[] = [
    { id: 'PIX', nome: 'Pix', obs: 'Aprovação rápida' },
    { id: 'BOLETO', nome: 'Boleto', obs: 'Até 2 dias úteis' },
    { id: 'CARTAO', nome: 'Cartão', obs: 'Recorrente' },
  ];

  ngOnInit() {
    this.carregar();
  }

  carregar() {
    this.http.get<ResumoAssinaturaResposta>('/api/billing/assinatura').subscribe({
      next: (r) => this.resumo.set(r),
      error: (e) => this.erro.set(mensagemErro(e)),
    });
  }

  abrirCheckout(p: PlanoCatalogo) {
    this.erro.set('');
    this.faturaGerada.set(null);
    this.formaPagamento = 'PIX';
    this.planoModal.set(p);
  }

  ativarGratuito() {
    this.processando.set(true);
    this.erro.set('');
    this.sucesso.set('');
    this.http.post<ResumoAssinaturaResposta>('/api/billing/plano-gratuito', {}).subscribe({
      next: (r) => {
        this.processando.set(false);
        this.resumo.set(r);
        this.sucesso.set('Plano Gratuito ativado sem necessidade de assinatura! Limites ajustados (2 veículos, 1 usuário, 5 rotas/mês).');
        this.auth.sincronizarPerfil().subscribe({ error: () => {} });
      },
      error: (e) => {
        this.processando.set(false);
        this.erro.set(mensagemErro(e));
      },
    });
  }

  verFatura(fat: FaturaItem) {
    const p = this.resumo()?.planos.find((x) => x.id === fat.plano) ?? null;
    if (!p) return;
    this.ciclo.set(fat.ciclo);
    this.faturaGerada.set(fat);
    this.planoModal.set(p);
  }

  gerarCobranca(plano: PlanoEmpresa) {
    this.processando.set(true);
    this.erro.set('');
    this.http.post<{ fatura: FaturaItem }>('/api/billing/checkout', {
      plano,
      ciclo: this.ciclo(),
      formaPagamento: this.formaPagamento,
    }).subscribe({
      next: (r) => {
        this.processando.set(false);
        this.faturaGerada.set(r.fatura);
        this.carregar();
      },
      error: (e) => {
        this.processando.set(false);
        this.erro.set(mensagemErro(e));
      },
    });
  }

  simularPagamento(faturaId: string) {
    this.processando.set(true);
    this.erro.set('');
    this.http.post<{ fatura: FaturaItem; resumo: ResumoAssinaturaResposta }>(`/api/billing/faturas/${faturaId}/simular-pagamento`, {}).subscribe({
      next: (r) => {
        this.processando.set(false);
        this.resumo.set(r.resumo);
        this.planoModal.set(null);
        this.sucesso.set(`Pagamento confirmado! Plano ${r.fatura.plano} ativado e quotas atualizadas.`);
        this.auth.sincronizarPerfil().subscribe({ error: () => {} });
      },
      error: (e) => {
        this.processando.set(false);
        this.erro.set(mensagemErro(e));
      },
    });
  }

  copiar(texto: string) {
    navigator.clipboard?.writeText(texto).then(() => this.sucesso.set('Código copiado para a área de transferência!')).catch(() => {});
  }
}
