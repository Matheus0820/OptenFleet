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
      70% { transform: scale(1.65); opacity: 0; }
      100% { transform: scale(1.65); opacity: 0; }
    }
    .opten-pulse-ring { animation: optenPulseRing 2s cubic-bezier(0.215, 0.61, 0.355, 1) infinite; }
  `],
  template: `
    <div class="min-h-screen bg-slate-50 text-slate-900">
      @if (carregando()) {
        <div class="flex min-h-screen flex-col items-center justify-center gap-3 p-6">
          <div class="h-10 w-10 animate-spin rounded-full border-4 border-emerald-500 border-t-transparent"></div>
          <p class="text-sm font-semibold text-slate-500">Carregando acompanhamento em tempo real…</p>
        </div>
      } @else if (erro()) {
        <div class="flex min-h-screen items-center justify-center p-6">
          <div class="w-full max-w-md rounded-3xl border border-red-200 bg-white p-8 text-center shadow-sm">
            <div class="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600">
              <svg class="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 8v4m0 4h.01"/></svg>
            </div>
            <h1 class="text-lg font-extrabold text-slate-900">Link indisponível</h1>
            <p class="mt-2 text-sm text-slate-500">{{ erro() }}</p>
          </div>
        </div>
      } @else if (dados(); as d) {
        <!-- CABEÇALHO WHITE-LABEL -->
        <header class="border-b border-slate-200 bg-white">
          <div class="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-4">
            <div class="flex items-center gap-3">
              @if (d.empresa.logoUrl) {
                <img [src]="d.empresa.logoUrl" [alt]="d.empresa.nomeFantasia" class="h-9 w-9 rounded-xl border border-slate-100 bg-white object-contain p-1" />
              } @else {
                <div class="flex h-9 w-9 items-center justify-center rounded-xl text-sm font-black text-white"
                     [style.backgroundColor]="d.empresa.corPrimaria">
                  {{ d.empresa.nomeFantasia.slice(0, 2).toUpperCase() }}
                </div>
              }
              <div>
                <p class="text-xs font-bold uppercase tracking-wider text-slate-400">Acompanhamento de Atendimento</p>
                <h1 class="text-sm font-extrabold text-slate-900">{{ d.empresa.nomeFantasia }}</h1>
              </div>
            </div>
            @if (['EM_FILA', 'A_CAMINHO', 'NO_LOCAL'].includes(d.estado)) {
              <span class="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
                <span class="h-2 w-2 animate-pulse rounded-full bg-emerald-500"></span>
                Ao vivo
              </span>
            }
          </div>
        </header>

        <main class="mx-auto max-w-2xl space-y-4 px-4 py-5">
          <!-- AVISO DE MUDANÇA DE STATUS -->
          @if (avisoTransicao()) {
            <div class="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-800 shadow-sm">
              <span>{{ avisoTransicao() }}</span>
              <button type="button" (click)="avisoTransicao.set('')" class="text-emerald-600 hover:text-emerald-900">✕</button>
            </div>
          }

          <!-- STEPPER DE PROGRESSO -->
          <section class="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Cliente</p>
                <h2 class="text-base font-extrabold text-slate-900">{{ d.cliente.nome }}</h2>
              </div>
              <span class="rounded-full px-3 py-1 text-xs font-bold"
                    [style.backgroundColor]="d.cliente.corServico + '1a'"
                    [style.color]="d.cliente.corServico">
                {{ d.cliente.tipoServico }}
              </span>
            </div>

            <div class="grid grid-cols-4 gap-2 text-center text-[11px] font-bold">
              @for (etapa of etapas(); track etapa.id; let i = $index) {
                <div class="space-y-1.5">
                  <div class="mx-auto h-1.5 w-full rounded-full transition-colors"
                       [style.backgroundColor]="indiceEtapa() >= i ? d.empresa.corPrimaria : '#e2e8f0'"></div>
                  <span [class]="indiceEtapa() >= i ? 'text-slate-900' : 'text-slate-400'">{{ etapa.label }}</span>
                </div>
              }
            </div>
          </section>

          <!-- ESTADO 1: AGENDADO -->
          @if (d.estado === 'AGENDADO') {
            <section class="rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm">
              <div class="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-700">
                <svg class="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>
              </div>
              <h3 class="text-lg font-extrabold text-slate-900">Atendimento agendado</h3>
              <p class="mt-1 text-sm text-slate-500">
                Nossa equipe ainda não iniciou o deslocamento de hoje. Assim que sairmos, você poderá acompanhar por aqui em tempo real.
              </p>
              @if (d.cliente.janelaPrevista) {
                <div class="mt-4 inline-flex items-center gap-2 rounded-2xl bg-slate-50 px-4 py-2 text-xs font-bold text-slate-700">
                  <span>Previsão de atendimento:</span>
                  <span class="font-mono text-emerald-700">{{ d.cliente.janelaPrevista }}</span>
                </div>
              }
            </section>
          }

          <!-- ESTADO 2: EM FILA (COM LOCALIZAÇÃO APROXIMADA PARA PRIVACIDADE) -->
          @if (d.estado === 'EM_FILA') {
            <section class="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
              <div class="space-y-3 p-5">
                <div class="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <span class="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-[11px] font-bold text-amber-800">
                      Falta{{ d.fila.paradasAntes === 1 ? '' : 'm' }} {{ d.fila.paradasAntes }} atendimento{{ d.fila.paradasAntes === 1 ? '' : 's' }} antes do seu
                    </span>
                    <h3 class="mt-2 text-lg font-extrabold text-slate-900">
                      {{ d.equipePosicao?.emAtendimentoOutroLocal ? 'Equipe em atendimento na região' : 'Equipe em rota na região' }}
                    </h3>
                    <p class="mt-0.5 text-xs text-slate-500">
                      {{ d.equipePosicao?.proximidadeLabel || 'Acompanhe a região aproximada da equipe abaixo.' }}
                    </p>
                  </div>
                  @if (d.fila.horaPrevistaChegada) {
                    <div class="rounded-2xl bg-slate-900 px-4 py-2.5 text-right text-white">
                      <p class="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Previsão de chegada</p>
                      <p class="font-mono text-xl font-black">{{ d.fila.horaPrevistaChegada }}</p>
                      @if (d.fila.etaMinutos) {
                        <p class="text-[10px] text-emerald-400">~{{ formatarMinutos(d.fila.etaMinutos) }}</p>
                      }
                    </div>
                  }
                </div>

                <div class="flex items-center gap-2 rounded-2xl bg-slate-50 px-3.5 py-2.5 text-[11px] text-slate-600">
                  <svg class="h-4 w-4 shrink-0 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
                  <span>Para proteger a privacidade de outros clientes, exibimos apenas a <strong>localização aproximada</strong> até a equipe sair em direção ao seu endereço.</span>
                </div>
              </div>

              <div class="relative border-t border-slate-100">
                <div #mapaEl class="opten-map h-72 w-full"
                     [class.opten-map-esmeralda]="estiloMapa() === 'esmeralda'"
                     [class.opten-map-midnight]="estiloMapa() === 'midnight'"
                     [class.opten-map-ruas]="estiloMapa() === 'ruas'"></div>
                <div class="absolute right-3 top-3 z-[450] inline-flex rounded-xl border border-slate-200/80 bg-white/90 p-0.5 text-[10px] font-bold shadow-sm backdrop-blur">
                  <button type="button" (click)="estiloMapa.set('esmeralda')" class="rounded-lg px-2 py-1 transition" [class]="estiloMapa() === 'esmeralda' ? 'bg-emerald-600 text-white' : 'text-slate-600'">Esmeralda</button>
                  <button type="button" (click)="estiloMapa.set('midnight')" class="rounded-lg px-2 py-1 transition" [class]="estiloMapa() === 'midnight' ? 'bg-slate-900 text-white' : 'text-slate-600'">Midnight</button>
                  <button type="button" (click)="estiloMapa.set('ruas')" class="rounded-lg px-2 py-1 transition" [class]="estiloMapa() === 'ruas' ? 'bg-slate-800 text-white' : 'text-slate-600'">Ruas</button>
                </div>
              </div>
            </section>
          }

          <!-- ESTADO 3: A CAMINHO (MAPA AO VIVO COM TRAJETO REAL) -->
          @if (d.estado === 'A_CAMINHO') {
            <section class="overflow-hidden rounded-3xl border-2 bg-white shadow-md" [style.borderColor]="d.empresa.corPrimaria">
              <div class="space-y-3 p-5">
                <div class="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <span class="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-700">
                      <span class="h-2 w-2 animate-ping rounded-full bg-emerald-500"></span>
                      Você é o próximo!
                    </span>
                    <h3 class="mt-2 text-lg font-extrabold text-slate-900">Equipe a caminho do seu endereço</h3>
                    <p class="mt-0.5 text-xs font-medium text-slate-600">
                      {{ d.equipePosicao?.proximidadeLabel || 'Em deslocamento até o local.' }}
                    </p>
                  </div>
                  @if (d.fila.horaPrevistaChegada) {
                    <div class="rounded-2xl px-4 py-2.5 text-right text-white" [style.backgroundColor]="d.empresa.corPrimaria">
                      <p class="text-[10px] font-semibold uppercase tracking-wider text-white/80">Chegada prevista</p>
                      <p class="font-mono text-xl font-black">{{ d.fila.horaPrevistaChegada }}</p>
                      @if (d.fila.etaMinutos) {
                        <p class="text-[10px] font-bold text-white/90">em ~{{ d.fila.etaMinutos }} min</p>
                      }
                    </div>
                  }
                </div>
              </div>

              <div class="relative border-t border-slate-100">
                <div #mapaEl class="opten-map h-80 w-full"
                     [class.opten-map-esmeralda]="estiloMapa() === 'esmeralda'"
                     [class.opten-map-midnight]="estiloMapa() === 'midnight'"
                     [class.opten-map-ruas]="estiloMapa() === 'ruas'"></div>
                <div class="absolute right-3 top-3 z-[450] inline-flex rounded-xl border border-slate-200/80 bg-white/90 p-0.5 text-[10px] font-bold shadow-sm backdrop-blur">
                  <button type="button" (click)="estiloMapa.set('esmeralda')" class="rounded-lg px-2 py-1 transition" [class]="estiloMapa() === 'esmeralda' ? 'bg-emerald-600 text-white' : 'text-slate-600'">Esmeralda</button>
                  <button type="button" (click)="estiloMapa.set('midnight')" class="rounded-lg px-2 py-1 transition" [class]="estiloMapa() === 'midnight' ? 'bg-slate-900 text-white' : 'text-slate-600'">Midnight</button>
                  <button type="button" (click)="estiloMapa.set('ruas')" class="rounded-lg px-2 py-1 transition" [class]="estiloMapa() === 'ruas' ? 'bg-slate-800 text-white' : 'text-slate-600'">Ruas</button>
                </div>
              </div>
            </section>
          }

          <!-- ESTADO 4: NO LOCAL (SEM MAPA DE ROTA + PREVISÃO DE FINALIZAÇÃO) -->
          @if (d.estado === 'NO_LOCAL' && d.atendimento; as at) {
            <section class="rounded-3xl border border-emerald-200 bg-white p-6 text-center shadow-sm">
              <div class="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                <svg class="h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>
              </div>
              <span class="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-[11px] font-bold text-emerald-800">
                Equipe no local
              </span>
              <h3 class="mt-2 text-xl font-extrabold text-slate-900">A equipe chegou e está no ponto de trabalho</h3>
              <p class="mt-1 text-sm text-slate-500">
                O acompanhamento de trajeto foi encerrado automaticamente após a chegada.
              </p>

              <div class="mt-5 grid grid-cols-2 gap-3 text-left">
                <div class="rounded-2xl bg-slate-50 p-4">
                  <p class="text-[10px] font-bold uppercase tracking-wider text-slate-400">Chegada registrada</p>
                  <p class="mt-1 font-mono text-lg font-extrabold text-slate-900">{{ at.chegouEm | date: 'HH:mm' }}</p>
                  <p class="text-[11px] text-slate-500">{{ formatarMinutos(at.minutosDecorridos) }} em andamento</p>
                </div>
                <div class="rounded-2xl bg-emerald-50/70 p-4">
                  <p class="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Previsão de finalização</p>
                  <p class="mt-1 font-mono text-lg font-extrabold text-emerald-800">{{ at.horaPrevistaTermino || '--:--' }}</p>
                  <p class="text-[11px] text-emerald-700">
                    {{ at.minutosRestantes > 0 ? 'Faltam ~' + formatarMinutos(at.minutosRestantes) : 'Em fase de finalização' }}
                  </p>
                </div>
              </div>
            </section>
          }

          <!-- ESTADO 5: CONCLUÍDO / NÃO ATENDIDO (SEM MAPA + AVALIAÇÃO CSAT) -->
          @if ((d.estado === 'CONCLUIDO' || d.estado === 'NAO_ATENDIDO') && d.conclusao; as conc) {
            <section class="rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm">
              <div class="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl"
                   [class]="d.estado === 'CONCLUIDO' ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'">
                @if (d.estado === 'CONCLUIDO') {
                  <svg class="h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><polyline points="20 6 9 17 4 12"/></svg>
                } @else {
                  <svg class="h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><path d="M12 8v4m0 4h.01"/></svg>
                }
              </div>
              <h3 class="text-xl font-extrabold text-slate-900">
                {{ d.estado === 'CONCLUIDO' ? 'Serviço concluído!' : 'Atendimento não realizado' }}
              </h3>
              <p class="mt-1 text-sm text-slate-500">
                {{ d.estado === 'CONCLUIDO'
                  ? 'Nossa equipe finalizou o atendimento no local. O rastreamento da rota foi encerrado.'
                  : (conc.motivoNaoAtendimento || 'A equipe registrou um impedimento no local. Entre em contato para reagendar.') }}
              </p>

              <div class="mt-5 grid grid-cols-3 gap-2.5 text-center">
                <div class="rounded-2xl bg-slate-50 p-3">
                  <p class="text-[10px] font-bold uppercase text-slate-400">Início</p>
                  <p class="mt-0.5 font-mono text-sm font-extrabold text-slate-900">{{ conc.chegouEm ? (conc.chegouEm | date: 'HH:mm') : '—' }}</p>
                </div>
                <div class="rounded-2xl bg-slate-50 p-3">
                  <p class="text-[10px] font-bold uppercase text-slate-400">Término</p>
                  <p class="mt-0.5 font-mono text-sm font-extrabold text-slate-900">{{ conc.concluiuEm ? (conc.concluiuEm | date: 'HH:mm') : '—' }}</p>
                </div>
                <div class="rounded-2xl bg-slate-50 p-3">
                  <p class="text-[10px] font-bold uppercase text-slate-400">Duração</p>
                  <p class="mt-0.5 font-mono text-sm font-extrabold text-slate-900">{{ conc.duracaoRealMin ? formatarMinutos(conc.duracaoRealMin) : '—' }}</p>
                </div>
              </div>

              <!-- AVALIAÇÃO CSAT (1 A 5 ESTRELAS) -->
              <div class="mt-6 border-t border-slate-100 pt-5 text-left">
                @if (conc.avaliacao; as av) {
                  <div class="rounded-2xl bg-emerald-50/70 p-4 text-center">
                    <p class="text-xs font-bold text-emerald-800">Obrigado pela sua avaliação!</p>
                    <p class="mt-1 text-lg text-amber-500">{{ '★'.repeat(av.nota) }}{{ '☆'.repeat(5 - av.nota) }}</p>
                    @if (av.comentario) {
                      <p class="mt-1 text-xs italic text-slate-600">“{{ av.comentario }}”</p>
                    }
                  </div>
                } @else {
                  <p class="text-center text-sm font-bold text-slate-900">Como foi o atendimento da nossa equipe?</p>
                  <div class="mt-3 flex justify-center gap-2">
                    @for (n of [1, 2, 3, 4, 5]; track n) {
                      <button type="button" (click)="notaSelecionada.set(n)"
                              class="text-3xl transition-transform hover:scale-110"
                              [class]="notaSelecionada() >= n ? 'text-amber-400' : 'text-slate-200'">
                        ★
                      </button>
                    }
                  </div>
                  <textarea [(ngModel)]="comentarioAvaliacao" rows="2" maxlength="400"
                            placeholder="Deixe um comentário opcional sobre o serviço…"
                            class="mt-3 w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs outline-none focus:border-emerald-500"></textarea>
                  @if (erroAvaliacao()) {
                    <p class="mt-1.5 text-xs font-semibold text-red-600">{{ erroAvaliacao() }}</p>
                  }
                  <button type="button" (click)="enviarAvaliacao()" [disabled]="enviandoAvaliacao() || notaSelecionada() === 0"
                          class="mt-3 w-full rounded-2xl py-3 text-xs font-extrabold text-white transition disabled:opacity-50"
                          [style.backgroundColor]="d.empresa.corPrimaria">
                    {{ enviandoAvaliacao() ? 'Enviando avaliação…' : 'Enviar avaliação' }}
                  </button>
                }
              </div>
            </section>
          }

          <!-- INFORMAÇÕES DA EQUIPE -->
          <section class="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p class="text-[10px] font-bold uppercase tracking-wider text-slate-400">Equipe designada</p>
                <p class="mt-0.5 text-sm font-bold text-slate-900">{{ d.equipe.veiculo }}</p>
                @if (d.equipe.membros.length) {
                  <div class="mt-2 flex flex-wrap gap-1.5">
                    @for (m of d.equipe.membros; track m.nome) {
                      <span class="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                        {{ m.nome }} · <span class="text-slate-400">{{ m.funcao }}</span>
                      </span>
                    }
                  </div>
                }
              </div>
              <p class="text-[10px] text-slate-400">
                Atualizado às {{ d.atualizadoEm | date: 'HH:mm:ss' }}
              </p>
            </div>
          </section>
        </main>
      }
    </div>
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

  notaSelecionada = signal(0);
  comentarioAvaliacao = '';
  enviandoAvaliacao = signal(false);
  erroAvaliacao = signal('');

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
    }
  }

  private atualizarMapa(d: TrackingResposta) {
    const el = this.mapaEl?.nativeElement;
    if (!el) return;

    // Se o elemento mudou (ex.: trocou de seção EM_FILA para A_CAMINHO), recria o mapa.
    if (this.map && this.map.getContainer() !== el) {
      this.destruirMapa();
    }

    if (!this.map) {
      this.map = L.map(el, { zoomControl: true, attributionControl: true });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap · Opt.en Fleet',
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

    // Pino do próprio cliente (estilo Opt.en com sombra e rótulo limpo)
    if (d.cliente.latitude !== null && d.cliente.longitude !== null) {
      const cliPt: L.LatLngExpression = [d.cliente.latitude, d.cliente.longitude];
      bounds.push(cliPt);
      const iconeCliente = L.divIcon({
        className: '',
        html: `<div style="width:24px;height:24px;border-radius:9999px;background:#0f172a;border:3px solid #fff;box-shadow:0 3px 10px rgba(15,23,42,0.4);display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;font-weight:900;">●</div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });
      L.marker(cliPt, { icon: iconeCliente, zIndexOffset: 800 })
        .bindTooltip('Seu endereço', { permanent: true, direction: 'bottom', offset: [0, 12] })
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
        // Borda branca (casing) + linha principal na cor da empresa (mesmo padrão do Modo Campo)
        L.polyline(d.trajeto.coordenadas, { color: '#ffffff', weight: 9, opacity: 0.9 }).addTo(this.camadaGrupo);
        L.polyline(d.trajeto.coordenadas, { color: cor, weight: 5, opacity: 0.95 }).addTo(this.camadaGrupo);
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

    if (bounds.length >= 2) {
      this.map.fitBounds(L.latLngBounds(bounds), { padding: [45, 45], maxZoom: 15 });
    } else if (bounds.length === 1) {
      this.map.setView(bounds[0], 14);
    }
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

  formatarMinutos(min: number): string {
    if (min < 60) return `${min} min`;
    const h = Math.floor(min / 60);
    const r = min % 60;
    return r ? `${h}h ${r}min` : `${h}h`;
  }
}
