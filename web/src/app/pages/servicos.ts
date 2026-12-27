import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, mensagemErro } from '../core/api';
import { Auth } from '../core/auth';
import { IconeServico, TipoServico, VeiculoPrioritario } from '../core/models';
import { Alerta, ConfirmModal, Modal } from '../shared/ui';

const FUNCOES = ['Ajudante', 'Técnico', 'Engenheiro', 'Estagiário'];
const HABILIDADES_SUGERIDAS = ['NR-10', 'NR-35', 'Inversor', 'Telhado', 'Vistoria', 'Alta Tensão', 'Manutenção Preventiva'];
const CORES_SUGERIDAS = ['#10b981', '#2563eb', '#f59e0b', '#8b5cf6', '#ef4444', '#06b6d4', '#ec4899', '#14b8a6'];
const ICONES: { id: IconeServico; rotulo: string }[] = [
  { id: 'wrench', rotulo: 'Chave (Manutenção)' },
  { id: 'sun', rotulo: 'Solar (Instalação)' },
  { id: 'bolt', rotulo: 'Elétrico (Energia)' },
  { id: 'clipboard', rotulo: 'Prancheta (Vistoria)' },
  { id: 'truck', rotulo: 'Logística (Carga)' },
  { id: 'shield', rotulo: 'Segurança (Inspeção)' },
];
const VEICULOS_PRIORITARIOS: { id: VeiculoPrioritario; rotulo: string; dica: string }[] = [
  { id: 'INDIFERENTE', rotulo: 'Indiferente', dica: 'Qualquer veículo disponível' },
  { id: 'CARGA', rotulo: 'Maior Carga (Insumos)', dica: 'Prioriza caminhonetes e furgões de carga' },
  { id: 'PESSOAS', rotulo: 'Maior Equipe (Pessoas)', dica: 'Prioriza vans com mais assentos' },
  { id: 'ELETRICO', rotulo: 'Veículo Elétrico (Zero CO₂)', dica: 'Prioriza frota elétrica para menor custo e emissão' },
];

const formularioVazio = () => ({
  nome: '',
  descricao: '',
  cor: '#10b981',
  icone: 'wrench' as IconeServico,
  duracaoPadraoMin: 60,
  demandaCargaPadrao: 1,
  veiculoPrioritario: 'INDIFERENTE' as VeiculoPrioritario,
  equipeQuantidade: 1,
  funcoesObrigatorias: [] as string[],
  habilidadesObrigatorias: [] as string[],
  ativo: true,
});

