import { DecimalPipe } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, mensagemErro } from '../core/api';
import { Auth } from '../core/auth';
import { CatalogoModeloGrupo, CatalogoVeiculoSpec, Propulsao, Veiculo } from '../core/models';
import { Alerta, ConfirmModal, Modal } from '../shared/ui';

const PROPULSOES: { id: Propulsao; rotulo: string }[] = [
  { id: 'ELETRICO', rotulo: 'Elétrico (BEV — Zero CO₂)' },
  { id: 'HIBRIDO', rotulo: 'Híbrido (HEV / PHEV)' },
  { id: 'FLEX', rotulo: 'Flex (Etanol / Gasolina)' },
  { id: 'DIESEL', rotulo: 'Diesel' },
  { id: 'GASOLINA', rotulo: 'Gasolina' },
  { id: 'COMBUSTAO', rotulo: 'Combustão (Outro)' },
];

const formularioVazio = () => ({
  catalogoId: null as string | null,
  marca: '',
  modelo: '',
  versao: '',
  propulsao: 'FLEX' as Propulsao,
  categoria: 'Insumos' as 'Insumos' | 'Pessoas',
  anoFabricacao: new Date().getFullYear(),
  placa: '',
  capacidadeCarga: 1,
  capacidadeCargaKg: 600,
  capacidadePessoas: 2,
  capacidadeMaximaTanque: 55 as number | null,
  quilometroPorLitro: 11 as number | null,
  capacidadeBateriaKwh: null as number | null,
  consumoKwhPorKm: null as number | null,
  autonomiaBaseKm: null as number | null,
  alturaMetros: 1.85,
  co2GPorKm: null as number | null,
  noxGPorKm: 0,
  coGPorKm: 0,
  mpGPorKm: 0,
});

