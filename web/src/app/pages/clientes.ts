import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, mensagemErro } from '../core/api';
import { Auth } from '../core/auth';
import { Cliente, TipoServico, VeiculoPrioritario } from '../core/models';
import { Alerta, ConfirmModal, Modal } from '../shared/ui';

const vazio = () => ({
  nome: '',
  tipoServicoId: '' as string | null,
  tipoServico: 'Instalação',
  urlMaps: '',
  latitude: null as number | null,
  longitude: null as number | null,
  demanda: 1,
  tempoServicoMin: null as number | null,
  prazoDias: null as number | null,
  janelaInicio: 8,
  janelaFim: 17,
});

@Component({
  selector: 'app-clientes',
  imports: [FormsModule, RouterLink, Alerta, Modal, ConfirmModal],
  template: `
    <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="text-xl font-bold tracking-tight text-slate-900 dark:text-white">Clientes a Atender</h2>
        <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Vincule cada ponto a um tipo de serviço com janela de atendimento, duração e prioridade de veículo.</p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        @if (auth.temPermissao('clientes:gerenciar')) {
          <a routerLink="/servicos" class="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
            Tipos de Serviço
          </a>
          <button class="btn-primary" type="button" (click)="abrir()">
            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
            Novo Cliente
          </button>
        }
      </div>
    </div>

    <app-alerta [texto]="erro()" />

    <!-- Faixa compacta de 4 micro-KPIs -->
    <div class="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
      <div class="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900/90">
        <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400">Total de clientes</p>
        <p class="mt-1 text-xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">{{ itens().length }}</p>
        <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">Pontos geolocalizados</p>
      </div>
      <div class="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900/90">
        <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400">Duração média</p>
        <p class="mt-1 text-xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">{{ tempoMedioMin() }} min</p>
        <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">Por atendimento em campo</p>
      </div>
      <div class="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900/90">
        <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400">Prioridade elétrica</p>
        <p class="mt-1 text-xl font-bold tracking-tight tabular-nums text-emerald-600 dark:text-emerald-400">{{ comPrioridadeEletrica() }}</p>
        <p class="mt-0.5 text-[11px] text-emerald-600/80 dark:text-emerald-400/80">Frota zero emissão</p>
      </div>
      <div class="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900/90">
        <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400">Com prazo SLA</p>
        <p class="mt-1 text-xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">{{ comPrazo() }}</p>
        <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">Priorizados no roteiro</p>
      </div>
    </div>

    <!-- Barra de busca e filtros -->
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div class="relative w-full max-w-xs">
        <svg class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
        <input type="text"
               class="input py-2! pl-9! text-xs!"
               [ngModel]="busca()"
               (ngModelChange)="busca.set($event)"
               placeholder="Buscar cliente ou tipo de serviço…" />
      </div>
      <div class="flex flex-wrap items-center gap-1.5">
        <button type="button" (click)="filtroServico.set('TODOS')"
                class="rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors"
                [class]="filtroServico() === 'TODOS'
                  ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-500 dark:bg-emerald-600'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'">
          Todos ({{ itens().length }})
        </button>
        @for (s of servicos(); track s.id) {
          <button type="button" (click)="filtroServico.set(s.nome)"
                  class="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors"
                  [class]="filtroServico() === s.nome
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-500 dark:bg-emerald-600'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'">
            <span class="h-1.5 w-1.5 rounded-full" [style.backgroundColor]="s.cor"></span>
            {{ s.nome }}
          </button>
        }
      </div>
    </div>

    <div class="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/90">
      <table class="w-full min-w-[760px] text-left text-sm">
        <thead class="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          <tr>
            <th class="px-5 py-3">Cliente</th>
            <th class="px-5 py-3">Serviço</th>
            <th class="px-5 py-3">Atendimento</th>
            <th class="px-5 py-3">Janela</th>
            <th class="px-5 py-3">Mapa</th>
            @if (auth.temPermissao('clientes:gerenciar')) { <th class="px-5 py-3 text-right">Ações</th> }
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100 dark:divide-slate-800/80">
          @for (c of itensFiltrados(); track c.id) {
            <tr class="transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
              <td class="px-5 py-3.5">
                <p class="font-semibold text-slate-900 dark:text-white">{{ c.nome }}</p>
                <p class="mt-0.5 text-[11px] tabular-nums text-slate-400">{{ c.latitude }}, {{ c.longitude }}</p>
              </td>
              <td class="px-5 py-3.5">
                <div class="flex flex-wrap items-center gap-1.5">
                  <span class="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    <span class="h-1.5 w-1.5 rounded-full" [style.backgroundColor]="c.corServico || '#10b981'"></span>
                    {{ c.tipoServico }}
                  </span>
                  @if (c.veiculoPrioritario && c.veiculoPrioritario !== 'INDIFERENTE') {
                    <span class="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      @switch (c.veiculoPrioritario) {
                        @case ('ELETRICO') { <svg class="h-3 w-3 shrink-0 text-emerald-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8Z"/></svg> }
                        @case ('CARGA') { <svg class="h-3 w-3 shrink-0 text-amber-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5M12 22V12"/></svg> }
                        @case ('PESSOAS') { <svg class="h-3 w-3 shrink-0 text-blue-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg> }
                      }
                      {{ rotuloPrioridade(c.veiculoPrioritario) }}
                    </span>
                  }
                </div>
              </td>
              <td class="px-5 py-3.5 text-xs tabular-nums text-slate-600 dark:text-slate-300">
                <span class="font-semibold text-slate-800 dark:text-slate-200">{{ c.tempoServicoMin }} min</span>
                <span class="text-slate-400"> · demanda {{ c.demanda }}@if (c.prazoDias) { · prazo {{ c.prazoDias }}d }</span>
              </td>
              <td class="px-5 py-3.5 text-xs font-medium tabular-nums text-slate-600 dark:text-slate-300">{{ c.janelaInicio }}h–{{ c.janelaFim }}h</td>
              <td class="px-5 py-3.5">
                <a [href]="c.urlMaps" target="_blank" rel="noopener noreferrer"
                   class="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300">
                  Abrir mapa
                  <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
                </a>
              </td>
              @if (auth.temPermissao('clientes:gerenciar')) {
                <td class="px-5 py-3.5 text-right">
                  <div class="inline-flex items-center gap-1">
                    <button class="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
                            type="button" title="Editar cliente" [attr.aria-label]="'Editar ' + c.nome" (click)="editar(c)">
                      <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>
                    </button>
                    <button class="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                            type="button" title="Remover cliente" [attr.aria-label]="'Remover ' + c.nome" (click)="pedirRemocao(c)">
                      <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6"/></svg>
                    </button>
                  </div>
                </td>
              }
            </tr>
          } @empty {
            <tr>
              <td colspan="6" class="px-5 py-10 text-center text-xs text-slate-400">
                {{ busca() || filtroServico() !== 'TODOS' ? 'Nenhum cliente encontrado com os filtros aplicados.' : 'Nenhum cliente cadastrado.' }}
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>

    @if (aberto()) {
      <app-modal [titulo]="editandoId() ? 'Editar Cliente' : 'Novo Cliente'" (fechar)="aberto.set(false)">
        <form class="grid grid-cols-1 gap-4 sm:grid-cols-2" (ngSubmit)="salvar()">
          <div class="sm:col-span-2">
            <label class="label" for="nome">Nome</label>
            <input id="nome" class="input" name="nome" [(ngModel)]="f.nome" required />
          </div>
          <div class="sm:col-span-2">
            <label class="label" for="tipo">Tipo de serviço</label>
            <select id="tipo" class="input" name="tipo" [ngModel]="f.tipoServicoId" (ngModelChange)="aoMudarServico($event)">
              @for (s of servicos(); track s.id) {
                <option [value]="s.id">{{ s.nome }} ({{ s.duracaoPadraoMin }} min · demanda {{ s.demandaCargaPadrao }})</option>
              }
            </select>
            @if (servicoSelecionado(); as ss) {
              <p class="mt-1 text-[11px] text-gray-400">
                Padrão: {{ ss.duracaoPadraoMin }} min · {{ rotuloPrioridade(ss.veiculoPrioritario) }} · equipe mín. {{ ss.equipeMinima.quantidade }}
              </p>
            }
          </div>
          <div class="sm:col-span-2">
            <label class="label" for="url">URL do Google Maps</label>
            <input id="url" class="input" type="url" name="url" [(ngModel)]="f.urlMaps" required placeholder="https://www.google.com/maps/place/…/@-5.84,-35.19,17z" />
            <p class="mt-1 text-[11px] text-gray-400">Use o link completo (as coordenadas são extraídas dele). Links curtos exigem lat/long abaixo.</p>
          </div>
          <div><label class="label" for="lat">Latitude (opcional)</label><input id="lat" class="input" type="number" step="any" name="lat" [(ngModel)]="f.latitude" /></div>
          <div><label class="label" for="lng">Longitude (opcional)</label><input id="lng" class="input" type="number" step="any" name="lng" [(ngModel)]="f.longitude" /></div>
          <div><label class="label" for="tempo">Tempo de serviço (min)</label><input id="tempo" class="input" type="number" min="5" name="tempo" [(ngModel)]="f.tempoServicoMin" placeholder="Usa padrão do serviço" /></div>
          <div><label class="label" for="prazo">Prazo (dias úteis)</label><input id="prazo" class="input" type="number" min="1" name="prazo" [(ngModel)]="f.prazoDias" placeholder="Sem prazo" /></div>
          <div><label class="label" for="dem">Demanda</label><input id="dem" class="input" type="number" min="1" name="dem" [(ngModel)]="f.demanda" /></div>
          <div class="grid grid-cols-2 gap-3">
            <div><label class="label" for="ji">Início (h)</label><input id="ji" class="input" type="number" min="0" max="23" name="ji" [(ngModel)]="f.janelaInicio" /></div>
            <div><label class="label" for="jf">Fim (h)</label><input id="jf" class="input" type="number" min="1" max="24" name="jf" [(ngModel)]="f.janelaFim" /></div>
          </div>
          <div class="space-y-3 sm:col-span-2">
            <app-alerta [texto]="erroModal()" />
            <button class="btn-primary w-full justify-center" type="submit" [disabled]="salvando()">
              {{ salvando() ? 'Salvando…' : (editandoId() ? 'Atualizar cliente' : 'Salvar cliente') }}
            </button>
          </div>
        </form>
      </app-modal>
    }

    @if (alvoRemocao(); as c) {
      <app-confirmar titulo="Remover cliente"
                     [mensagem]="'Deseja remover o cliente ' + c.nome + '? Esta ação não pode ser desfeita.'"
                     [carregando]="removendo()"
                     (cancelar)="alvoRemocao.set(null)"
                     (confirmar)="confirmarRemocao()" />
    }
  `,
})
export class Clientes {
  private api = inject(Api);
  auth = inject(Auth);
  itens = signal<Cliente[]>([]);
  servicos = signal<TipoServico[]>([]);
  erro = signal('');
  erroModal = signal('');
  aberto = signal(false);
  salvando = signal(false);
  editandoId = signal<string | null>(null);
  alvoRemocao = signal<Cliente | null>(null);
  removendo = signal(false);
  busca = signal('');
  filtroServico = signal('TODOS');
  f = vazio();

