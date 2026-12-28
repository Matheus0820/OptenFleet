import { DecimalPipe } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, mensagemErro } from '../core/api';
import { Auth } from '../core/auth';
import { CatalogoModeloGrupo, CatalogoVeiculoSpec, FipeOpcao, Propulsao, TipoVeiculo, Veiculo } from '../core/models';
import { Alerta, ConfirmModal, Modal } from '../shared/ui';

const TIPOS_VEICULO: { id: TipoVeiculo; rotulo: string }[] = [
  { id: 'CARRO', rotulo: 'Carro / Picape' },
  { id: 'MOTO', rotulo: 'Moto' },
  { id: 'VAN', rotulo: 'Van / Utilitário' },
  { id: 'CAMINHAO', rotulo: 'Caminhão' },
];

function inferirTipoVeiculoFront(sp: { marca?: string; modelo?: string; versao?: string; alturaMetros?: number; capacidadeCargaKg?: number }): TipoVeiculo {
  const txt = `${sp.marca ?? ''} ${sp.modelo ?? ''} ${sp.versao ?? ''}`.toLowerCase();
  const alt = Number(sp.alturaMetros);
  const carga = Number(sp.capacidadeCargaKg);
  if ((Number.isFinite(alt) && alt > 0 && alt <= 1.35) || /\b(cg\s?\d|bros|biz|pop\s?\d|fazer|factor|lander|xtz|twister|nmax|pcx|scooter|moto|voltz|evs)\b/i.test(txt)) return 'MOTO';
  if ((Number.isFinite(alt) && alt >= 2.55) || (Number.isFinite(carga) && carga >= 2500) || /\b(accelo|delivery|atego|actros|constellation|tector|caminh[aã]o|truck|vuc|ba[uú])\b/i.test(txt)) return 'CAMINHAO';
  if ((Number.isFinite(alt) && alt >= 1.84) || /\b(kangoo|fiorino|dobl[oò]|partner|berlingo|master|sprinter|ducato|transit|jumper|boxer|scudo|expert|jumpy|furg[aã]o|van|kombi|e-deliver)\b/i.test(txt)) return 'VAN';
  return 'CARRO';
}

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
  tipoVeiculo: 'CARRO' as TipoVeiculo,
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

interface AnoOpcaoUnificada {
  id: string;
  rotulo: string;
}