@Component({
  selector: 'app-veiculos',
  imports: [FormsModule, DecimalPipe, Alerta, Modal, ConfirmModal],
  template: `
    <div class="mb-6 flex flex-wrap items-center justify-between gap-4">
      <div>
        <h2 class="text-lg font-bold text-gray-800 dark:text-white">Frota Operacional</h2>
        <p class="text-xs text-gray-400">Cadastre veículos via Catálogo INMETRO PBEV (elétricos, híbridos e combustão) com autonomia, altura e emissões multigás.</p>
      </div>
      @if (auth.temPermissao('frota:gerenciar')) {
        <button class="btn-primary" type="button" (click)="abrir()">+ Cadastrar Veículo</button>
      }
    </div>

    <app-alerta [texto]="erro()" />

    <div class="card mt-4 overflow-x-auto">
      <table class="w-full min-w-[820px] text-left text-sm">
        <thead class="bg-gray-50 text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:bg-gray-800">
          <tr>
            <th class="th">Veículo</th>
            <th class="th">Propulsão</th>
            <th class="th">Capacidade & Altura</th>
            <th class="th">Autonomia</th>
            <th class="th text-emerald-600 dark:text-emerald-400">Emissões / km</th>
            @if (auth.temPermissao('frota:gerenciar')) {
              <th class="th text-center">Ações</th>
            }
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-50 dark:divide-gray-800">
          @for (v of itens(); track v.id) {
            <tr class="hover:bg-gray-50/50 dark:hover:bg-gray-800/50">
              <td class="px-6 py-4">
                <p class="font-bold dark:text-white">{{ v.marca }} {{ v.modelo }}</p>
                <p class="text-[11px] text-gray-400">
                  {{ v.placa }} · {{ v.anoFabricacao }}
                  @if (v.versao) { · {{ v.versao }} }
                </p>
              </td>
              <td class="px-6 py-4">
                <span class="badge" [class]="classePropulsao(v.propulsao)">
                  {{ rotuloPropulsaoCurto(v.propulsao) }}
                </span>
                <span class="mt-1 block text-[10px] text-gray-400">{{ v.categoria }}</span>
              </td>
              <td class="px-6 py-4 text-xs text-gray-600 dark:text-gray-300">
                <p class="font-bold">{{ v.capacidadeCarga }} {{ v.categoria === 'Pessoas' ? 'pessoas' : 'itens' }}</p>
                <p class="text-[10px] text-gray-400">
                  {{ v.capacidadeCargaKg ?? 600 }} kg · {{ v.capacidadePessoas ?? 2 }} lug. · ↕ {{ (v.alturaMetros ?? 1.85) | number: '1.2-2' }}m
                </p>
              </td>
              <td class="px-6 py-4 text-xs text-gray-600 dark:text-gray-300">
                <p class="font-bold">{{ v.autonomiaKm | number: '1.0-0' }} km</p>
                @if (v.propulsao === 'ELETRICO') {
                  <p class="text-[10px] text-emerald-600 dark:text-emerald-400">
                    {{ v.capacidadeBateriaKwh ?? '—' }} kWh · {{ v.consumoKwhPorKm | number: '1.2-3' }} kWh/km
                  </p>
                } @else {
                  <p class="text-[10px] text-gray-400">
                    {{ v.capacidadeMaximaTanque }}L · {{ v.quilometroPorLitro | number: '1.1-1' }} km/L
                  </p>
                }
              </td>
              <td class="px-6 py-4">
                @if (v.propulsao === 'ELETRICO' || v.emissaoCo2KgPorKm === 0) {
                  <span class="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-black text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
                    0 kg CO₂
                  </span>
                  <span class="mt-0.5 block text-[10px] text-emerald-600/80 dark:text-emerald-400">Zero emissões locais</span>
                } @else {
                  <p class="font-black text-emerald-600 dark:text-emerald-400">{{ v.emissaoCo2KgPorKm | number: '1.2-3' }} kg CO₂</p>
                  @if (v.emissoes; as em) {
                    <p class="text-[10px] text-gray-400">
                      NOx {{ em.noxGPorKm | number: '1.2-3' }}g · CO {{ em.coGPorKm | number: '1.2-2' }}g · MP {{ em.mpGPorKm | number: '1.3-4' }}g
                    </p>
                  }
                }
              </td>
              @if (auth.temPermissao('frota:gerenciar')) {
                <td class="px-6 py-4 text-center">
                  <div class="inline-flex items-center gap-1">
                    <button class="p-2 text-gray-400 hover:text-emerald-600 dark:hover:text-emerald-400" type="button" [attr.aria-label]="'Editar ' + v.placa" (click)="editar(v)">
                      <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>
                    </button>
                    <button class="p-2 text-red-300 hover:text-red-500" type="button" [attr.aria-label]="'Remover ' + v.placa" (click)="pedirRemocao(v)">
                      <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6"/></svg>
                    </button>
                  </div>
                </td>
              }
            </tr>
          } @empty {
            <tr><td colspan="6" class="px-6 py-8 text-center text-gray-400">Nenhum veículo cadastrado.</td></tr>
          }
        </tbody>
      </table>
    </div>

    @if (aberto()) {
      <app-modal [titulo]="editandoId() ? 'Editar Veículo' : 'Cadastrar Veículo'"
                 subtitulo="Pesquise no Catálogo INMETRO PBEV para preenchimento automático de autonomia, consumo e emissões multigás, ou preencha manualmente."
                 largura="largo"
                 (fechar)="aberto.set(false)">
        <form class="space-y-4" (ngSubmit)="salvar()">
          <!-- BLOCO CATÁLOGO INMETRO PBEV -->
          <div class="rounded-2xl border border-emerald-100 bg-emerald-50/40 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/20">
            <div class="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <span class="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-500 text-xs font-black text-white">⚡</span>
                <p class="text-xs font-extrabold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">Catálogo Inteligente INMETRO PBEV</p>
              </div>
              <div class="flex flex-wrap gap-1">
                @for (flt of filtrosCatalogo; track flt.id) {
                  <button type="button" (click)="mudarFiltroCatalogo(flt.id)"
                          class="rounded-lg px-2 py-0.5 text-[10px] font-bold transition-colors"
                          [class]="filtroPropulsaoCat() === flt.id ? 'bg-emerald-600 text-white' : 'bg-white text-gray-500 hover:text-emerald-700 dark:bg-gray-800 dark:text-gray-300'">
                    {{ flt.rotulo }}
                  </button>
                }
              </div>
            </div>

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div class="relative sm:col-span-8">
                <label class="label" for="catBusca">Buscar modelo (ex.: BYD, Strada, Kangoo, Hilux…)</label>
                <div class="relative">
                  <svg class="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>
                  <input id="catBusca"
                         type="text"
                         autocomplete="off"
                         class="input pl-10!"
                         name="catBusca"
                         [ngModel]="buscaCatalogo()"
                         (ngModelChange)="aoDigitarCatalogo($event)"
                         (focus)="abrirCatalogo()"
                         (blur)="fecharCatalogo()"
                         placeholder="Digite marca ou modelo…" />
                  @if (buscaCatalogo()) {
                    <button type="button" (mousedown)="$event.preventDefault(); limparCatalogo()" aria-label="Limpar busca do catálogo"
                            class="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-gray-400 hover:text-gray-600">
                      <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
                    </button>
                  }
                </div>

                @if (dropdownCatAberto()) {
                  <ul role="listbox" class="absolute left-0 right-0 z-40 mt-1.5 max-h-56 overflow-y-auto rounded-2xl border border-gray-200 bg-white p-1.5 shadow-xl dark:border-gray-700 dark:bg-gray-900">
                    @if (carregandoCatalogo()) {
                      <li class="px-3 py-3 text-center text-xs text-gray-400">Buscando no catálogo INMETRO PBEV…</li>
                    } @else {
                      @for (g of modelosCatalogo(); track g.chave) {
                        <li>
                          <button type="button"
                                  (mousedown)="$event.preventDefault(); selecionarGrupoCatalogo(g)"
                                  class="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors hover:bg-emerald-50 dark:hover:bg-emerald-900/30">
                            <div class="min-w-0">
                              <p class="truncate text-xs font-bold text-gray-800 dark:text-white">{{ g.marca }} {{ g.modelo }}</p>
                              <p class="truncate text-[10px] text-gray-400">{{ g.versao }} · {{ g.anos.length }} {{ g.anos.length === 1 ? 'ano' : 'anos' }}</p>
                            </div>
                            <span class="badge shrink-0" [class]="classePropulsao(g.propulsao)">
                              {{ rotuloPropulsaoCurto(g.propulsao) }}
                            </span>
                          </button>
                        </li>
                      } @empty {
                        <li class="px-3 py-4 text-center text-xs text-gray-400">Nenhum modelo encontrado para "{{ buscaCatalogo() }}". Você pode preencher manualmente abaixo.</li>
                      }
                    }
                  </ul>
                }
              </div>

              <div class="sm:col-span-4">
                <label class="label" for="catAno">Ano do catálogo</label>
                <select id="catAno" class="input" name="catAno"
                        [disabled]="!grupoSelecionado()"
                        [ngModel]="anoCatalogoSelecionadoId()"
                        (ngModelChange)="aoSelecionarAnoCatalogo($event)">
                  <option value="">{{ grupoSelecionado() ? 'Escolha o ano…' : 'Selecione um modelo' }}</option>
                  @for (a of grupoSelecionado()?.anos ?? []; track a.id) {
                    <option [value]="a.id">{{ a.ano }} ({{ a.autonomiaBaseKm }} km · {{ a.co2GPorKm }} g/km)</option>
                  }
                </select>
              </div>
            </div>

            @if (specAplicada(); as sp) {
              <div class="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/90 px-3 py-2 text-[11px] text-emerald-800 dark:bg-gray-900/70 dark:text-emerald-300">
                <span>
                  ✓ Ficha técnica aplicada: <strong>{{ sp.marca }} {{ sp.modelo }} ({{ sp.ano }})</strong> · Autonomia {{ sp.autonomiaBaseKm }} km · Altura {{ sp.alturaMetros }}m · CO₂ {{ sp.emissoes.co2GPorKm }} g/km
                </span>
                <span class="text-[10px] text-gray-400">{{ sp.fonte }}</span>
              </div>
            }
          </div>

          <!-- DADOS DO VEÍCULO -->
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div><label class="label" for="marca">Marca</label><input id="marca" class="input" name="marca" [(ngModel)]="f.marca" required /></div>
            <div><label class="label" for="modelo">Modelo</label><input id="modelo" class="input" name="modelo" [(ngModel)]="f.modelo" required /></div>
            <div><label class="label" for="versao">Versão / Motorização</label><input id="versao" class="input" name="versao" [(ngModel)]="f.versao" placeholder="Ex.: 2.8 Turbo Diesel ou 45 kWh" /></div>
            <div>
              <label class="label" for="prop">Propulsão</label>
              <select id="prop" class="input" name="prop" [(ngModel)]="f.propulsao">
                @for (p of propulsoes; track p.id) { <option [value]="p.id">{{ p.rotulo }}</option> }
              </select>
            </div>
            <div><label class="label" for="placa">Placa</label><input id="placa" class="input uppercase" name="placa" [(ngModel)]="f.placa" required placeholder="ABC1D23" /></div>
            <div><label class="label" for="ano">Ano de fabricação</label><input id="ano" class="input" type="number" min="1980" max="2035" name="ano" [(ngModel)]="f.anoFabricacao" required /></div>
            <div>
              <label class="label" for="cat">Categoria operacional</label>
              <select id="cat" class="input" name="cat" [(ngModel)]="f.categoria"><option value="Insumos">Insumos (Carga)</option><option value="Pessoas">Pessoas (Equipe)</option></select>
            </div>
            <div><label class="label" for="cap">Capacidade ({{ f.categoria === 'Pessoas' ? 'pessoas' : 'unidades de demanda' }})</label><input id="cap" class="input" type="number" min="1" name="cap" [(ngModel)]="f.capacidadeCarga" required /></div>
            <div><label class="label" for="capKg">Carga útil (kg)</label><input id="capKg" class="input" type="number" min="0" name="capKg" [(ngModel)]="f.capacidadeCargaKg" /></div>
            <div><label class="label" for="capPess">Assentos (pessoas)</label><input id="capPess" class="input" type="number" min="1" max="60" name="capPess" [(ngModel)]="f.capacidadePessoas" /></div>
            <div><label class="label" for="alt">Altura máxima (metros)</label><input id="alt" class="input" type="number" min="1" max="5" step="0.01" name="alt" [(ngModel)]="f.alturaMetros" /></div>
            <div><label class="label" for="aut">Autonomia base (km) {{ ehEletrico() ? '*' : '(opcional)' }}</label><input id="aut" class="input" type="number" min="20" name="aut" [(ngModel)]="f.autonomiaBaseKm" [required]="ehEletrico()" placeholder="Ex.: 210" /></div>

            @if (ehEletrico()) {
              <div><label class="label" for="bat">Bateria (kWh)</label><input id="bat" class="input" type="number" min="5" step="0.1" name="bat" [(ngModel)]="f.capacidadeBateriaKwh" placeholder="Ex.: 45" /></div>
              <div><label class="label" for="ckwh">Consumo elétrico (kWh/km)</label><input id="ckwh" class="input" type="number" min="0.05" step="0.001" name="ckwh" [(ngModel)]="f.consumoKwhPorKm" placeholder="Ex.: 0.214" /></div>
            } @else {
              <div><label class="label" for="tanque">Tanque (L)</label><input id="tanque" class="input" type="number" min="1" name="tanque" [(ngModel)]="f.capacidadeMaximaTanque" required /></div>
              <div><label class="label" for="kml">Consumo médio (km/L)</label><input id="kml" class="input" type="number" min="0.1" step="0.1" name="kml" [(ngModel)]="f.quilometroPorLitro" required /></div>
            }
          </div>

          @if (!ehEletrico()) {
            <div class="rounded-2xl border border-gray-100 bg-gray-50/70 p-3.5 dark:border-gray-800 dark:bg-gray-800/40">
              <p class="label mb-2">Emissões Multigás (g/km — preenchido pelo PBEV ou opcional)</p>
              <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div><label class="label" for="emCo2">CO₂ (g/km)</label><input id="emCo2" class="input" type="number" min="0" step="0.1" name="emCo2" [(ngModel)]="f.co2GPorKm" placeholder="Auto" /></div>
                <div><label class="label" for="emNox">NOx (g/km)</label><input id="emNox" class="input" type="number" min="0" step="0.001" name="emNox" [(ngModel)]="f.noxGPorKm" /></div>
                <div><label class="label" for="emCo">CO (g/km)</label><input id="emCo" class="input" type="number" min="0" step="0.01" name="emCo" [(ngModel)]="f.coGPorKm" /></div>
                <div><label class="label" for="emMp">MP (g/km)</label><input id="emMp" class="input" type="number" min="0" step="0.0005" name="emMp" [(ngModel)]="f.mpGPorKm" /></div>
              </div>
            </div>
          }

          <div class="space-y-3">
            <app-alerta [texto]="erroModal()" />
            <button class="btn-primary w-full justify-center" type="submit" [disabled]="salvando()">
              {{ salvando() ? 'Salvando…' : (editandoId() ? 'Atualizar veículo' : 'Salvar veículo') }}
            </button>
          </div>
        </form>
      </app-modal>
    }

    @if (alvoRemocao(); as v) {
      <app-confirmar titulo="Remover veículo"
                     [mensagem]="'Deseja remover o veículo ' + v.marca + ' ' + v.modelo + ' (' + v.placa + ')?'"
                     [carregando]="removendo()"
                     (cancelar)="alvoRemocao.set(null)"
                     (confirmar)="confirmarRemocao()" />
    }
  `,
})
export class Veiculos {
  private api = inject(Api);
  private http = inject(HttpClient);
  auth = inject(Auth);
  propulsoes = PROPULSOES;
  filtrosCatalogo = [
    { id: '', rotulo: 'Todos' },
    { id: 'ELETRICO', rotulo: '⚡ Elétricos' },
    { id: 'HIBRIDO', rotulo: 'Híbridos' },
    { id: 'DIESEL', rotulo: 'Diesel' },
    { id: 'FLEX', rotulo: 'Flex' },
  ];