@Component({
  selector: 'app-servicos',
  imports: [FormsModule, Alerta, Modal, ConfirmModal],
  template: `
    <div class="mb-6 flex flex-wrap items-center justify-between gap-4">
      <div>
        <h2 class="text-lg font-bold text-gray-800 dark:text-white">Tipos de Serviço</h2>
        <p class="text-xs text-gray-400">Personalize serviços com duração padrão, prioridade de veículo (carga, equipe ou elétrico) e certificações mínimas.</p>
      </div>
      @if (auth.temPermissao('clientes:gerenciar')) {
        <button class="btn-primary" type="button" (click)="abrir()">+ Novo Tipo de Serviço</button>
      }
    </div>

    <app-alerta [texto]="erro()" />

    <div class="mt-4 grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
      @for (s of itens(); track s.id) {
        <div class="card flex flex-col justify-between rounded-[28px] p-6 transition-shadow hover:shadow-md">
          <div>
            <div class="mb-4 flex items-start justify-between gap-3">
              <div class="flex items-center gap-3">
                <div class="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-white shadow-sm"
                     [style.backgroundColor]="s.cor">
                  <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    @switch (s.icone) {
                      @case ('sun') { <circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41"/> }
                      @case ('bolt') { <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8Z"/> }
                      @case ('clipboard') { <rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M9 12h6M9 16h4"/> }
                      @case ('truck') { <path d="M3 6h11v12H3zM14 10h4l3 3v5h-7z"/><circle cx="7.5" cy="18" r="1.5"/><circle cx="17.5" cy="18" r="1.5"/> }
                      @case ('shield') { <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/> }
                      @default { <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76Z"/> }
                    }
                  </svg>
                </div>
                <div class="min-w-0">
                  <h3 class="truncate text-base font-black text-gray-800 dark:text-white">{{ s.nome }}</h3>
                  <span class="mt-0.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold"
                        [class]="classePrioridade(s.veiculoPrioritario)">
                    @switch (s.veiculoPrioritario) {
                      @case ('ELETRICO') { <svg class="h-3 w-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8Z"/></svg> }
                      @case ('CARGA') { <svg class="h-3 w-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5M12 22V12"/></svg> }
                      @case ('PESSOAS') { <svg class="h-3 w-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg> }
                    }
                    {{ rotuloPrioridade(s.veiculoPrioritario) }}
                  </span>
                </div>
              </div>
              @if (auth.temPermissao('clientes:gerenciar')) {
                <div class="flex items-center gap-1">
                  <button class="p-1.5 text-gray-400 transition-colors hover:text-emerald-600 dark:hover:text-emerald-400" type="button" [attr.aria-label]="'Editar ' + s.nome" (click)="editar(s)">
                    <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>
                  </button>
                  <button class="p-1.5 text-red-300 transition-colors hover:text-red-500" type="button" [attr.aria-label]="'Remover ' + s.nome" (click)="alvoRemocao.set(s)">
                    <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6"/></svg>
                  </button>
                </div>
              }
            </div>

            @if (s.descricao) {
              <p class="mb-4 text-xs leading-relaxed text-gray-500 dark:text-gray-400">{{ s.descricao }}</p>
            }

            <div class="grid grid-cols-3 gap-2 rounded-2xl bg-gray-50/80 p-3 text-center dark:bg-gray-800/60">
              <div>
                <p class="text-[10px] font-bold uppercase tracking-wider text-gray-400">Duração</p>
                <p class="text-sm font-black text-gray-800 dark:text-white">{{ s.duracaoPadraoMin }} min</p>
              </div>
              <div>
                <p class="text-[10px] font-bold uppercase tracking-wider text-gray-400">Carga</p>
                <p class="text-sm font-black text-gray-800 dark:text-white">{{ s.demandaCargaPadrao }} un.</p>
              </div>
              <div>
                <p class="text-[10px] font-bold uppercase tracking-wider text-gray-400">Equipe mín.</p>
                <p class="text-sm font-black text-gray-800 dark:text-white">{{ s.equipeMinima.quantidade }} pess.</p>
              </div>
            </div>
          </div>

          <div class="mt-4 space-y-2 border-t border-gray-100 pt-3.5 dark:border-gray-800">
            @if (s.equipeMinima.funcoesObrigatorias.length) {
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="text-[10px] font-bold uppercase text-gray-400">Funções:</span>
                @for (fn of s.equipeMinima.funcoesObrigatorias; track fn) {
                  <span class="rounded-lg bg-gray-100 px-2 py-0.5 text-[10px] font-bold text-gray-600 dark:bg-gray-800 dark:text-gray-300">{{ fn }}</span>
                }
              </div>
            }
            @if (s.equipeMinima.habilidadesObrigatorias.length) {
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="text-[10px] font-bold uppercase text-gray-400">Skills:</span>
                @for (hb of s.equipeMinima.habilidadesObrigatorias; track hb) {
                  <span class="rounded-lg bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">{{ hb }}</span>
                }
              </div>
            }
          </div>
        </div>
      } @empty {
        <div class="card col-span-full p-8 text-center text-sm text-gray-400">Nenhum tipo de serviço cadastrado.</div>
      }
    </div>

    @if (aberto()) {
      <app-modal [titulo]="editandoId() ? 'Editar Tipo de Serviço' : 'Novo Tipo de Serviço'"
                 subtitulo="Configure duração padrão, veículo prioritário e requisitos de equipe para a otimização de rotas."
                 largura="largo"
                 (fechar)="aberto.set(false)">
        <form class="space-y-4" (ngSubmit)="salvar()">
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div class="sm:col-span-2">
              <label class="label" for="servNome">Nome do serviço</label>
              <input id="servNome" class="input" name="servNome" [(ngModel)]="f.nome" required minlength="2" maxlength="60" placeholder="Ex.: Vistoria Técnica, Limpeza de Painéis…" />
            </div>
            <div class="sm:col-span-2">
              <label class="label" for="servDesc">Descrição (opcional)</label>
              <input id="servDesc" class="input" name="servDesc" [(ngModel)]="f.descricao" maxlength="240" placeholder="Breve descrição das atividades realizadas em campo" />
            </div>

            <div>
              <label class="label" for="servDur">Duração padrão (min)</label>
              <input id="servDur" class="input" type="number" min="5" max="600" name="servDur" [(ngModel)]="f.duracaoPadraoMin" required />
            </div>
            <div>
              <label class="label" for="servDem">Demanda de carga padrão (un.)</label>
              <input id="servDem" class="input" type="number" min="1" max="100" name="servDem" [(ngModel)]="f.demandaCargaPadrao" required />
            </div>

            <div>
              <label class="label" for="servVeic">Veículo prioritário</label>
              <select id="servVeic" class="input" name="servVeic" [(ngModel)]="f.veiculoPrioritario">
                @for (vp of veiculosPrioritarios; track vp.id) {
                  <option [value]="vp.id">{{ vp.rotulo }}</option>
                }
              </select>
            </div>
            <div>
              <label class="label" for="servIcone">Ícone</label>
              <select id="servIcone" class="input" name="servIcone" [(ngModel)]="f.icone">
                @for (ic of icones; track ic.id) {
                  <option [value]="ic.id">{{ ic.rotulo }}</option>
                }
              </select>
            </div>
          </div>

          <!-- Cor do badge/pino -->
          <div>
            <p class="label mb-2">Cor de identificação (tabela e mapa)</p>
            <div class="flex flex-wrap items-center gap-2">
              @for (cor of coresSugeridas; track cor) {
                <button type="button" (click)="f.cor = cor"
                        [attr.aria-label]="'Selecionar cor ' + cor"
                        class="h-8 w-8 rounded-xl border-2 transition-transform hover:scale-105"
                        [style.backgroundColor]="cor"
                        [class]="f.cor === cor ? 'border-gray-900 scale-105 dark:border-white' : 'border-transparent'"></button>
              }
              <input type="color" name="servCorPicker" [(ngModel)]="f.cor" aria-label="Escolher cor personalizada"
                     class="h-8 w-10 cursor-pointer rounded-xl border border-gray-200 bg-white p-0.5 dark:border-gray-700 dark:bg-gray-800" />
              <span class="font-mono text-xs font-bold text-gray-500 dark:text-gray-400">{{ f.cor }}</span>
            </div>
          </div>

          <!-- Requisitos de equipe -->
          <div class="rounded-2xl border border-gray-100 bg-gray-50/70 p-4 space-y-3 dark:border-gray-800 dark:bg-gray-800/40">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <p class="text-xs font-extrabold uppercase tracking-wider text-gray-600 dark:text-gray-300">Requisitos de Equipe</p>
              <div class="flex items-center gap-2">
                <label class="text-xs font-bold text-gray-500 dark:text-gray-400" for="servEqQtd">Mínimo de pessoas:</label>
                <input id="servEqQtd" class="input w-20! py-1.5! text-center" type="number" min="1" max="15" name="servEqQtd" [(ngModel)]="f.equipeQuantidade" />
              </div>
            </div>

            <div>
              <p class="label mb-1.5">Funções obrigatórias</p>
              <div class="flex flex-wrap gap-2">
                @for (fn of funcoes; track fn) {
                  <button type="button" (click)="alternarFuncao(fn)"
                          class="rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors"
                          [class]="f.funcoesObrigatorias.includes(fn) ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' : 'border-gray-200 bg-white text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400'">
                    {{ f.funcoesObrigatorias.includes(fn) ? '✓ ' : '+ ' }}{{ fn }}
                  </button>
                }
              </div>
            </div>

            <div>
              <p class="label mb-1.5">Habilidades / Certificações obrigatórias</p>
              <div class="flex flex-wrap gap-1.5">
                @for (hb of habilidadesSugeridas; track hb) {
                  <button type="button" (click)="alternarHabilidade(hb)"
                          class="rounded-xl border px-2.5 py-1 text-[11px] font-bold transition-colors"
                          [class]="f.habilidadesObrigatorias.includes(hb) ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' : 'border-gray-200 bg-white text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400'">
                    {{ f.habilidadesObrigatorias.includes(hb) ? '✓ ' : '+ ' }}{{ hb }}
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
                <input class="input py-1.5! text-xs" name="novaSkill" [(ngModel)]="novaHabilidade"
                       (keydown.enter)="$event.preventDefault(); adicionarHabilidadeCustom()"
                       placeholder="Outra certificação (ex.: CNH D, CREA)…" />
                <button type="button" (click)="adicionarHabilidadeCustom()"
                        class="shrink-0 rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-xs font-bold text-gray-600 hover:border-emerald-400 hover:text-emerald-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300">
                  Adicionar
                </button>
              </div>
            </div>
          </div>

          <app-alerta [texto]="erroModal()" />
          <button class="btn-primary w-full justify-center" type="submit" [disabled]="salvando()">
            {{ salvando() ? 'Salvando…' : (editandoId() ? 'Atualizar tipo de serviço' : 'Criar tipo de serviço') }}
          </button>
        </form>
      </app-modal>
    }

    @if (alvoRemocao(); as s) {
      <app-confirmar titulo="Remover tipo de serviço"
                     [mensagem]="'Deseja remover o tipo de serviço ' + s.nome + '? Clientes existentes mantêm o nome registrado.'"
                     [carregando]="removendo()"
                     (cancelar)="alvoRemocao.set(null)"
                     (confirmar)="confirmarRemocao()" />
    }
  `,
})
export class Servicos {
  private api = inject(Api);
  auth = inject(Auth);
  funcoes = FUNCOES;
  habilidadesSugeridas = HABILIDADES_SUGERIDAS;
  coresSugeridas = CORES_SUGERIDAS;
  icones = ICONES;
  veiculosPrioritarios = VEICULOS_PRIORITARIOS;

