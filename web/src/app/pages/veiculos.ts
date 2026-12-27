import { DecimalPipe } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, mensagemErro } from '../core/api';
import { Auth } from '../core/auth';
import { CatalogoModeloGrupo, CatalogoVeiculoSpec, FipeOpcao, Propulsao, Veiculo } from '../core/models';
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

type FonteBusca = 'pbev' | 'fipe';

@Component({
  selector: 'app-veiculos',
  imports: [FormsModule, DecimalPipe, Alerta, Modal, ConfirmModal],
  template: `
    <div class="mb-6 flex flex-wrap items-center justify-between gap-4">
      <div>
        <h2 class="text-lg font-bold text-gray-800 dark:text-white">Frota Operacional</h2>
        <p class="text-xs text-gray-400">Cadastre veículos via Catálogo Oficial INMETRO PBEV ou Tabela FIPE (carros, utilitários e caminhões) com autonomia, altura e emissões multigás.</p>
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
                <span class="badge gap-1" [class]="classePropulsao(v.propulsao)">
                  @if (v.propulsao === 'ELETRICO') {
                    <svg class="h-3 w-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8Z"/></svg>
                  } @else if (v.propulsao === 'HIBRIDO') {
                    <svg class="h-3 w-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/></svg>
                  } @else {
                    <svg class="h-3 w-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 22V6a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 22h10M13 10h2a2 2 0 0 1 2 2v5a2 2 0 0 0 4 0V9l-3-3"/><path d="M6 10h4"/></svg>
                  }
                  {{ rotuloPropulsaoCurto(v.propulsao) }}
                </span>
                <span class="mt-1 block text-[10px] text-gray-400">{{ v.categoria }}</span>
              </td>
              <td class="px-6 py-4 text-xs text-gray-600 dark:text-gray-300">
                <p class="font-bold">{{ v.capacidadeCarga }} {{ v.categoria === 'Pessoas' ? 'pessoas' : 'itens' }}</p>
                <p class="mt-0.5 inline-flex flex-wrap items-center gap-1 text-[10px] text-gray-400">
                  <span>{{ v.capacidadeCargaKg ?? 600 }} kg · {{ v.capacidadePessoas ?? 2 }} lug. ·</span>
                  <span class="inline-flex items-center gap-0.5" title="Altura máxima do veículo">
                    <svg class="h-3 w-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4"/></svg>
                    {{ (v.alturaMetros ?? 1.85) | number: '1.2-2' }}m
                  </span>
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
                 subtitulo="Busque na base oficial INMETRO PBEV (1.200+ modelos) ou na Tabela FIPE (todos os carros, utilitários e caminhões do Brasil)."
                 largura="largo"
                 (fechar)="aberto.set(false)">
        <form class="space-y-4" (ngSubmit)="salvar()">
          <!-- BLOCO CATÁLOGO INTELIGENTE (PBEV + FIPE HÍBRIDO) -->
          <div class="rounded-2xl border border-emerald-100 bg-emerald-50/40 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/20">
            <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <span class="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-500 text-white">
                  <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9L18 10l-2-4H8L6 10l-2.5 1.1C2.7 11.3 2 12.1 2 13v3c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/></svg>
                </span>
                <p class="text-xs font-extrabold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">Catálogo Inteligente de Veículos</p>
              </div>

              <!-- Abas PBEV vs FIPE -->
              <div class="inline-flex rounded-xl border border-emerald-200/80 bg-white p-0.5 dark:border-emerald-900 dark:bg-gray-900">
                <button type="button" (click)="trocarFonteBusca('pbev')"
                        class="rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors"
                        [class]="fonteBusca() === 'pbev' ? 'bg-emerald-600 text-white' : 'text-gray-500 hover:text-emerald-700 dark:text-gray-300'">
                  INMETRO PBEV
                </button>
                <button type="button" (click)="trocarFonteBusca('fipe')"
                        class="rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors"
                        [class]="fonteBusca() === 'fipe' ? 'bg-emerald-600 text-white' : 'text-gray-500 hover:text-emerald-700 dark:text-gray-300'">
                  Tabela FIPE (Carros & Caminhões)
                </button>
              </div>
            </div>

            <!-- ABA 1: BASE LOCAL INMETRO PBEV -->
            @if (fonteBusca() === 'pbev') {
              <div class="mb-2.5 flex flex-wrap gap-1">
                @for (flt of filtrosCatalogo; track flt.id) {
                  <button type="button" (click)="mudarFiltroCatalogo(flt.id)"
                          class="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-bold transition-colors"
                          [class]="filtroPropulsaoCat() === flt.id ? 'bg-emerald-600 text-white' : 'bg-white text-gray-500 hover:text-emerald-700 dark:bg-gray-800 dark:text-gray-300'">
                    @if (flt.id === 'ELETRICO') {
                      <svg class="h-3 w-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8Z"/></svg>
                    }
                    {{ flt.rotulo }}
                  </button>
                }
              </div>

              <div class="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <div class="relative sm:col-span-8">
                  <label class="label" for="catBusca">Buscar modelo (ex.: BYD, Strada, Hilux, Master, Corolla…)</label>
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
                                <p class="truncate text-[10px] text-gray-400">{{ g.versao }} · {{ formatarAnosGrupo(g) }}</p>
                              </div>
                              <span class="badge shrink-0 gap-1" [class]="classePropulsao(g.propulsao)">
                                @if (g.propulsao === 'ELETRICO') {
                                  <svg class="h-3 w-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8Z"/></svg>
                                }
                                {{ rotuloPropulsaoCurto(g.propulsao) }}
                              </span>
                            </button>
                          </li>
                        } @empty {
                          <li class="px-3 py-4 text-center text-xs text-gray-400">
                            Nenhum modelo encontrado no PBEV para "{{ buscaCatalogo() }}". Tente a aba <strong>Tabela FIPE</strong> acima!
                          </li>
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
            }

            <!-- ABA 2: TABELA FIPE HÍBRIDA (CARROS, UTILITÁRIOS E CAMINHÕES) -->
            @if (fonteBusca() === 'fipe') {
              <div class="space-y-3">
                <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label class="label" for="fipeTipo">Tipo na Tabela FIPE</label>
                    <select id="fipeTipo" class="input" name="fipeTipo" [ngModel]="fipeTipo()" (ngModelChange)="mudarTipoFipe($event)">
                      <option value="cars">Carros, Picapes e Vans</option>
                      <option value="trucks">Caminhões e Micro-ônibus</option>
                    </select>
                  </div>
                  <div>
                    <label class="label" for="fipeMarca">Marca ({{ fipeMarcas().length }})</label>
                    <select id="fipeMarca" class="input" name="fipeMarca" [disabled]="carregandoFipe()" [ngModel]="fipeMarcaSel()" (ngModelChange)="mudarMarcaFipe($event)">
                      <option value="">{{ carregandoFipe() && !fipeMarcas().length ? 'Carregando marcas…' : 'Selecione a marca…' }}</option>
                      @for (m of fipeMarcas(); track m.codigo) { <option [value]="m.codigo">{{ m.nome }}</option> }
                    </select>
                  </div>
                  <div>
                    <label class="label" for="fipeModelo">Modelo ({{ fipeModelos().length }})</label>
                    <select id="fipeModelo" class="input" name="fipeModelo" [disabled]="!fipeMarcaSel() || carregandoFipe()" [ngModel]="fipeModeloSel()" (ngModelChange)="mudarModeloFipe($event)">
                      <option value="">{{ !fipeMarcaSel() ? 'Escolha uma marca primeiro' : 'Selecione o modelo…' }}</option>
                      @for (m of fipeModelos(); track m.codigo) { <option [value]="m.codigo">{{ m.nome }}</option> }
                    </select>
                  </div>
                  <div>
                    <label class="label" for="fipeAno">Ano / Combustível</label>
                    <select id="fipeAno" class="input" name="fipeAno" [disabled]="!fipeModeloSel() || carregandoFipe()" [ngModel]="fipeAnoSel()" (ngModelChange)="mudarAnoFipe($event)">
                      <option value="">{{ !fipeModeloSel() ? 'Escolha um modelo primeiro' : 'Selecione o ano…' }}</option>
                      @for (a of fipeAnos(); track a.codigo) { <option [value]="a.codigo">{{ a.nome }}</option> }
                    </select>
                  </div>
                </div>
                @if (erroFipe()) {
                  <p class="text-xs font-semibold text-amber-700 dark:text-amber-300">{{ erroFipe() }}</p>
                }
              </div>
            }

            @if (specAplicada(); as sp) {
              <div class="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/90 px-3 py-2 text-[11px] text-emerald-800 dark:bg-gray-900/70 dark:text-emerald-300">
                <span class="inline-flex items-center gap-1.5">
                  <svg class="h-3.5 w-3.5 shrink-0 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>
                  <span>
                    Ficha aplicada: <strong>{{ sp.marca }} {{ sp.modelo }} ({{ sp.ano }})</strong> · Autonomia {{ sp.autonomiaBaseKm }} km · Altura {{ sp.alturaMetros }}m · CO₂ {{ sp.emissoes.co2GPorKm }} g/km
                    @if (sp.origemDados === 'FIPE_ESTIMADO') {
                      <span class="ml-1 font-semibold text-amber-600 dark:text-amber-400">(consumo/emissões estimados — ajuste se necessário)</span>
                    }
                  </span>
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
    { id: 'ELETRICO', rotulo: 'Elétricos' },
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

  // Estado Catálogo PBEV + FIPE Híbrido
  fonteBusca = signal<FonteBusca>('pbev');
  buscaCatalogo = signal('');
  filtroPropulsaoCat = signal('');
  modelosCatalogo = signal<CatalogoModeloGrupo[]>([]);
  carregandoCatalogo = signal(false);
  dropdownCatAberto = signal(false);
  grupoSelecionado = signal<CatalogoModeloGrupo | null>(null);
  anoCatalogoSelecionadoId = signal('');
  specAplicada = signal<CatalogoVeiculoSpec | null>(null);
  private timerBusca: ReturnType<typeof setTimeout> | null = null;

  fipeTipo = signal<'cars' | 'trucks'>('cars');
  fipeMarcas = signal<FipeOpcao[]>([]);
  fipeModelos = signal<FipeOpcao[]>([]);
  fipeAnos = signal<FipeOpcao[]>([]);
  fipeMarcaSel = signal('');
  fipeModeloSel = signal('');
  fipeAnoSel = signal('');
  carregandoFipe = signal(false);
  erroFipe = signal('');

  f = formularioVazio();

  ehEletrico() { return this.f.propulsao === 'ELETRICO'; }

  constructor() { this.carregar(); }

  carregar() {
    this.api.list<Veiculo>('frota').subscribe({
      next: (r) => this.itens.set(r),
      error: (e) => this.erro.set(mensagemErro(e)),
    });
  }

  formatarAnosGrupo(g: CatalogoModeloGrupo) {
    const anos = g.anos.map((a) => a.ano);
    return anos.length === 1 ? `Ano: ${anos[0]}` : `Anos: ${anos.join(', ')}`;
  }

  rotuloPropulsaoCurto(p?: Propulsao) {
    switch (p) {
      case 'ELETRICO': return 'Elétrico';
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
    this.fonteBusca.set('pbev');
    this.buscaCatalogo.set('');
    this.filtroPropulsaoCat.set('');
    this.grupoSelecionado.set(null);
    this.anoCatalogoSelecionadoId.set('');
    this.specAplicada.set(null);
    this.dropdownCatAberto.set(false);
    this.fipeMarcaSel.set('');
    this.fipeModeloSel.set('');
    this.fipeAnoSel.set('');
    this.fipeModelos.set([]);
    this.fipeAnos.set([]);
    this.erroFipe.set('');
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

  trocarFonteBusca(nova: FonteBusca) {
    this.fonteBusca.set(nova);
    if (nova === 'fipe' && !this.fipeMarcas().length) {
      this.carregarMarcasFipe();
    }
  }

  // --- Fluxo PBEV ---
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
    let params = new HttpParams().set('limite', '35');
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
    if (g.anos.length) {
      this.anoCatalogoSelecionadoId.set(g.anos[0].id);
      this.aoSelecionarAnoCatalogo(g.anos[0].id);
    }
  }

  aoSelecionarAnoCatalogo(catalogoId: string) {
    this.anoCatalogoSelecionadoId.set(catalogoId);
    if (!catalogoId) return;
    this.http.get<CatalogoVeiculoSpec>(`/api/frota/catalogo/${catalogoId}`).subscribe({
      next: (sp) => this.aplicarFichaTecnica(sp),
      error: (e) => this.erroModal.set(mensagemErro(e)),
    });
  }

  // --- Fluxo FIPE Híbrido ---
  mudarTipoFipe(tipo: 'cars' | 'trucks') {
    this.fipeTipo.set(tipo);
    this.fipeMarcaSel.set('');
    this.fipeModeloSel.set('');
    this.fipeAnoSel.set('');
    this.fipeMarcas.set([]);
    this.fipeModelos.set([]);
    this.fipeAnos.set([]);
    this.carregarMarcasFipe();
  }

  carregarMarcasFipe() {
    this.carregandoFipe.set(true);
    this.erroFipe.set('');
    this.http.get<FipeOpcao[]>(`/api/frota/catalogo/fipe/marcas?tipo=${this.fipeTipo()}`).subscribe({
      next: (r) => { this.fipeMarcas.set(r); this.carregandoFipe.set(false); },
      error: (e) => { this.erroFipe.set(mensagemErro(e)); this.carregandoFipe.set(false); },
    });
  }

  mudarMarcaFipe(marcaId: string) {
    this.fipeMarcaSel.set(marcaId);
    this.fipeModeloSel.set('');
    this.fipeAnoSel.set('');
    this.fipeModelos.set([]);
    this.fipeAnos.set([]);
    if (!marcaId) return;
    this.carregandoFipe.set(true);
    this.erroFipe.set('');
    this.http.get<FipeOpcao[]>(`/api/frota/catalogo/fipe/modelos?tipo=${this.fipeTipo()}&marcaId=${marcaId}`).subscribe({
      next: (r) => { this.fipeModelos.set(r); this.carregandoFipe.set(false); },
      error: (e) => { this.erroFipe.set(mensagemErro(e)); this.carregandoFipe.set(false); },
    });
  }

  mudarModeloFipe(modeloId: string) {
    this.fipeModeloSel.set(modeloId);
    this.fipeAnoSel.set('');
    this.fipeAnos.set([]);
    if (!modeloId) return;
    this.carregandoFipe.set(true);
    this.erroFipe.set('');
    this.http.get<FipeOpcao[]>(`/api/frota/catalogo/fipe/anos?tipo=${this.fipeTipo()}&marcaId=${this.fipeMarcaSel()}&modeloId=${modeloId}`).subscribe({
      next: (r) => { this.fipeAnos.set(r); this.carregandoFipe.set(false); },
      error: (e) => { this.erroFipe.set(mensagemErro(e)); this.carregandoFipe.set(false); },
    });
  }

  mudarAnoFipe(anoId: string) {
    this.fipeAnoSel.set(anoId);
    if (!anoId) return;
    this.carregandoFipe.set(true);
    this.erroFipe.set('');
    const params = new HttpParams()
      .set('tipo', this.fipeTipo())
      .set('marcaId', this.fipeMarcaSel())
      .set('modeloId', this.fipeModeloSel())
      .set('anoId', anoId);
    this.http.get<CatalogoVeiculoSpec>('/api/frota/catalogo/fipe/detalhe', { params }).subscribe({
      next: (sp) => { this.aplicarFichaTecnica(sp); this.carregandoFipe.set(false); },
      error: (e) => { this.erroFipe.set(mensagemErro(e)); this.carregandoFipe.set(false); },
    });
  }

  private aplicarFichaTecnica(sp: CatalogoVeiculoSpec) {
    this.specAplicada.set(sp);
    this.f.catalogoId = sp.id ?? null;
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