  itens = signal<Veiculo[]>([]);
  erro = signal('');
  erroModal = signal('');
  aberto = signal(false);
  salvando = signal(false);
  editandoId = signal<string | null>(null);
  alvoRemocao = signal<Veiculo | null>(null);
  removendo = signal(false);

  // Estado do Autocomplete Catálogo INMETRO PBEV
  buscaCatalogo = signal('');
  filtroPropulsaoCat = signal('');
  modelosCatalogo = signal<CatalogoModeloGrupo[]>([]);
  carregandoCatalogo = signal(false);
  dropdownCatAberto = signal(false);
  grupoSelecionado = signal<CatalogoModeloGrupo | null>(null);
  anoCatalogoSelecionadoId = signal('');
  specAplicada = signal<CatalogoVeiculoSpec | null>(null);
  private timerBusca: ReturnType<typeof setTimeout> | null = null;

  f = formularioVazio();

  ehEletrico() { return this.f.propulsao === 'ELETRICO'; }

  constructor() { this.carregar(); }

  carregar() {
    this.api.list<Veiculo>('frota').subscribe({
      next: (r) => this.itens.set(r),
      error: (e) => this.erro.set(mensagemErro(e)),
    });
  }

  rotuloPropulsaoCurto(p?: Propulsao) {
    switch (p) {
      case 'ELETRICO': return '⚡ Elétrico';
      case 'HIBRIDO': return 'Híbrido';
      case 'DIESEL': return 'Diesel';
      case 'FLEX': return 'Flex';
      case 'GASOLINA': return 'Gasolina';
      default: return 'Combustão';
    }
  }