  itens = signal<TipoServico[]>([]);
  erro = signal('');
  erroModal = signal('');
  aberto = signal(false);
  salvando = signal(false);
  editandoId = signal<string | null>(null);
  alvoRemocao = signal<TipoServico | null>(null);
  removendo = signal(false);

  f = formularioVazio();
  novaHabilidade = '';

  constructor() { this.carregar(); }

  carregar() {
    this.api.list<TipoServico>('servicos').subscribe({
      next: (r) => this.itens.set(r),
      error: (e) => this.erro.set(mensagemErro(e)),
    });
  }

  rotuloPrioridade(p: VeiculoPrioritario) {
    switch (p) {
      case 'ELETRICO': return 'Prioriza Elétrico';
      case 'CARGA': return 'Prioriza Carga';
      case 'PESSOAS': return 'Prioriza Pessoas';
      default: return 'Veículo Indiferente';
    }
  }

  classePrioridade(p: VeiculoPrioritario) {
    switch (p) {
      case 'ELETRICO': return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300';
      case 'CARGA': return 'bg-amber-50 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300';
      case 'PESSOAS': return 'bg-blue-50 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300';
      default: return 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400';
    }
  }

  habilidadesExtras() {
    return this.f.habilidadesObrigatorias.filter((h) => !HABILIDADES_SUGERIDAS.includes(h));
  }