  tempoMedioMin = computed(() => {
    const arr = this.itens();
    return arr.length ? Math.round(arr.reduce((s, c) => s + (c.tempoServicoMin || 0), 0) / arr.length) : 0;
  });
  comPrioridadeEletrica = computed(() => this.itens().filter((c) => c.veiculoPrioritario === 'ELETRICO').length);
  comPrazo = computed(() => this.itens().filter((c) => !!c.prazoDias).length);

  itensFiltrados = computed(() => {
    const q = this.busca().trim().toLowerCase();
    const srv = this.filtroServico();
    return this.itens().filter((c) => {
      if (srv !== 'TODOS' && c.tipoServico !== srv) return false;
      if (!q) return true;
      return `${c.nome} ${c.tipoServico}`.toLowerCase().includes(q);
    });
  });

  constructor() { this.carregar(); }

  carregar() {
    this.api.list<Cliente>('clientes').subscribe({
      next: (r) => this.itens.set(r),
      error: (e) => this.erro.set(mensagemErro(e)),
    });
    this.api.list<TipoServico>('servicos').subscribe({
      next: (r) => this.servicos.set(r.filter((s) => s.ativo !== false)),
      error: () => {},
    });
  }

  servicoSelecionado() {
    return this.servicos().find((s) => s.id === this.f.tipoServicoId) ?? null;
  }