  classePropulsao(p?: Propulsao) {
    switch (p) {
      case 'ELETRICO': return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300';
      case 'HIBRIDO': return 'bg-cyan-50 text-cyan-700 dark:bg-cyan-900/40 dark:text-cyan-300';
      case 'DIESEL': return 'bg-amber-50 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300';
      default: return 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300';
    }
  }

  private resetarCatalogo() {
    this.buscaCatalogo.set('');
    this.filtroPropulsaoCat.set('');
    this.grupoSelecionado.set(null);
    this.anoCatalogoSelecionadoId.set('');
    this.specAplicada.set(null);
    this.dropdownCatAberto.set(false);
  }

  abrir() {
    this.editandoId.set(null);
    this.f = formularioVazio();
    this.resetarCatalogo();
    this.erroModal.set('');
    this.aberto.set(true);
    this.buscarNoCatalogo('');
  }

  editar(v: Veiculo) {
    this.editandoId.set(v.id);
    this.resetarCatalogo();
    this.f = {
      catalogoId: v.catalogoId ?? null,
      marca: v.marca,
      modelo: v.modelo,
      versao: v.versao ?? '',
      propulsao: v.propulsao ?? 'COMBUSTAO',
      categoria: v.categoria,
      anoFabricacao: v.anoFabricacao,
      placa: v.placa,
      capacidadeCarga: v.capacidadeCarga,
      capacidadeCargaKg: v.capacidadeCargaKg ?? 600,
      capacidadePessoas: v.capacidadePessoas ?? 2,
      capacidadeMaximaTanque: v.capacidadeMaximaTanque ?? null,
      quilometroPorLitro: v.quilometroPorLitro ?? null,
      capacidadeBateriaKwh: v.capacidadeBateriaKwh ?? null,
      consumoKwhPorKm: v.consumoKwhPorKm ?? null,
      autonomiaBaseKm: v.autonomiaBaseKm ?? v.autonomiaKm ?? null,
      alturaMetros: v.alturaMetros ?? 1.85,
      co2GPorKm: v.emissoes?.co2GPorKm ?? null,
      noxGPorKm: v.emissoes?.noxGPorKm ?? 0,
      coGPorKm: v.emissoes?.coGPorKm ?? 0,
      mpGPorKm: v.emissoes?.mpGPorKm ?? 0,
    };
    this.erroModal.set('');
    this.aberto.set(true);
    this.buscarNoCatalogo('');
  }

