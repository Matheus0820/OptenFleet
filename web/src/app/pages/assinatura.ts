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
    <div class="space-y-6">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 class="text-lg font-bold text-gray-800 dark:text-white">Assinatura, Planos & Faturamento</h2>
          <p class="text-xs text-gray-400">Gerencie seu plano, faça upgrade instantâneo de quotas e acompanhe o histórico de faturas (Pix, Boleto ou Cartão).</p>
        </div>

        @if (resumo(); as r) {
          <div class="flex flex-wrap items-center gap-2">
            <span class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold"
                  [class]="r.modoGateway === 'ASAAS'
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'">
              <span class="h-2 w-2 rounded-full" [class]="r.modoGateway === 'ASAAS' ? 'bg-emerald-500' : 'bg-blue-500'"></span>
              {{ r.modoGateway === 'ASAAS' ? 'Gateway Asaas Conectado' : 'Modo Simulado (Sandbox Local)' }}
            </span>

            <!-- Toggle Mensal / Anual -->
            <div class="inline-flex rounded-xl border border-gray-200 bg-white p-1 text-xs font-bold dark:border-gray-700 dark:bg-gray-900">
              <button type="button" (click)="ciclo.set('MENSAL')"
                      class="rounded-lg px-3 py-1.5 transition"
                      [class]="ciclo() === 'MENSAL' ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900' : 'text-gray-500'">
                Mensal
              </button>
              <button type="button" (click)="ciclo.set('ANUAL')"
                      class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition"
                      [class]="ciclo() === 'ANUAL' ? 'bg-emerald-600 text-white' : 'text-gray-500'">
                Anual
                <span class="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-black text-emerald-800">até -{{ r.descontoAnualPct }}%</span>
              </button>
            </div>
          </div>
        }
      </div>

      <app-alerta [texto]="erro()" />
      <app-alerta [texto]="sucesso()" tipo="aviso" />

      @if (resumo(); as r) {
        <!-- Card de Status Atual -->
        <div class="card flex flex-wrap items-center justify-between gap-4 p-6">
          <div class="space-y-1">
            <p class="label mb-0">Plano Atual da Empresa</p>
            <div class="flex flex-wrap items-center gap-2.5">
              <span class="text-2xl font-black" style="color: var(--brand-secondary)">Opt.en {{ r.empresa.plano }}</span>
              <span class="badge">{{ r.empresa.status }}</span>
              @if (r.empresa.status === 'TRIAL' && r.empresa.diasRestantesTrial > 0) {
                <span class="rounded-full bg-amber-50 px-3 py-1 text-[11px] font-bold text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                  {{ r.empresa.diasRestantesTrial }} dia(s) restante(s) no Trial gratuito
                </span>
              }
            </div>
            <p class="text-xs text-gray-400">
              Cotas ativas: <strong>{{ r.empresa.limites.maxVeiculos }} veículos</strong> · <strong>{{ r.empresa.limites.maxUsuarios }} usuários</strong> · <strong>{{ r.empresa.limites.maxRotasMes }} rotas/mês</strong>
              @if (r.empresa.billing?.proximaCobrancaEm) {
                · Próxima renovação: {{ r.empresa.billing?.proximaCobrancaEm | date: 'dd/MM/yyyy' }}
              }
            </p>
          </div>
        </div>

        <!-- Grade dos 4 Planos (Gratuito + Starter + Pro + Enterprise) -->
        <div class="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
          @for (p of r.planos; track p.id) {
            <div class="card relative flex flex-col justify-between p-6 transition-all"
                 [class]="p.destaque ? 'border-2 border-emerald-500/80 ring-4 ring-emerald-500/10' : ''">
              <div>
                <div class="flex items-center justify-between gap-2">
                  <h3 class="text-base font-black text-gray-900 dark:text-white">{{ p.nome }}</h3>
                  @if (r.empresa.plano === p.id && r.empresa.status === 'ATIVA') {
                    <span class="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-black text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200">Plano Atual</span>
                  } @else if (p.gratuito) {
                    <span class="rounded-full bg-gray-100 px-2.5 py-0.5 text-[10px] font-black text-gray-600 dark:bg-gray-800 dark:text-gray-300">Sem assinatura</span>
                  } @else if (p.destaque) {
                    <span class="rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-black text-white">Mais Popular</span>
                  }
                </div>
                <p class="mt-1 text-xs text-gray-400">{{ p.tagline }}</p>

                <div class="mt-4 flex items-baseline gap-1">
                  <span class="text-xs font-bold text-gray-400">R$</span>
                  <span class="text-4xl font-black text-gray-900 dark:text-white">
                    {{ p.gratuito ? 0 : (ciclo() === 'ANUAL' ? p.precoAnualMensal : p.precoMensal) }}
                  </span>
                  <span class="text-xs font-semibold text-gray-400">/mês</span>
                </div>
                @if (p.gratuito) {
                  <p class="mt-0.5 text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                    Grátis para sempre · sem cartão
                  </p>
                } @else if (ciclo() === 'ANUAL') {
                  <p class="mt-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                    Anual: R$ {{ p.precoAnualTotal | number: '1.0-0' }} · economize R$ {{ (p.economiaAnualReais ?? 0) | number: '1.0-0' }}/ano (-{{ p.descontoAnualPct ?? r.descontoAnualPct }}%)
                  </p>
                } @else {
                  <p class="mt-0.5 text-[11px] text-gray-400">Sem fidelidade · cancele quando quiser</p>
                }

                <ul class="mt-5 space-y-2.5 border-t border-gray-100 pt-4 text-xs text-gray-600 dark:border-gray-800 dark:text-gray-300">
                  @for (rec of p.recursos; track rec) {
                    <li class="flex items-start gap-2">
                      <svg class="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
                      <span>{{ rec }}</span>
                    </li>
                  }
                </ul>
              </div>

              @if (p.gratuito) {
                <button type="button" (click)="ativarGratuito()"
                        [disabled]="processando() || (r.empresa.plano === 'Gratuito' && r.empresa.status === 'ATIVA')"
                        class="mt-6 w-full rounded-xl border border-gray-200 px-4 py-2.5 text-xs font-bold text-gray-700 transition hover:border-emerald-400 hover:text-emerald-700 disabled:opacity-50 dark:border-gray-700 dark:text-gray-200">
                  {{ r.empresa.plano === 'Gratuito' && r.empresa.status === 'ATIVA' ? 'Plano Gratuito Ativo' : 'Usar Plano Gratuito' }}
                </button>
              } @else {
                <button type="button" (click)="abrirCheckout(p)"
                        class="mt-6 w-full justify-center"
                        [class]="p.destaque ? 'btn-primary' : 'btn-dark'">
                  {{ r.empresa.plano === p.id && r.empresa.status === 'ATIVA' ? 'Renovar / Alterar Ciclo' : 'Assinar Plano ' + p.nome }}
                </button>
              }
            </div>
          }
        </div>

        <!-- Histórico de Faturas -->
        <div class="card overflow-hidden">
          <div class="border-b border-gray-100 px-6 py-4 dark:border-gray-800">
            <h3 class="text-sm font-bold text-gray-800 dark:text-white">Histórico de Cobranças & Faturas</h3>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full min-w-[680px] text-left text-xs">
              <thead class="bg-gray-50 text-[10px] font-black uppercase tracking-widest text-gray-400 dark:bg-gray-800">
                <tr>
                  <th class="th">Data</th>
                  <th class="th">Plano / Ciclo</th>
                  <th class="th">Pagamento</th>
                  <th class="th">Valor</th>
                  <th class="th">Status</th>
                  <th class="th text-right">Ação</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-gray-50 dark:divide-gray-800">
                @for (fat of r.faturas; track fat.id) {
                  <tr class="hover:bg-gray-50/50 dark:hover:bg-gray-800/40">
                    <td class="px-6 py-3.5 text-gray-500">{{ fat.createdAt | date: 'dd/MM/yyyy HH:mm' }}</td>
                    <td class="px-6 py-3.5 font-bold text-gray-800 dark:text-white">{{ fat.plano }} · {{ fat.ciclo }}</td>
                    <td class="px-6 py-3.5 text-gray-600 dark:text-gray-300">{{ fat.formaPagamento }} ({{ fat.provedor }})</td>
                    <td class="px-6 py-3.5 font-black text-gray-900 dark:text-white">R$ {{ fat.valorReais | number: '1.2-2' }}</td>
                    <td class="px-6 py-3.5">
                      <span class="rounded-full px-2.5 py-0.5 text-[10px] font-black"
                            [class]="fat.status === 'PAGA' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : fat.status === 'PENDENTE' ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                              : 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300'">
                        {{ fat.status }}
                      </span>
                    </td>
                    <td class="px-6 py-3.5 text-right">
                      @if (fat.status === 'PENDENTE') {
                        <button type="button" (click)="verFatura(fat)" class="font-bold text-emerald-600 hover:underline dark:text-emerald-400">
                          Pagar / Detalhes
                        </button>
                      } @else if (fat.pagaEm) {
                        <span class="text-[11px] text-gray-400">Pago em {{ fat.pagaEm | date: 'dd/MM/yyyy' }}</span>
                      }
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="6" class="px-6 py-8 text-center text-gray-400">Nenhuma fatura gerada ainda.</td></tr>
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