  rotuloPrioridade(p?: VeiculoPrioritario) {
    switch (p) {
      case 'ELETRICO': return 'Elétrico';
      case 'CARGA': return 'Carga';
      case 'PESSOAS': return 'Pessoas';
      default: return 'Veículo livre';
    }
  }

  aoMudarServico(servicoId: string) {
    this.f.tipoServicoId = servicoId;
    const srv = this.servicos().find((s) => s.id === servicoId);
    if (srv) {
      this.f.tipoServico = srv.nome;
      this.f.tempoServicoMin = srv.duracaoPadraoMin;
      this.f.demanda = srv.demandaCargaPadrao;
    }
  }

  abrir() {
    this.editandoId.set(null);
    this.f = vazio();
    const primeiro = this.servicos()[0];
    if (primeiro) {
      this.f.tipoServicoId = primeiro.id;
      this.f.tipoServico = primeiro.nome;
      this.f.tempoServicoMin = primeiro.duracaoPadraoMin;
      this.f.demanda = primeiro.demandaCargaPadrao;
    }
    this.erroModal.set('');
    this.aberto.set(true);
  }

  editar(c: Cliente) {
    this.editandoId.set(c.id);
    const encontrado = this.servicos().find((s) => s.id === c.tipoServicoId || s.nome.toLowerCase() === c.tipoServico.toLowerCase());
    this.f = {
      nome: c.nome,
      tipoServicoId: encontrado?.id ?? c.tipoServicoId ?? null,
      tipoServico: c.tipoServico,
      urlMaps: c.urlMaps,
      latitude: c.latitude,
      longitude: c.longitude,
      demanda: c.demanda,
      tempoServicoMin: c.tempoServicoMin,
      prazoDias: c.prazoDias ?? null,
      janelaInicio: c.janelaInicio,
      janelaFim: c.janelaFim,
    };
    this.erroModal.set('');
    this.aberto.set(true);
  }

  salvar() {
    this.salvando.set(true);
    this.erroModal.set('');
    const id = this.editandoId();
    const corpo = Object.fromEntries(Object.entries(this.f).filter(([, v]) => v !== null && v !== ''));
    const req = id ? this.api.update('clientes', id, corpo) : this.api.create('clientes', corpo);
    req.subscribe({
      next: () => { this.aberto.set(false); this.salvando.set(false); this.carregar(); },
      error: (e) => { this.erroModal.set(mensagemErro(e)); this.salvando.set(false); },
    });
  }

  pedirRemocao(c: Cliente) { this.alvoRemocao.set(c); }

  confirmarRemocao() {
    const c = this.alvoRemocao();
    if (!c) return;
    this.removendo.set(true);
    this.api.remove('clientes', c.id).subscribe({
      next: () => { this.removendo.set(false); this.alvoRemocao.set(null); this.carregar(); },
      error: (e) => { this.removendo.set(false); this.alvoRemocao.set(null); this.erro.set(mensagemErro(e)); },
    });
  }
}