  abrirCatalogo() {
    this.dropdownCatAberto.set(true);
    if (!this.modelosCatalogo().length) this.buscarNoCatalogo(this.buscaCatalogo());
  }

  fecharCatalogo() {
    setTimeout(() => this.dropdownCatAberto.set(false), 150);
  }

  mudarFiltroCatalogo(prop: string) {
    this.filtroPropulsaoCat.set(prop);
    this.dropdownCatAberto.set(true);
    this.buscarNoCatalogo(this.buscaCatalogo());
  }

  aoDigitarCatalogo(termo: string) {
    this.buscaCatalogo.set(termo);
    this.dropdownCatAberto.set(true);
    if (this.timerBusca) clearTimeout(this.timerBusca);
    this.timerBusca = setTimeout(() => this.buscarNoCatalogo(termo), 180);
  }

  limparCatalogo() {
    this.buscaCatalogo.set('');
    this.grupoSelecionado.set(null);
    this.anoCatalogoSelecionadoId.set('');
    this.specAplicada.set(null);
    this.buscarNoCatalogo('');
  }

  private buscarNoCatalogo(termo: string) {
    this.carregandoCatalogo.set(true);
    let params = new HttpParams().set('limite', '25');
    if (termo.trim()) params = params.set('q', termo.trim());
    if (this.filtroPropulsaoCat()) params = params.set('propulsao', this.filtroPropulsaoCat());

    this.http.get<CatalogoModeloGrupo[]>('/api/frota/catalogo/modelos', { params }).subscribe({
      next: (r) => { this.modelosCatalogo.set(r); this.carregandoCatalogo.set(false); },
      error: () => this.carregandoCatalogo.set(false),
    });
  }

