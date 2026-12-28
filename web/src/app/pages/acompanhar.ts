import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, ElementRef, OnDestroy, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import * as L from 'leaflet';
import { mensagemErro } from '../core/api';
import { TipoVeiculo } from '../core/models';
import { anguloDirecaoGraus, svgVeiculoTopDown } from '../shared/veiculo-3d';

type EstadoTracking = 'AGENDADO' | 'EM_FILA' | 'A_CAMINHO' | 'NO_LOCAL' | 'CONCLUIDO' | 'NAO_ATENDIDO';

interface TrackingResposta {
  estado: EstadoTracking;
  empresa: {
    nomeFantasia: string;
    corPrimaria: string;
    corSecundaria: string;
    logoUrl: string | null;
  };
  cliente: {
    nome: string;
    tipoServico: string;
    corServico: string;
    latitude: number | null;
    longitude: number | null;
    janelaPrevista: string | null;
    duracaoPrevistaMin: number;
  };
  equipe: {
    veiculo: string;
    tipoVeiculo?: TipoVeiculo;
    membros: { nome: string; funcao: string }[];
  };
  fila: {
    paradasAntes: number;
    etaMinutos: number | null;
    horaPrevistaChegada: string | null;
  };
  equipePosicao: {
    lat: number;
    lng: number;
    raioMetros?: number;
    aproximada: boolean;
    emAtendimentoOutroLocal?: boolean;
    distanciaKm?: number | null;
    distanciaAproximadaKm?: number | null;
    proximidadeLabel: string;
    atualizadaEm?: string | null;
  } | null;
  trajeto: {
    coordenadas: [number, number][];
    distanciaKm: number | null;
    duracaoMin: number | null;
  } | null;
  atendimento: {
    chegouEm: string;
    duracaoPrevistaMin: number;
    previsaoTerminoEm: string;
    horaPrevistaTermino: string | null;
    minutosDecorridos: number;
    minutosRestantes: number;
  } | null;
  conclusao: {
    chegouEm: string | null;
    concluiuEm: string | null;
    duracaoRealMin: number | null;
    motivoNaoAtendimento: string;
    avaliacao: { nota: number; comentario: string; avaliadoEm: string | null } | null;
  } | null;
  atualizadoEm: string;
}