  abrir() {
    this.editandoId.set(null);
    this.f = formularioVazio();
    this.novaHabilidade = '';
    this.erroModal.set('');
    this.aberto.set(true);
  }

  editar(s: TipoServico) {
    this.editandoId.set(s.id);
    this.f = {
      nome: s.nome,
      descricao: s.descricao ?? '',
      cor: s.cor ?? '#10b981',
      icone: s.icone ?? 'wrench',
      duracaoPadraoMin: s.duracaoPadraoMin,
      demandaCargaPadrao: s.demandaCargaPadrao,
      veiculoPrioritario: s.veiculoPrioritario,
      equipeQuantidade: s.equipeMinima?.quantidade ?? 1,
      funcoesObrigatorias: [...(s.equipeMinima?.funcoesObrigatorias ?? [])],
      habilidadesObrigatorias: [...(s.equipeMinima?.habilidadesObrigatorias ?? [])],
      ativo: s.ativo ?? true,
    };
    this.novaHabilidade = '';
    this.erroModal.set('');
    this.aberto.set(true);
  }

  alternarFuncao(fn: string) {
    const idx = this.f.funcoesObrigatorias.indexOf(fn);
    if (idx >= 0) this.f.funcoesObrigatorias.splice(idx, 1);
    else this.f.funcoesObrigatorias.push(fn);
  }

  alternarHabilidade(hb: string) {
    const idx = this.f.habilidadesObrigatorias.indexOf(hb);
    if (idx >= 0) this.f.habilidadesObrigatorias.splice(idx, 1);
    else this.f.habilidadesObrigatorias.push(hb);
  }

  adicionarHabilidadeCustom() {
    const limpa = this.novaHabilidade.trim();
    if (!limpa) return;
    if (!this.f.habilidadesObrigatorias.includes(limpa)) {
      this.f.habilidadesObrigatorias.push(limpa);
    }
    this.novaHabilidade = '';
  }

  salvar() {
    this.salvando.set(true);
    this.erroModal.set('');
    const corpo = {
      nome: this.f.nome,
      descricao: this.f.descricao,
      cor: this.f.cor,
      icone: this.f.icone,
      duracaoPadraoMin: Number(this.f.duracaoPadraoMin),
      demandaCargaPadrao: Number(this.f.demandaCargaPadrao),
      veiculoPrioritario: this.f.veiculoPrioritario,
      equipeMinima: {
        quantidade: Number(this.f.equipeQuantidade),
        funcoesObrigatorias: this.f.funcoesObrigatorias,
        habilidadesObrigatorias: this.f.habilidadesObrigatorias,
      },
      ativo: this.f.ativo,
    };
    const id = this.editandoId();
    const req = id ? this.api.update('servicos', id, corpo) : this.api.create('servicos', corpo);
    req.subscribe({
      next: () => { this.aberto.set(false); this.salvando.set(false); this.carregar(); },
      error: (e) => { this.erroModal.set(mensagemErro(e)); this.salvando.set(false); },
    });
  }

  confirmarRemocao() {
    const s = this.alvoRemocao();
    if (!s) return;
    this.removendo.set(true);
    this.api.remove('servicos', s.id).subscribe({
      next: () => { this.removendo.set(false); this.alvoRemocao.set(null); this.carregar(); },
      error: (e) => { this.removendo.set(false); this.alvoRemocao.set(null); this.erro.set(mensagemErro(e)); },
    });
  }
}