  selecionarGrupoCatalogo(g: CatalogoModeloGrupo) {
    this.grupoSelecionado.set(g);
    this.buscaCatalogo.set(`${g.marca} ${g.modelo} — ${g.versao}`);
    this.dropdownCatAberto.set(false);
    // Se houver anos disponíveis, pré-seleciona o ano mais recente e aplica a ficha técnica!
    if (g.anos.length) {
      this.anoCatalogoSelecionadoId.set(g.anos[0].id);
      this.aoSelecionarAnoCatalogo(g.anos[0].id);
    }
  }

  aoSelecionarAnoCatalogo(catalogoId: string) {
    this.anoCatalogoSelecionadoId.set(catalogoId);
    if (!catalogoId) return;
    this.http.get<CatalogoVeiculoSpec>(`/api/frota/catalogo/${catalogoId}`).subscribe({
      next: (sp) => {
        this.specAplicada.set(sp);
        this.f.catalogoId = sp.id;
        this.f.marca = sp.marca;
        this.f.modelo = sp.modelo;
        this.f.versao = sp.versao;
        this.f.anoFabricacao = sp.ano;
        this.f.propulsao = sp.propulsao;
        this.f.categoria = sp.categoriaSugerida;
        this.f.capacidadeCarga = sp.capacidadeCargaUnidades;
        this.f.capacidadeCargaKg = sp.capacidadeCargaKg;
        this.f.capacidadePessoas = sp.capacidadePessoas;
        this.f.capacidadeMaximaTanque = sp.capacidadeTanqueL;
        this.f.quilometroPorLitro = sp.consumoKmPorL;
        this.f.capacidadeBateriaKwh = sp.capacidadeBateriaKwh;
        this.f.consumoKwhPorKm = sp.consumoKwhPorKm;
        this.f.autonomiaBaseKm = sp.autonomiaBaseKm;
        this.f.alturaMetros = sp.alturaMetros;
        this.f.co2GPorKm = sp.emissoes.co2GPorKm;
        this.f.noxGPorKm = sp.emissoes.noxGPorKm;
        this.f.coGPorKm = sp.emissoes.coGPorKm;
        this.f.mpGPorKm = sp.emissoes.mpGPorKm;
      },
      error: (e) => this.erroModal.set(mensagemErro(e)),
    });
  }