@Component({
  selector: 'app-veiculos',
  imports: [FormsModule, DecimalPipe, Alerta, Modal, ConfirmModal],
  template: `
    <div class="mb-5 flex flex-wrap items-center justify-between gap-4">
      <div>
        <h2 class="text-xl font-bold tracking-tight text-slate-900 dark:text-white">Frota Operacional</h2>
        <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Gerencie carros, motos, vans e caminhões com ficha técnica automática de consumo, autonomia e emissões.</p>
      </div>
      @if (auth.temPermissao('frota:gerenciar')) {
        <button class="btn-primary" type="button" (click)="abrir()">
          <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
          Cadastrar Veículo
        </button>
      }
    </div>

    <app-alerta [texto]="erro()" />

    <!-- Faixa compacta de 4 micro-KPIs -->
    <div class="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
      <div class="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900/90">
        <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400">Total na frota</p>
        <p class="mt-1 text-xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">{{ itens().length }}</p>
        <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">Veículos ativos</p>
      </div>
      <div class="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900/90">
        <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400">Elétricos (Zero CO₂)</p>
        <p class="mt-1 text-xl font-bold tracking-tight tabular-nums text-emerald-600 dark:text-emerald-400">{{ totalEletricos() }}</p>
        <p class="mt-0.5 text-[11px] font-medium text-emerald-600/80 dark:text-emerald-400/80">{{ pctEletricos() }}% da frota</p>
      </div>
      <div class="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900/90">
        <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400">Autonomia média</p>
        <p class="mt-1 text-xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">{{ autonomiaMedia() | number: '1.0-0' }} km</p>
        <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">Por ciclo completo</p>
      </div>
      <div class="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900/90">
        <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400">Capacidade total</p>
        <p class="mt-1 text-xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">{{ capacidadeTotalKg() | number: '1.0-0' }} kg</p>
        <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{{ assentosTotal() }} lugares disponíveis</p>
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
               placeholder="Buscar placa, marca ou modelo…" />
      </div>
      <div class="flex flex-wrap items-center gap-1.5">
        @for (op of filtrosLista; track op.id) {
          <button type="button" (click)="filtro.set(op.id)"
                  class="rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors"
                  [class]="filtro() === op.id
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
            <th class="px-5 py-3">Veículo</th>
            <th class="px-5 py-3">Combustível</th>
            <th class="px-5 py-3">Categoria</th>
            <th class="px-5 py-3">Capacidade</th>
            <th class="px-5 py-3">Autonomia</th>
            <th class="px-5 py-3">Emissão CO₂</th>
            @if (auth.temPermissao('frota:gerenciar')) {
              <th class="px-5 py-3 text-right">Ações</th>
            }
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100 dark:divide-slate-800/80">
          @for (v of itensFiltrados(); track v.id) {
            <tr class="transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
              <td class="px-5 py-3.5">
                <p class="font-semibold text-slate-900 dark:text-white">{{ v.marca }} {{ v.modelo }}</p>
                <p class="mt-0.5 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  {{ v.placa }} · {{ v.anoFabricacao }} · {{ rotuloTipoVeiculo(v.tipoVeiculo) }}
                  @if (v.versao) { · {{ v.versao }} }
                </p>
              </td>
              <td class="px-5 py-3.5">
                <span class="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <span class="h-1.5 w-1.5 rounded-full" [class]="corPontoPropulsao(v.propulsao)"></span>
                  {{ rotuloPropulsaoCurto(v.propulsao) }}
                </span>
              </td>
              <td class="px-5 py-3.5">
                <span class="inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-semibold"
                      [class]="v.categoria === 'Pessoas'
                        ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                        : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'">
                  @if (v.categoria === 'Pessoas') {
                    <svg class="h-3 w-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>
                  } @else {
                    <svg class="h-3 w-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5M12 22V12"/></svg>
                  }
                  {{ v.categoria }}
                </span>
              </td>
              <td class="px-5 py-3.5 text-xs tabular-nums text-slate-700 dark:text-slate-300">
                <p class="font-semibold text-slate-900 dark:text-white">{{ v.capacidadeCargaKg ?? 600 }} kg</p>
                <p class="mt-0.5 text-[11px] text-slate-400">
                  {{ v.capacidadeCarga }} {{ v.categoria === 'Pessoas' ? 'pessoas' : 'itens' }} · {{ v.capacidadePessoas ?? 2 }} lug.
                </p>
              </td>
              <td class="px-5 py-3.5 text-xs tabular-nums text-slate-700 dark:text-slate-300">
                <p class="font-semibold text-slate-900 dark:text-white">{{ v.autonomiaKm | number: '1.0-0' }} km</p>
                @if (v.propulsao === 'ELETRICO') {
                  <p class="mt-0.5 text-[11px] text-emerald-600 dark:text-emerald-400">
                    {{ v.capacidadeBateriaKwh ?? '—' }} kWh · {{ v.consumoKwhPorKm | number: '1.2-3' }} kWh/km
                  </p>
                } @else {
                  <p class="mt-0.5 text-[11px] text-slate-400">
                    {{ v.capacidadeMaximaTanque }} L · {{ v.quilometroPorLitro | number: '1.1-1' }} km/L
                  </p>
                }
              </td>
              <td class="px-5 py-3.5 tabular-nums">
                @if (v.propulsao === 'ELETRICO' || v.emissaoCo2KgPorKm === 0) {
                  <p class="text-xs font-semibold text-emerald-600 dark:text-emerald-400">0 g/km</p>
                  <p class="mt-0.5 text-[11px] text-emerald-600/80 dark:text-emerald-400/80">Zero emissões locais</p>
                } @else {
                  <p class="text-xs font-semibold text-slate-800 dark:text-slate-200">{{ v.emissaoCo2KgPorKm | number: '1.2-3' }} kg/km</p>
                  @if (v.emissoes; as em) {
                    <p class="mt-0.5 text-[11px] text-slate-400">
                      NOx {{ em.noxGPorKm | number: '1.2-3' }}g · CO {{ em.coGPorKm | number: '1.2-2' }}g
                    </p>
                  }
                }
              </td>
              @if (auth.temPermissao('frota:gerenciar')) {
                <td class="px-5 py-3.5 text-right">
                  <div class="inline-flex items-center gap-1">
                    <button class="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
                            type="button" title="Editar veículo" [attr.aria-label]="'Editar ' + v.placa" (click)="editar(v)">
                      <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>
                    </button>
                    <button class="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                            type="button" title="Remover veículo" [attr.aria-label]="'Remover ' + v.placa" (click)="pedirRemocao(v)">
                      <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6"/></svg>
                    </button>
                  </div>
                </td>
              }
            </tr>
          } @empty {
            <tr>
              <td colspan="7" class="px-5 py-10 text-center text-xs text-slate-400">
                {{ busca() || filtro() !== 'TODOS' ? 'Nenhum veículo encontrado com os filtros aplicados.' : 'Nenhum veículo cadastrado.' }}
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>

    @if (aberto()) {
      <app-modal [titulo]="editandoId() ? 'Editar Veículo' : 'Cadastrar Veículo'"
                 subtitulo="Pesquise pelo modelo e escolha o ano para preencher automaticamente consumo, autonomia, altura e emissões."
                 largura="largo"
                 (fechar)="aberto.set(false)">
        <form class="space-y-4" (ngSubmit)="salvar()">
          <!-- BUSCA UNIFICADA INTELIGENTE (CONSULTA PBEV + FIPE DE FORMA TRANSPARENTE) -->
          <div class="rounded-2xl border border-emerald-100 bg-emerald-50/40 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/20">
            <div class="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <span class="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-500 text-white">
                  <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9L18 10l-2-4H8L6 10l-2.5 1.1C2.7 11.3 2 12.1 2 13v3c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/></svg>
                </span>
                <p class="text-xs font-extrabold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">Busca Inteligente de Veículos</p>
              </div>
              <div class="flex flex-wrap gap-1">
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
            </div>

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div class="relative sm:col-span-8">
                <label class="label" for="catBusca">Modelo do veículo (ex.: BYD Dolphin, CG 160 Cargo, Strada, Hilux, Accelo…)</label>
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
                         placeholder="Digite a marca ou modelo do carro, moto, van ou caminhão…" />
                  @if (buscaCatalogo()) {
                    <button type="button" (mousedown)="$event.preventDefault(); limparCatalogo()" aria-label="Limpar busca"
                            class="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-gray-400 hover:text-gray-600">
                      <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
                    </button>
                  }
                </div>

                @if (dropdownCatAberto()) {
                  <ul role="listbox" class="absolute left-0 right-0 z-40 mt-1.5 max-h-60 overflow-y-auto rounded-2xl border border-gray-200 bg-white p-1.5 shadow-xl dark:border-gray-700 dark:bg-gray-900">
                    @if (carregandoCatalogo()) {
                      <li class="px-3 py-3 text-center text-xs text-gray-400">Pesquisando veículos disponíveis…</li>
                    } @else {
                      @for (g of modelosCatalogo(); track g.chave) {
                        <li>
                          <button type="button"
                                  (mousedown)="$event.preventDefault(); selecionarGrupoCatalogo(g)"
                                  class="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors hover:bg-emerald-50 dark:hover:bg-emerald-900/30">
                            <div class="min-w-0">
                              <p class="truncate text-xs font-bold text-gray-800 dark:text-white">{{ g.marca }} {{ g.modelo }}</p>
                              <p class="truncate text-[10px] text-gray-400">{{ g.versao }}@if (g.anos.length) { · {{ formatarAnosGrupo(g) }} }</p>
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
                          Nenhum veículo encontrado para "{{ buscaCatalogo() }}". Você pode preencher os campos manualmente abaixo.
                        </li>
                      }
                    }
                  </ul>
                }
              </div>

              <div class="sm:col-span-4">
                <label class="label" for="catAno">Ano disponível</label>
                <select id="catAno" class="input" name="catAno"
                        [disabled]="!grupoSelecionado() || carregandoAnos()"
                        [ngModel]="anoSelecionadoId()"
                        (ngModelChange)="aoSelecionarAno($event)">
                  <option value="">
                    @if (carregandoAnos()) { Carregando anos… }
                    @else if (grupoSelecionado()) { Escolha o ano… }
                    @else { Selecione um modelo }
                  </option>
                  @for (a of opcoesAno(); track a.id) {
                    <option [value]="a.id">{{ a.rotulo }}</option>
                  }
                </select>
              </div>
            </div>

            @if (carregandoFicha()) {
              <p class="mt-2.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">Carregando ficha técnica completa…</p>
            } @else if (specAplicada(); as sp) {
              <div class="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/90 px-3 py-2 text-[11px] text-emerald-800 dark:bg-gray-900/70 dark:text-emerald-300">
                <span class="inline-flex items-center gap-1.5">
                  <svg class="h-3.5 w-3.5 shrink-0 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>
                  <span>
                    Ficha preenchida: <strong>{{ sp.marca }} {{ sp.modelo }} ({{ sp.ano }})</strong> · Autonomia {{ sp.autonomiaBaseKm }} km · Altura {{ sp.alturaMetros }}m · CO₂ {{ sp.emissoes.co2GPorKm }} g/km
                    @if (sp.origemDados === 'FIPE_ESTIMADO') {
                      <span class="ml-1 font-semibold text-amber-600 dark:text-amber-400">(consumo estimado pela categoria — ajuste se desejar)</span>
                    }
                  </span>
                </span>
              </div>
            }
          </div>

          <!-- DADOS DO VEÍCULO -->
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div><label class="label" for="marca">Marca</label><input id="marca" class="input" name="marca" [(ngModel)]="f.marca" required /></div>
            <div><label class="label" for="modelo">Modelo</label><input id="modelo" class="input" name="modelo" [(ngModel)]="f.modelo" required /></div>
            <div><label class="label" for="versao">Versão / Motorização</label><input id="versao" class="input" name="versao" [(ngModel)]="f.versao" placeholder="Ex.: 2.8 Turbo Diesel ou 45 kWh" /></div>
            <div>
              <label class="label" for="prop">Tipo de combustível</label>
              <select id="prop" class="input" name="prop" [(ngModel)]="f.propulsao">
                @for (p of propulsoes; track p.id) { <option [value]="p.id">{{ p.rotulo }}</option> }
              </select>
            </div>
            <div>
              <label class="label" for="tipoV">Tipo do veículo (ícone no mapa)</label>
              <select id="tipoV" class="input" name="tipoV" [(ngModel)]="f.tipoVeiculo">
                @for (t of tiposVeiculo; track t.id) { <option [value]="t.id">{{ t.rotulo }}</option> }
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
            <div><label class="label" for="alt">Altura máxima (metros)</label><input id="alt" class="input" type="number" min="0.8" max="5" step="0.01" name="alt" [(ngModel)]="f.alturaMetros" /></div>
            <div><label class="label" for="aut">Autonomia base (km) {{ ehEletrico() ? '*' : '(opcional)' }}</label><input id="aut" class="input" type="number" min="20" name="aut" [(ngModel)]="f.autonomiaBaseKm" [required]="ehEletrico()" placeholder="Ex.: 210" /></div>

            @if (ehEletrico()) {
              <div><label class="label" for="bat">Bateria (kWh)</label><input id="bat" class="input" type="number" min="1" step="0.1" name="bat" [(ngModel)]="f.capacidadeBateriaKwh" placeholder="Ex.: 45" /></div>
              <div><label class="label" for="ckwh">Consumo elétrico (kWh/km)</label><input id="ckwh" class="input" type="number" min="0.01" step="0.001" name="ckwh" [(ngModel)]="f.consumoKwhPorKm" placeholder="Ex.: 0.214" /></div>
            } @else {
              <div><label class="label" for="tanque">Tanque (L)</label><input id="tanque" class="input" type="number" min="1" name="tanque" [(ngModel)]="f.capacidadeMaximaTanque" required /></div>
              <div><label class="label" for="kml">Consumo médio (km/L)</label><input id="kml" class="input" type="number" min="0.1" step="0.1" name="kml" [(ngModel)]="f.quilometroPorLitro" required /></div>
            }
          </div>

          @if (!ehEletrico()) {
            <div class="rounded-2xl border border-gray-100 bg-gray-50/70 p-3.5 dark:border-gray-800 dark:bg-gray-800/40">
              <p class="label mb-2">Emissões Multigás (g/km — preenchido automaticamente ou opcional)</p>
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
  tiposVeiculo = TIPOS_VEICULO;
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

  busca = signal('');
  filtro = signal<'TODOS' | 'ELETRICO' | 'COMBUSTAO' | 'VAN' | 'MOTO'>('TODOS');
  readonly filtrosLista: { id: 'TODOS' | 'ELETRICO' | 'COMBUSTAO' | 'VAN' | 'MOTO'; rotulo: string }[] = [
    { id: 'TODOS', rotulo: 'Todos' },
    { id: 'ELETRICO', rotulo: 'Elétrico' },
    { id: 'COMBUSTAO', rotulo: 'Combustão' },
    { id: 'VAN', rotulo: 'Vans' },
    { id: 'MOTO', rotulo: 'Motos' },
  ];

  totalEletricos = computed(() => this.itens().filter((v) => v.propulsao === 'ELETRICO').length);
  pctEletricos = computed(() => (this.itens().length ? Math.round((this.totalEletricos() / this.itens().length) * 100) : 0));
  autonomiaMedia = computed(() => {
    const arr = this.itens();
    return arr.length ? Math.round(arr.reduce((s, v) => s + (v.autonomiaKm || 0), 0) / arr.length) : 0;
  });
  capacidadeTotalKg = computed(() => this.itens().reduce((s, v) => s + (v.capacidadeCargaKg ?? 600), 0));
  assentosTotal = computed(() => this.itens().reduce((s, v) => s + (v.capacidadePessoas ?? 2), 0));

  itensFiltrados = computed(() => {
    const q = this.busca().trim().toLowerCase();
    const flt = this.filtro();
    return this.itens().filter((v) => {
      if (flt === 'ELETRICO' && v.propulsao !== 'ELETRICO') return false;
      if (flt === 'COMBUSTAO' && v.propulsao === 'ELETRICO') return false;
      if (flt === 'VAN' && v.tipoVeiculo !== 'VAN') return false;
      if (flt === 'MOTO' && v.tipoVeiculo !== 'MOTO') return false;
      if (!q) return true;
      return `${v.marca} ${v.modelo} ${v.placa} ${v.versao ?? ''}`.toLowerCase().includes(q);
    });
  });

  // Busca unificada (PBEV + FIPE de forma transparente ao usuário)
  buscaCatalogo = signal('');
  filtroPropulsaoCat = signal('');
  modelosCatalogo = signal<CatalogoModeloGrupo[]>([]);
  carregandoCatalogo = signal(false);
  carregandoAnos = signal(false);
  carregandoFicha = signal(false);
  dropdownCatAberto = signal(false);
  grupoSelecionado = signal<CatalogoModeloGrupo | null>(null);
  opcoesAno = signal<AnoOpcaoUnificada[]>([]);
  anoSelecionadoId = signal('');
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

  formatarAnosGrupo(g: CatalogoModeloGrupo) {
    const anos = g.anos.map((a) => a.ano);
    return anos.length === 1 ? `Ano: ${anos[0]}` : `Anos: ${anos.join(', ')}`;
  }

  rotuloTipoVeiculo(t?: TipoVeiculo) {
    switch (t) {
      case 'MOTO': return 'Moto';
      case 'VAN': return 'Van';
      case 'CAMINHAO': return 'Caminhão';
      default: return 'Carro';
    }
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

  corPontoPropulsao(p?: Propulsao) {
    switch (p) {
      case 'ELETRICO': return 'bg-emerald-500';
      case 'HIBRIDO': return 'bg-cyan-500';
      case 'DIESEL': return 'bg-amber-500';
      default: return 'bg-blue-500';
    }
  }

  private resetarCatalogo() {
    this.buscaCatalogo.set('');
    this.filtroPropulsaoCat.set('');
    this.grupoSelecionado.set(null);
    this.opcoesAno.set([]);
    this.anoSelecionadoId.set('');
    this.specAplicada.set(null);
    this.dropdownCatAberto.set(false);
    this.carregandoAnos.set(false);
    this.carregandoFicha.set(false);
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
      tipoVeiculo: v.tipoVeiculo ?? inferirTipoVeiculoFront(v),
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
    this.timerBusca = setTimeout(() => this.buscarNoCatalogo(termo), 220);
  }

  limparCatalogo() {
    this.buscaCatalogo.set('');
    this.grupoSelecionado.set(null);
    this.opcoesAno.set([]);
    this.anoSelecionadoId.set('');
    this.specAplicada.set(null);
    this.buscarNoCatalogo('');
  }

  private buscarNoCatalogo(termo: string) {
    this.carregandoCatalogo.set(true);
    let params = new HttpParams().set('limite', '30');
    if (termo.trim()) params = params.set('q', termo.trim());
    if (this.filtroPropulsaoCat()) params = params.set('propulsao', this.filtroPropulsaoCat());

    this.http.get<CatalogoModeloGrupo[]>('/api/frota/catalogo/modelos', { params }).subscribe({
      next: (r) => { this.modelosCatalogo.set(r); this.carregandoCatalogo.set(false); },
      error: () => this.carregandoCatalogo.set(false),
    });
  }

  selecionarGrupoCatalogo(g: CatalogoModeloGrupo) {
    this.grupoSelecionado.set(g);
    this.buscaCatalogo.set(g.origem === 'fipe' ? `${g.marca} ${g.modelo}` : `${g.marca} ${g.modelo} — ${g.versao}`);
    this.dropdownCatAberto.set(false);
    this.opcoesAno.set([]);
    this.anoSelecionadoId.set('');

    if (g.origem === 'fipe' && g.fipeTipo && g.fipeMarcaId && g.fipeModeloId) {
      this.carregandoAnos.set(true);
      const params = new HttpParams()
        .set('tipo', g.fipeTipo)
        .set('marcaId', g.fipeMarcaId)
        .set('modeloId', g.fipeModeloId);
      this.http.get<FipeOpcao[]>('/api/frota/catalogo/fipe/anos', { params }).subscribe({
        next: (anos) => {
          this.carregandoAnos.set(false);
          const lista = anos.map((a) => ({ id: a.codigo, rotulo: a.nome }));
          this.opcoesAno.set(lista);
          if (lista.length) {
            this.anoSelecionadoId.set(lista[0].id);
            this.aoSelecionarAno(lista[0].id);
          }
        },
        error: (e) => { this.carregandoAnos.set(false); this.erroModal.set(mensagemErro(e)); },
      });
      return;
    }

    const lista = g.anos.map((a) => ({ id: a.id, rotulo: `${a.ano} (${a.autonomiaBaseKm} km · ${a.co2GPorKm} g/km)` }));
    this.opcoesAno.set(lista);
    if (lista.length) {
      this.anoSelecionadoId.set(lista[0].id);
      this.aoSelecionarAno(lista[0].id);
    }
  }

  aoSelecionarAno(anoId: string) {
    this.anoSelecionadoId.set(anoId);
    const g = this.grupoSelecionado();
    if (!anoId || !g) return;

    this.carregandoFicha.set(true);
    if (g.origem === 'fipe' && g.fipeTipo && g.fipeMarcaId && g.fipeModeloId) {
      const params = new HttpParams()
        .set('tipo', g.fipeTipo)
        .set('marcaId', g.fipeMarcaId)
        .set('modeloId', g.fipeModeloId)
        .set('anoId', anoId);
      this.http.get<CatalogoVeiculoSpec>('/api/frota/catalogo/fipe/detalhe', { params }).subscribe({
        next: (sp) => { this.aplicarFichaTecnica(sp); this.carregandoFicha.set(false); },
        error: (e) => { this.erroModal.set(mensagemErro(e)); this.carregandoFicha.set(false); },
      });
      return;
    }

    this.http.get<CatalogoVeiculoSpec>(`/api/frota/catalogo/${anoId}`).subscribe({
      next: (sp) => { this.aplicarFichaTecnica(sp); this.carregandoFicha.set(false); },
      error: (e) => { this.erroModal.set(mensagemErro(e)); this.carregandoFicha.set(false); },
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
    this.f.tipoVeiculo = inferirTipoVeiculoFront(sp);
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
      tipoVeiculo: this.f.tipoVeiculo,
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