@Component({
  selector: 'app-acompanhar',
  imports: [DatePipe, FormsModule],
  styles: [`
    @keyframes optenPulseRing {
      0% { transform: scale(0.75); opacity: 0.55; }
      70% { transform: scale(1.7); opacity: 0; }
      100% { transform: scale(1.7); opacity: 0; }
    }
    .opten-pulse-ring { animation: optenPulseRing 2s cubic-bezier(0.215, 0.61, 0.355, 1) infinite; }
  `],
  template: `
    @if (carregando()) {
      <div class="flex min-h-dvh flex-col items-center justify-center gap-3 bg-[#edf7f2] p-6 text-slate-800">
        <div class="h-11 w-11 animate-spin rounded-full border-4 border-emerald-500 border-t-transparent"></div>
        <p class="text-sm font-extrabold">Carregando acompanhamento ao vivo…</p>
        <p class="text-xs text-slate-500">Conectando ao posicionamento da equipe</p>
      </div>
    } @else if (erro()) {
      <div class="flex min-h-dvh items-center justify-center bg-slate-50 p-6">
        <div class="w-full max-w-md rounded-3xl border border-red-200 bg-white p-8 text-center shadow-sm">
          <div class="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600">
            <svg class="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 8v4m0 4h.01"/></svg>
          </div>
          <h1 class="text-lg font-extrabold text-slate-900">Link indisponível</h1>
          <p class="mt-2 text-sm text-slate-500">{{ erro() }}</p>
        </div>
      </div>
    } @else if (dados(); as d) {
      @if (temMapa()) {
        <!-- ================================================================ -->
        <!-- MODO IMERSIVO TELA CHEIA (UBER / IFOOD) — EM_FILA & A_CAMINHO    -->
        <!-- ================================================================ -->
        <div class="relative h-dvh w-screen overflow-hidden"
             [class]="ehMidnight() ? 'bg-[#07151a] text-white' : 'bg-[#edf7f2] text-slate-900'">

          <!-- MAPA 100% TELA CHEIA -->
          <div #mapaEl
               class="opten-map absolute inset-0 h-full w-full"
               style="z-index: 1"
               [class.opten-map-esmeralda]="estiloMapa() === 'esmeralda'"
               [class.opten-map-midnight]="estiloMapa() === 'midnight'"
               [class.opten-map-ruas]="estiloMapa() === 'ruas'"></div>

          <!-- BARRA SUPERIOR FLUTUANTE (GLASSMORPHISM) -->
          <div class="pointer-events-none fixed inset-x-0 top-0 z-20 p-3 sm:p-4">
            <div class="pointer-events-auto mx-auto flex max-w-xl items-center justify-between gap-2.5 rounded-2xl border px-3.5 py-2.5 shadow-lg backdrop-blur-xl transition-colors"
                 [class]="ehMidnight()
                   ? 'border-slate-700/80 bg-slate-950/80 text-white'
                   : 'border-white/80 bg-white/88 text-slate-900'">
              <div class="flex min-w-0 items-center gap-2.5">
                @if (d.empresa.logoUrl) {
                  <img [src]="d.empresa.logoUrl" [alt]="d.empresa.nomeFantasia"
                       class="h-9 w-9 shrink-0 rounded-xl border border-slate-200/70 bg-white object-contain p-1" />
                } @else {
                  <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-black text-white shadow-sm"
                       [style.backgroundColor]="d.empresa.corPrimaria">
                    {{ d.empresa.nomeFantasia.slice(0, 2).toUpperCase() }}
                  </div>
                }
                <div class="min-w-0">
                  <p class="truncate text-xs font-extrabold">{{ d.empresa.nomeFantasia }}</p>
                  <div class="flex items-center gap-1.5 text-[11px]" [class]="ehMidnight() ? 'text-slate-400' : 'text-slate-500'">
                    <span class="truncate">{{ d.cliente.nome }}</span>
                    <span>·</span>
                    <span class="truncate font-semibold" [style.color]="d.cliente.corServico">{{ d.cliente.tipoServico }}</span>
                  </div>
                </div>
              </div>

              <div class="flex shrink-0 items-center gap-1.5">
                <span class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider"
                      [class]="ehMidnight() ? 'bg-emerald-500/20 text-emerald-300' : 'bg-emerald-50 text-emerald-700'">
                  <span class="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500"></span>
                  Ao vivo
                </span>
              </div>
            </div>

            <!-- CONTROLES FLUTUANTES DO MAPA (ESTILO + RECENTRAR) -->
            <div class="mx-auto mt-2.5 flex max-w-xl items-center justify-between gap-2">
              <div class="pointer-events-auto inline-flex rounded-xl border p-0.5 text-[10px] font-bold shadow-md backdrop-blur-xl"
                   [class]="ehMidnight()
                     ? 'border-slate-700/80 bg-slate-950/80 text-slate-300'
                     : 'border-white/80 bg-white/88 text-slate-600'">
                <button type="button" (click)="estiloMapa.set('esmeralda')"
                        class="rounded-lg px-2.5 py-1 transition"
                        [class]="estiloMapa() === 'esmeralda' ? 'bg-emerald-600 text-white shadow-sm' : 'hover:opacity-80'">
                  Esmeralda
                </button>
                <button type="button" (click)="estiloMapa.set('midnight')"
                        class="rounded-lg px-2.5 py-1 transition"
                        [class]="estiloMapa() === 'midnight' ? 'bg-slate-900 text-white shadow-sm' : 'hover:opacity-80'">
                  Midnight
                </button>
                <button type="button" (click)="estiloMapa.set('ruas')"
                        class="rounded-lg px-2.5 py-1 transition"
                        [class]="estiloMapa() === 'ruas' ? 'bg-slate-800 text-white shadow-sm' : 'hover:opacity-80'">
                  Ruas
                </button>
              </div>

              <button type="button" (click)="recentrarMapa()" title="Centralizar mapa"
                      class="pointer-events-auto flex h-8 w-8 items-center justify-center rounded-xl border shadow-md backdrop-blur-xl transition active:scale-95"
                      [class]="ehMidnight()
                        ? 'border-slate-700/80 bg-slate-950/80 text-slate-200 hover:bg-slate-900'
                        : 'border-white/80 bg-white/90 text-slate-700 hover:bg-white'">
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/></svg>
              </button>
            </div>

            <!-- AVISO DE TRANSIÇÃO DE STATUS -->
            @if (avisoTransicao()) {
              <div class="pointer-events-auto mx-auto mt-2.5 flex max-w-xl items-center justify-between gap-3 rounded-2xl border border-emerald-400/50 bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg">
                <span>{{ avisoTransicao() }}</span>
                <button type="button" (click)="avisoTransicao.set('')" class="text-white/80 hover:text-white">✕</button>
              </div>
            }
          </div>

          <!-- BOTTOM SHEET FLUTUANTE (ESTILO UBER / IFOOD) -->
          <div class="pointer-events-none fixed inset-x-0 bottom-0 z-20 sm:p-4">
            <div class="pointer-events-auto mx-auto max-w-xl rounded-t-[28px] border shadow-2xl backdrop-blur-xl transition-all sm:rounded-[28px]"
                 [class]="ehMidnight()
                   ? 'border-slate-700/80 bg-slate-950/92 text-white'
                   : 'border-white/90 bg-white/95 text-slate-900'">

              <!-- ALÇA PARA RECOLHER / EXPANDIR -->
              <button type="button" (click)="sheetRecolhido.set(!sheetRecolhido())"
                      class="flex w-full items-center justify-center pt-2.5 pb-1"
                      [attr.aria-label]="sheetRecolhido() ? 'Expandir detalhes' : 'Recolher detalhes'">
                <span class="h-1.5 w-11 rounded-full" [class]="ehMidnight() ? 'bg-slate-700' : 'bg-slate-200'"></span>
              </button>

              <div class="space-y-3.5 px-5 pb-5 pt-1">
                <!-- CABEÇALHO DO STATUS + ETA GIGANTE -->
                <div class="flex items-start justify-between gap-3">
                  <div class="min-w-0">
                    @if (d.estado === 'A_CAMINHO') {
                      <span class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider"
                            [class]="ehMidnight() ? 'bg-emerald-500/20 text-emerald-300' : 'bg-emerald-50 text-emerald-700'">
                        <span class="h-1.5 w-1.5 animate-ping rounded-full bg-emerald-500"></span>
                        Você é o próximo
                      </span>
                      <h2 class="mt-1.5 text-lg font-black leading-tight sm:text-xl">Equipe a caminho</h2>
                    } @else {
                      <span class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider"
                            [class]="ehMidnight() ? 'bg-amber-500/20 text-amber-300' : 'bg-amber-50 text-amber-800'">
                        Falta{{ d.fila.paradasAntes === 1 ? '' : 'm' }} {{ d.fila.paradasAntes }} atendimento{{ d.fila.paradasAntes === 1 ? '' : 's' }} antes
                      </span>
                      <h2 class="mt-1.5 text-lg font-black leading-tight sm:text-xl">
                        {{ d.equipePosicao?.emAtendimentoOutroLocal ? 'Em atendimento na região' : 'Equipe em rota na região' }}
                      </h2>
                    }
                    <p class="mt-0.5 text-xs font-semibold" [class]="ehMidnight() ? 'text-slate-400' : 'text-slate-500'">
                      {{ d.equipePosicao?.proximidadeLabel || 'Acompanhe o deslocamento no mapa.' }}
                    </p>
                  </div>

                  @if (d.fila.horaPrevistaChegada) {
                    <div class="shrink-0 rounded-2xl px-3.5 py-2 text-right text-white shadow-md"
                         [style.backgroundColor]="d.estado === 'A_CAMINHO' ? d.empresa.corPrimaria : '#0f172a'">
                      <p class="text-[9px] font-bold uppercase tracking-wider text-white/75">Previsão</p>
                      <p class="font-mono text-xl font-black leading-none sm:text-2xl">{{ d.fila.horaPrevistaChegada }}</p>
                      @if (d.fila.etaMinutos) {
                        <p class="mt-0.5 text-[10px] font-bold text-white/90">~{{ formatarMinutos(d.fila.etaMinutos) }}</p>
                      }
                    </div>
                  }
                </div>

                @if (!sheetRecolhido()) {
                  <!-- STEPPER DE 4 ETAPAS -->
                  <div class="grid grid-cols-4 gap-2 text-center text-[10px] font-bold">
                    @for (etapa of etapas(); track etapa.id; let i = $index) {
                      <div class="space-y-1">
                        <div class="h-1.5 w-full rounded-full transition-colors"
                             [style.backgroundColor]="indiceEtapa() >= i ? d.empresa.corPrimaria : (ehMidnight() ? '#1e293b' : '#e2e8f0')"></div>
                        <span [class]="indiceEtapa() >= i ? (ehMidnight() ? 'text-white' : 'text-slate-900') : 'text-slate-400'">
                          {{ etapa.label }}
                        </span>
                      </div>
                    }
                  </div>

                  <!-- AVISO DE PRIVACIDADE (SOMENTE EM_FILA) -->
                  @if (d.estado === 'EM_FILA') {
                    <div class="flex items-center gap-2 rounded-2xl px-3 py-2 text-[11px]"
                         [class]="ehMidnight() ? 'bg-slate-900/90 text-slate-300' : 'bg-slate-50 text-slate-600'">
                      <svg class="h-4 w-4 shrink-0 text-emerald-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
                      <span>Exibindo <strong>região aproximada</strong> para proteger a privacidade dos outros clientes.</span>
                    </div>
                  }

                  <!-- CARD COMPACTO DA EQUIPE & VEÍCULO -->
                  <div class="flex flex-wrap items-center justify-between gap-2 border-t pt-3"
                       [class]="ehMidnight() ? 'border-slate-800' : 'border-slate-100'">
                    <div class="flex items-center gap-2.5">
                      <div class="flex -space-x-2">
                        @for (m of d.equipe.membros.slice(0, 3); track m.nome) {
                          <div class="flex h-8 w-8 items-center justify-center rounded-full border-2 text-[11px] font-black text-white shadow-sm"
                               [class]="ehMidnight() ? 'border-slate-950' : 'border-white'"
                               [style.backgroundColor]="d.empresa.corPrimaria">
                            {{ m.nome.slice(0, 1).toUpperCase() }}
                          </div>
                        }
                      </div>
                      <div>
                        <p class="text-xs font-extrabold">{{ d.equipe.veiculo }}</p>
                        <p class="text-[11px]" [class]="ehMidnight() ? 'text-slate-400' : 'text-slate-500'">
                          {{ nomesEquipe(d.equipe.membros) }}
                        </p>
                      </div>
                    </div>
                    <span class="text-[10px] font-semibold" [class]="ehMidnight() ? 'text-slate-500' : 'text-slate-400'">
                      Atualizado {{ d.atualizadoEm | date: 'HH:mm:ss' }}
                    </span>
                  </div>
                }
              </div>
            </div>
          </div>
        </div>
      } @else {
        <!-- ================================================================ -->
        <!-- TELAS SEM MAPA (AGENDADO · NO_LOCAL · CONCLUIDO · NAO_ATENDIDO)  -->
        <!-- ================================================================ -->
        <div class="min-h-dvh bg-gradient-to-b from-slate-50 to-slate-100/80 px-4 py-6 text-slate-900 sm:py-10">
          <div class="mx-auto max-w-lg space-y-4">

            <!-- HEADER WHITE-LABEL -->
            <header class="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-sm">
              <div class="flex items-center gap-3">
                @if (d.empresa.logoUrl) {
                  <img [src]="d.empresa.logoUrl" [alt]="d.empresa.nomeFantasia" class="h-9 w-9 rounded-xl border border-slate-100 bg-white object-contain p-1" />
                } @else {
                  <div class="flex h-9 w-9 items-center justify-center rounded-xl text-xs font-black text-white"
                       [style.backgroundColor]="d.empresa.corPrimaria">
                    {{ d.empresa.nomeFantasia.slice(0, 2).toUpperCase() }}
                  </div>
                }
                <div>
                  <p class="text-[10px] font-bold uppercase tracking-wider text-slate-400">Acompanhamento</p>
                  <h1 class="text-sm font-extrabold text-slate-900">{{ d.empresa.nomeFantasia }}</h1>
                </div>
              </div>
              <span class="rounded-full px-3 py-1 text-[11px] font-bold"
                    [style.backgroundColor]="d.cliente.corServico + '1a'"
                    [style.color]="d.cliente.corServico">
                {{ d.cliente.tipoServico }}
              </span>
            </header>

            <!-- CARD PRINCIPAL -->
            <section class="overflow-hidden rounded-[28px] border border-slate-200/80 bg-white shadow-xl shadow-slate-200/50">
              <!-- BARRA DE PROGRESSO NO TOPO -->
              <div class="border-b border-slate-100 px-6 py-4">
                <p class="mb-3 text-center text-xs font-extrabold text-slate-700">{{ d.cliente.nome }}</p>
                <div class="grid grid-cols-4 gap-2 text-center text-[10px] font-bold">
                  @for (etapa of etapas(); track etapa.id; let i = $index) {
                    <div class="space-y-1">
                      <div class="h-1.5 w-full rounded-full"
                           [style.backgroundColor]="indiceEtapa() >= i ? d.empresa.corPrimaria : '#e2e8f0'"></div>
                      <span [class]="indiceEtapa() >= i ? 'text-slate-900' : 'text-slate-400'">{{ etapa.label }}</span>
                    </div>
                  }
                </div>
              </div>

              <!-- AGENDADO -->
              @if (d.estado === 'AGENDADO') {
                <div class="p-7 text-center">
                  <div class="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-100 text-slate-700">
                    <svg class="h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>
                  </div>
                  <h2 class="text-xl font-black text-slate-900">Atendimento agendado</h2>
                  <p class="mt-2 text-sm text-slate-500">
                    Nossa equipe ainda não iniciou o deslocamento de hoje. Assim que sairmos, o mapa ao vivo aparecerá automaticamente aqui.
                  </p>
                  @if (d.cliente.janelaPrevista) {
                    <div class="mt-5 inline-flex items-center gap-2 rounded-2xl bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-700">
                      <span>Janela prevista:</span>
                      <span class="font-mono text-sm text-emerald-700">{{ d.cliente.janelaPrevista }}</span>
                    </div>
                  }
                </div>
              }

              <!-- NO LOCAL (SEM MAPA DE ROTA + PREVISÃO DE FINALIZAÇÃO) -->
              @if (d.estado === 'NO_LOCAL' && d.atendimento; as at) {
                <div class="p-7 text-center">
                  <div class="relative mx-auto mb-4 flex h-16 w-16 items-center justify-center">
                    <span class="opten-pulse-ring absolute inset-0 rounded-2xl opacity-30" [style.backgroundColor]="d.empresa.corPrimaria"></span>
                    <div class="relative flex h-16 w-16 items-center justify-center rounded-2xl text-white shadow-lg" [style.backgroundColor]="d.empresa.corPrimaria">
                      <svg class="h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>
                    </div>
                  </div>
                  <span class="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-extrabold text-emerald-700">
                    <span class="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500"></span>
                    Equipe no ponto de trabalho
                  </span>
                  <h2 class="mt-2.5 text-xl font-black text-slate-900">A equipe já chegou ao local</h2>
                  <p class="mt-1 text-xs text-slate-500">
                    O rastreamento do trajeto foi encerrado automaticamente após a chegada.
                  </p>

                  <!-- BARRA DE PROGRESSO DO ATENDIMENTO -->
                  <div class="mt-5 rounded-2xl bg-slate-50 p-4 text-left">
                    <div class="mb-2 flex items-center justify-between text-[11px] font-bold">
                      <span class="text-slate-500">Progresso estimado</span>
                      <span class="text-emerald-700">{{ progressoAtendimentoPct(at) }}%</span>
                    </div>
                    <div class="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                      <div class="h-full rounded-full transition-all duration-500"
                           [style.width.%]="progressoAtendimentoPct(at)"
                           [style.backgroundColor]="d.empresa.corPrimaria"></div>
                    </div>
                  </div>

                  <div class="mt-3 grid grid-cols-2 gap-3 text-left">
                    <div class="rounded-2xl border border-slate-100 bg-slate-50/70 p-4">
                      <p class="text-[10px] font-bold uppercase tracking-wider text-slate-400">Chegada</p>
                      <p class="mt-1 font-mono text-xl font-black text-slate-900">{{ at.chegouEm | date: 'HH:mm' }}</p>
                      <p class="text-[11px] text-slate-500">{{ formatarMinutos(at.minutosDecorridos) }} no local</p>
                    </div>
                    <div class="rounded-2xl border border-emerald-200/70 bg-emerald-50/70 p-4">
                      <p class="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Previsão de término</p>
                      <p class="mt-1 font-mono text-xl font-black text-emerald-800">{{ at.horaPrevistaTermino || '--:--' }}</p>
                      <p class="text-[11px] font-semibold text-emerald-700">
                        {{ at.minutosRestantes > 0 ? 'Faltam ~' + formatarMinutos(at.minutosRestantes) : 'Finalizando' }}
                      </p>
                    </div>
                  </div>
                </div>
              }

              <!-- CONCLUÍDO / NÃO ATENDIDO (SEM MAPA + AVALIAÇÃO CSAT) -->
              @if ((d.estado === 'CONCLUIDO' || d.estado === 'NAO_ATENDIDO') && d.conclusao; as conc) {
                <div class="p-7 text-center">
                  <div class="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl shadow-lg"
                       [class]="d.estado === 'CONCLUIDO' ? 'bg-emerald-600 text-white' : 'bg-amber-500 text-white'">
                    @if (d.estado === 'CONCLUIDO') {
                      <svg class="h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8"><polyline points="20 6 9 17 4 12"/></svg>
                    } @else {
                      <svg class="h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="12" cy="12" r="10"/><path d="M12 8v4m0 4h.01"/></svg>
                    }
                  </div>
                  <h2 class="text-2xl font-black text-slate-900">
                    {{ d.estado === 'CONCLUIDO' ? 'Serviço concluído!' : 'Atendimento não realizado' }}
                  </h2>
                  <p class="mt-1.5 text-sm text-slate-500">
                    {{ d.estado === 'CONCLUIDO'
                      ? 'Nossa equipe finalizou o atendimento no local. O rastreamento da rota foi encerrado.'
                      : (conc.motivoNaoAtendimento || 'A equipe registrou um impedimento no local. Entre em contato para reagendar.') }}
                  </p>

                  <div class="mt-5 grid grid-cols-3 gap-2.5 text-center">
                    <div class="rounded-2xl bg-slate-50 p-3">
                      <p class="text-[10px] font-bold uppercase text-slate-400">Início</p>
                      <p class="mt-0.5 font-mono text-sm font-black text-slate-900">{{ conc.chegouEm ? (conc.chegouEm | date: 'HH:mm') : '—' }}</p>
                    </div>
                    <div class="rounded-2xl bg-slate-50 p-3">
                      <p class="text-[10px] font-bold uppercase text-slate-400">Término</p>
                      <p class="mt-0.5 font-mono text-sm font-black text-slate-900">{{ conc.concluiuEm ? (conc.concluiuEm | date: 'HH:mm') : '—' }}</p>
                    </div>
                    <div class="rounded-2xl bg-slate-50 p-3">
                      <p class="text-[10px] font-bold uppercase text-slate-400">Duração</p>
                      <p class="mt-0.5 font-mono text-sm font-black text-slate-900">{{ conc.duracaoRealMin ? formatarMinutos(conc.duracaoRealMin) : '—' }}</p>
                    </div>
                  </div>

                  <!-- AVALIAÇÃO CSAT -->
                  <div class="mt-6 border-t border-slate-100 pt-5 text-left">
                    @if (conc.avaliacao; as av) {
                      <div class="rounded-2xl bg-emerald-50/80 p-4 text-center">
                        <p class="text-xs font-extrabold text-emerald-800">Obrigado pela sua avaliação!</p>
                        <p class="mt-1 text-2xl tracking-wider text-amber-400">{{ '★'.repeat(av.nota) }}{{ '☆'.repeat(5 - av.nota) }}</p>
                        @if (av.comentario) {
                          <p class="mt-1.5 text-xs italic text-slate-600">“{{ av.comentario }}”</p>
                        }
                      </div>
                    } @else {
                      <p class="text-center text-sm font-extrabold text-slate-900">Como você avalia o atendimento?</p>
                      <div class="mt-3 flex justify-center gap-2.5">
                        @for (n of [1, 2, 3, 4, 5]; track n) {
                          <button type="button" (click)="notaSelecionada.set(n)"
                                  class="text-3xl transition-transform hover:scale-115 active:scale-95"
                                  [class]="notaSelecionada() >= n ? 'text-amber-400' : 'text-slate-200'">
                            ★
                          </button>
                        }
                      </div>
                      <textarea [(ngModel)]="comentarioAvaliacao" rows="2" maxlength="400"
                                placeholder="Conte rapidamente como foi sua experiência (opcional)…"
                                class="mt-3 w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs outline-none focus:border-emerald-500"></textarea>
                      @if (erroAvaliacao()) {
                        <p class="mt-1.5 text-xs font-semibold text-red-600">{{ erroAvaliacao() }}</p>
                      }
                      <button type="button" (click)="enviarAvaliacao()" [disabled]="enviandoAvaliacao() || notaSelecionada() === 0"
                              class="mt-3 w-full rounded-2xl py-3 text-xs font-extrabold text-white shadow-md transition disabled:opacity-45"
                              [style.backgroundColor]="d.empresa.corPrimaria">
                        {{ enviandoAvaliacao() ? 'Enviando avaliação…' : 'Enviar avaliação' }}
                      </button>
                    }
                  </div>
                </div>
              }

              <!-- RODAPÉ DA EQUIPE -->
              <div class="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-6 py-3.5">
                <div class="flex items-center gap-2.5">
                  <div class="flex -space-x-2">
                    @for (m of d.equipe.membros.slice(0, 3); track m.nome) {
                      <div class="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-[10px] font-black text-white"
                           [style.backgroundColor]="d.empresa.corPrimaria">
                        {{ m.nome.slice(0, 1).toUpperCase() }}
                      </div>
                    }
                  </div>
                  <div>
                    <p class="text-xs font-bold text-slate-900">{{ d.equipe.veiculo }}</p>
                    <p class="text-[11px] text-slate-500">{{ nomesEquipe(d.equipe.membros) }}</p>
                  </div>
                </div>
                <span class="text-[10px] text-slate-400">{{ d.atualizadoEm | date: 'HH:mm:ss' }}</span>
              </div>
            </section>
          </div>
        </div>
      }
    }
  `,
})
export class AcompanharPage implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private http = inject(HttpClient);

  @ViewChild('mapaEl') mapaEl?: ElementRef<HTMLDivElement>;

  token = '';
  carregando = signal(true);
  erro = signal('');
  dados = signal<TrackingResposta | null>(null);
  avisoTransicao = signal('');
  estiloMapa = signal<'esmeralda' | 'midnight' | 'ruas'>('esmeralda');
  sheetRecolhido = signal(false);

  notaSelecionada = signal(0);
  comentarioAvaliacao = '';
  enviandoAvaliacao = signal(false);
  erroAvaliacao = signal('');

  ehMidnight = computed(() => this.estiloMapa() === 'midnight');
  temMapa = computed(() => {
    const est = this.dados()?.estado;
    return est === 'EM_FILA' || est === 'A_CAMINHO';
  });

  readonly etapas = computed(() => [
    { id: 'AGENDADO', label: 'Agendado' },
    { id: 'A_CAMINHO', label: this.dados()?.estado === 'EM_FILA' ? 'Na fila' : 'A caminho' },
    { id: 'NO_LOCAL', label: 'No local' },
    { id: 'CONCLUIDO', label: 'Concluído' },
  ]);

  indiceEtapa = computed(() => {
    const est = this.dados()?.estado;
    if (est === 'CONCLUIDO' || est === 'NAO_ATENDIDO') return 3;
    if (est === 'NO_LOCAL') return 2;
    if (est === 'A_CAMINHO' || est === 'EM_FILA') return 1;
    return 0;
  });

  private poller: ReturnType<typeof setInterval> | null = null;
  private estadoAnterior: EstadoTracking | null = null;
  private map: L.Map | null = null;
  private camadaGrupo: L.LayerGroup | null = null;
  private ultimosBounds: L.LatLngExpression[] = [];

  ngOnInit() {
    this.token = this.route.snapshot.paramMap.get('token') ?? '';
    this.buscar(true);
  }

  ngOnDestroy() {
    this.pararPolling();
    this.destruirMapa();
  }

  private iniciarPolling() {
    if (this.poller) return;
    this.poller = setInterval(() => this.buscar(false), 10_000);
  }

  private pararPolling() {
    if (this.poller) {
      clearInterval(this.poller);
      this.poller = null;
    }
  }

  private buscar(inicial: boolean) {
    this.http.get<TrackingResposta>(`/api/v1/tracking/${this.token}`).subscribe({
      next: (res) => {
        if (this.estadoAnterior && this.estadoAnterior !== res.estado) {
          if (res.estado === 'A_CAMINHO') this.avisoTransicao.set('Sua equipe está a caminho do seu endereço!');
          else if (res.estado === 'NO_LOCAL') this.avisoTransicao.set('A equipe chegou e está no ponto de trabalho!');
          else if (res.estado === 'CONCLUIDO') this.avisoTransicao.set('Serviço concluído! Obrigado por acompanhar.');
        }
        this.estadoAnterior = res.estado;
        this.dados.set(res);
        if (inicial) this.carregando.set(false);

        if (['CONCLUIDO', 'NAO_ATENDIDO'].includes(res.estado)) {
          this.pararPolling();
          this.destruirMapa();
        } else {
          this.iniciarPolling();
          if (['EM_FILA', 'A_CAMINHO'].includes(res.estado)) {
            setTimeout(() => this.atualizarMapa(res), 60);
          } else {
            this.destruirMapa();
          }
        }
      },
      error: (e) => {
        if (inicial) {
          this.erro.set(mensagemErro(e));
          this.carregando.set(false);
        }
      },
    });
  }

  private destruirMapa() {
    if (this.map) {
      this.map.remove();
      this.map = null;
      this.camadaGrupo = null;
      this.ultimosBounds = [];
    }
  }

  recentrarMapa() {
    if (!this.map || !this.ultimosBounds.length) return;
    if (this.ultimosBounds.length >= 2) {
      this.map.fitBounds(L.latLngBounds(this.ultimosBounds), {
        paddingTopLeft: [48, 125],
        paddingBottomRight: [48, 285],
        maxZoom: 15,
      });
    } else {
      this.map.setView(this.ultimosBounds[0], 14);
    }
  }

  private atualizarMapa(d: TrackingResposta) {
    const el = this.mapaEl?.nativeElement;
    if (!el) return;

    if (this.map && this.map.getContainer() !== el) {
      this.destruirMapa();
    }

    if (!this.map) {
      this.map = L.map(el, { zoomControl: false, attributionControl: true });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OSM · Opt.en Fleet',
        maxZoom: 19,
      }).addTo(this.map);
      this.camadaGrupo = L.layerGroup().addTo(this.map);
    }

    if (!this.camadaGrupo) return;
    this.camadaGrupo.clearLayers();
    const bounds: L.LatLngExpression[] = [];
    const cor = d.empresa.corPrimaria || '#10b981';
    const corSec = d.empresa.corSecundaria || '#047857';
    const tipoVeiculo = d.equipe.tipoVeiculo ?? 'CARRO';

    // Pino do próprio cliente
    if (d.cliente.latitude !== null && d.cliente.longitude !== null) {
      const cliPt: L.LatLngExpression = [d.cliente.latitude, d.cliente.longitude];
      bounds.push(cliPt);
      const iconeCliente = L.divIcon({
        className: '',
        html: `<div style="width:26px;height:26px;border-radius:9999px;background:#0f172a;border:3px solid #fff;box-shadow:0 4px 12px rgba(15,23,42,0.45);display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;font-weight:900;">●</div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      });
      L.marker(cliPt, { icon: iconeCliente, zIndexOffset: 800 })
        .bindTooltip('Seu endereço', { permanent: true, direction: 'bottom', offset: [0, 14] })
        .addTo(this.camadaGrupo);
    }

    // Posição da equipe: círculo aproximado (~900m) + veículo 3D em EM_FILA | veículo 3D rotacionado + trajeto com casing em A_CAMINHO
    if (d.equipePosicao) {
      const eqPt: [number, number] = [d.equipePosicao.lat, d.equipePosicao.lng];
      bounds.push(eqPt);

      let rot = 0;
      if (d.trajeto?.coordenadas && d.trajeto.coordenadas.length >= 2) {
        rot = anguloDirecaoGraus(d.trajeto.coordenadas[0], d.trajeto.coordenadas[1]);
      } else if (d.cliente.latitude !== null && d.cliente.longitude !== null) {
        rot = anguloDirecaoGraus(eqPt, [d.cliente.latitude, d.cliente.longitude]);
      }

      if (d.equipePosicao.aproximada) {
        const raio = d.equipePosicao.raioMetros ?? 900;
        L.circle(eqPt, {
          radius: raio,
          color: cor,
          fillColor: cor,
          fillOpacity: 0.16,
          weight: 2,
          dashArray: '6 6',
        }).bindTooltip('Região aproximada da equipe', { direction: 'top' }).addTo(this.camadaGrupo);
      } else if (d.trajeto?.coordenadas?.length) {
        L.polyline(d.trajeto.coordenadas, { color: '#ffffff', weight: 9, opacity: 0.92 }).addTo(this.camadaGrupo);
        L.polyline(d.trajeto.coordenadas, { color: cor, weight: 5, opacity: 0.96 }).addTo(this.camadaGrupo);
        d.trajeto.coordenadas.forEach((pt) => bounds.push(pt));
      }

      const iconeVeiculo3d = L.divIcon({
        className: '',
        iconSize: [56, 56],
        iconAnchor: [28, 28],
        html: `<div style="position:relative;width:56px;height:56px;display:flex;align-items:center;justify-content:center">
          <div class="opten-pulse-ring" style="position:absolute;inset:8px;border-radius:9999px;background:${cor};opacity:.35"></div>
          <div style="position:relative;width:56px;height:56px;display:flex;align-items:center;justify-content:center;transform:rotate(${rot.toFixed(1)}deg);transition:transform .35s linear">
            ${svgVeiculoTopDown(tipoVeiculo, cor, corSec)}
          </div>
        </div>`,
      });

      L.marker(eqPt, { icon: iconeVeiculo3d, zIndexOffset: 950 })
        .bindTooltip(d.equipePosicao.aproximada ? 'Equipe na região' : 'Equipe a caminho', { permanent: true, direction: 'top', offset: [0, -24] })
        .addTo(this.camadaGrupo);
    }

    this.ultimosBounds = bounds;
    this.recentrarMapa();
  }

  enviarAvaliacao() {
    if (this.notaSelecionada() < 1) return;
    this.enviandoAvaliacao.set(true);
    this.erroAvaliacao.set('');
    this.http.post<TrackingResposta>(`/api/v1/tracking/${this.token}/avaliar`, {
      nota: this.notaSelecionada(),
      comentario: this.comentarioAvaliacao,
    }).subscribe({
      next: (res) => {
        this.dados.set(res);
        this.enviandoAvaliacao.set(false);
      },
      error: (e) => {
        this.erroAvaliacao.set(mensagemErro(e));
        this.enviandoAvaliacao.set(false);
      },
    });
  }

  nomesEquipe(membros: { nome: string; funcao: string }[]): string {
    if (!membros?.length) return 'Equipe técnica';
    return membros.map((m) => m.nome).join(', ');
  }

  progressoAtendimentoPct(at: { minutosDecorridos: number; duracaoPrevistaMin: number }): number {
    const total = Math.max(1, at.duracaoPrevistaMin || 60);
    return Math.min(98, Math.max(5, Math.round((at.minutosDecorridos / total) * 100)));
  }

  formatarMinutos(min: number): string {
    if (min < 60) return `${min} min`;
    const h = Math.floor(min / 60);
    const r = min % 60;
    return r ? `${h}h ${r}min` : `${h}h`;
  }
}