  salvar() {
    this.salvando.set(true);
    this.erroModal.set('');
    const eletrico = this.f.propulsao === 'ELETRICO';
    const corpo: Record<string, unknown> = {
      catalogoId: this.f.catalogoId || undefined,
      marca: this.f.marca,
      modelo: this.f.modelo,
      versao: this.f.versao,
      propulsao: this.f.propulsao,
      categoria: this.f.categoria,
      anoFabricacao: Number(this.f.anoFabricacao),
      placa: String(this.f.placa ?? '').trim().toUpperCase(),
      capacidadeCarga: Number(this.f.capacidadeCarga),
      capacidadeCargaKg: Number(this.f.capacidadeCargaKg ?? 600),
      capacidadePessoas: Number(this.f.capacidadePessoas ?? 2),
      alturaMetros: Number(this.f.alturaMetros ?? 1.85),
    };

    if (this.f.autonomiaBaseKm !== null && this.f.autonomiaBaseKm !== ('' as unknown)) {
      corpo['autonomiaBaseKm'] = Number(this.f.autonomiaBaseKm);
    }

    if (eletrico) {
      if (this.f.capacidadeBateriaKwh !== null && this.f.capacidadeBateriaKwh !== ('' as unknown)) {
        corpo['capacidadeBateriaKwh'] = Number(this.f.capacidadeBateriaKwh);
      }
      if (this.f.consumoKwhPorKm !== null && this.f.consumoKwhPorKm !== ('' as unknown)) {
        corpo['consumoKwhPorKm'] = Number(this.f.consumoKwhPorKm);
      }
      corpo['emissoes'] = { co2GPorKm: 0, noxGPorKm: 0, coGPorKm: 0, mpGPorKm: 0 };
    } else {
      corpo['capacidadeMaximaTanque'] = Number(this.f.capacidadeMaximaTanque);
      corpo['quilometroPorLitro'] = Number(this.f.quilometroPorLitro);
      const emissoes: Record<string, number> = {
        noxGPorKm: Number(this.f.noxGPorKm ?? 0),
        coGPorKm: Number(this.f.coGPorKm ?? 0),
        mpGPorKm: Number(this.f.mpGPorKm ?? 0),
      };
      if (this.f.co2GPorKm !== null && this.f.co2GPorKm !== ('' as unknown)) {
        emissoes['co2GPorKm'] = Number(this.f.co2GPorKm);
      }
      corpo['emissoes'] = emissoes;
    }

    const id = this.editandoId();
    const req = id ? this.api.update('frota', id, corpo) : this.api.create('frota', corpo);
    req.subscribe({
      next: () => { this.aberto.set(false); this.salvando.set(false); this.carregar(); },
      error: (e) => { this.erroModal.set(mensagemErro(e)); this.salvando.set(false); },
    });
  }

  pedirRemocao(v: Veiculo) { this.alvoRemocao.set(v); }

  confirmarRemocao() {
    const v = this.alvoRemocao();
    if (!v) return;
    this.removendo.set(true);
    this.api.remove('frota', v.id).subscribe({
      next: () => { this.removendo.set(false); this.alvoRemocao.set(null); this.carregar(); },
      error: (e) => { this.removendo.set(false); this.alvoRemocao.set(null); this.erro.set(mensagemErro(e)); },
    });
  }
}
