import { DecimalPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, ElementRef, OnDestroy, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import * as L from 'leaflet';
import { mensagemErro } from '../core/api';
import { DriverParada, DriverRoteiroResposta } from '../core/models';
import { Alerta, Modal } from '../shared/ui';

@Component({
  selector: 'app-campo',
  imports: [FormsModule, DecimalPipe, Alerta, Modal],
  template: `
    <div class="min-h-screen bg-gray-50 pb-14 text-gray-800 dark:bg-gray-950 dark:text-gray-100">
      @if (carregando()) {
        <div class="mx-auto max-w-lg px-4 py-16 text-center">
          <div class="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-4 border-emerald-500 border-t-transparent"></div>
          <p class="text-sm font-bold text-gray-500">Carregando seu roteiro de campo…</p>
        </div>
      } @else if (erro() && !dados()) {
        <div class="mx-auto max-w-lg px-4 py-16">
          <div class="card rounded-3xl p-8 text-center">
            <h1 class="text-lg font-black text-gray-900 dark:text-white">Link indisponível</h1>
            <p class="mt-2 text-sm text-gray-500 dark:text-gray-400">{{ erro() }}</p>
            <p class="mt-4 text-xs text-gray-400">Solicite ao gestor da sua empresa um novo link de roteiro.</p>
          </div>
        </div>
      } @else if (dados(); as r) {
        <!-- CABEÇALHO WHITE-LABEL MOBILE-FIRST -->
        <header class="sticky top-0 z-30 shadow-sm" [style.backgroundColor]="r.empresa.corPrimaria">
          <div class="mx-auto flex max-w-lg items-center justify-between gap-3 px-4 py-3.5 text-white">
            <div class="flex min-w-0 items-center gap-3">
              @if (r.empresa.logoUrl) {
                <img [src]="r.empresa.logoUrl" [alt]="r.empresa.nomeFantasia" class="h-10 w-10 shrink-0 rounded-xl bg-white object-contain p-1" />
              } @else {
                <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/20 text-base font-black">
                  {{ r.empresa.nomeFantasia.charAt(0).toUpperCase() }}
                </span>
              }
              <div class="min-w-0">
                <p class="truncate text-sm font-black leading-tight">{{ r.empresa.nomeFantasia }}</p>
                <p class="truncate text-[11px] opacity-90">{{ r.rota.nome }} · Dia {{ r.dia.dia }} ({{ formatarDataBr(r.dia.data) }})</p>
              </div>
            </div>
            <span class="shrink-0 rounded-full bg-black/20 px-3 py-1 text-[11px] font-black">
              {{ r.progresso.finalizadas }}/{{ r.progresso.total }}
            </span>
          </div>
          <!-- Barra de progresso fina -->
          <div class="h-1.5 w-full bg-black/15">
            <div class="h-full bg-white transition-all duration-300" [style.width.%]="r.progresso.pct"></div>
          </div>
        </header>

        <div class="mx-auto max-w-lg space-y-4 px-4 pt-4">
          @if (offlineAviso()) {
            <app-alerta tipo="aviso" texto="Sem conexão no momento — exibindo a lista ordenada salva em cache local." />
          }
          <app-alerta [texto]="erro()" />
          <app-alerta [texto]="sucesso()" tipo="aviso" />

          <!-- MINI-MAPA INTERATIVO -->
          <div class="overflow-hidden rounded-3xl border border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900">
            <div class="relative">
              <div #mapaCampoEl class="opten-map h-56 w-full"
                   [class.opten-map-clean]="!modoEscuroAtivo()"
                   [class.opten-map-dark]="modoEscuroAtivo()"
                   style="z-index: 1"></div>
              <div class="pointer-events-none absolute top-2.5 left-2.5 z-[400] inline-flex items-center gap-1.5 rounded-xl bg-white/92 px-2.5 py-1 text-[10px] font-black text-gray-800 shadow-sm backdrop-blur-md dark:bg-gray-900/92 dark:text-white">
                <span class="h-2 w-2 rounded-full" [style.backgroundColor]="r.empresa.corPrimaria"></span>
                Opt.en Fleet Maps
              </div>
            </div>
            <div class="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs text-gray-500 dark:text-gray-400">
              <span><strong class="text-gray-800 dark:text-white">{{ r.dia.modelo }}</strong> · {{ r.dia.placa }}</span>
              <span>{{ r.dia.distanciaKm | number: '1.0-1' }} km · {{ statusDiaRotulo(r.dia.statusExecucao) }}</span>
            </div>
          </div>

          <!-- AÇÃO PRINCIPAL: INICIAR ROTA OU PARADA ATUAL OU FINALIZAR -->
          @if (r.dia.statusExecucao === 'PLANEJADA') {
            <div class="rounded-3xl border border-emerald-200 bg-white p-5 shadow-sm dark:border-emerald-900/50 dark:bg-gray-900">
              <p class="text-[10px] font-black uppercase tracking-widest text-emerald-600">Pronto para sair</p>
              <h2 class="mt-1 text-lg font-black text-gray-900 dark:text-white">{{ r.paradas.length }} parada(s) na ordem otimizada</h2>
              <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">
                Ao iniciar, o sistema registra o horário real de saída para atualizar automaticamente o Banco de Horas da equipe.
              </p>
              <button type="button" [disabled]="enviando()" (click)="iniciarRota()"
                      class="btn-primary mt-4 w-full justify-center py-3.5! text-sm">
                {{ enviando() ? 'Iniciando…' : 'Iniciar Rota Agora' }}
              </button>
            </div>
          }

          @if (paradaAtual(); as atual) {
            <div class="rounded-3xl border-2 bg-white p-5 shadow-md dark:bg-gray-900"
                 [style.borderColor]="r.empresa.corPrimaria">
              <div class="flex items-center justify-between gap-2">
                <span class="rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-white"
                      [style.backgroundColor]="atual.corServico">
                  Parada {{ atual.indice + 1 }} de {{ r.progresso.total }} · {{ atual.tipoServico }}
                </span>
                <span class="font-mono text-xs font-black text-gray-500 dark:text-gray-300">{{ atual.chegada }}–{{ atual.saida }}</span>
              </div>

              <h2 class="mt-2.5 text-xl font-black text-gray-900 dark:text-white">{{ atual.nome }}</h2>
              <p class="mt-0.5 text-xs text-gray-400">
                {{ atual.statusExecucao === 'EM_ATENDIMENTO' ? 'Atendimento em andamento — finalize quando concluir.' : 'Use um dos navegadores abaixo para ir até o cliente.' }}
              </p>

              <!-- 3 BOTÕES DE NAVEGAÇÃO GPS EM 1 TOQUE -->
              <div class="mt-4 grid grid-cols-3 gap-2">
                <a [href]="atual.links.waze" target="_blank" rel="noopener noreferrer"
                   class="flex flex-col items-center justify-center gap-1 rounded-2xl border border-cyan-200 bg-cyan-50/70 py-3 text-xs font-black text-cyan-800 transition-colors hover:bg-cyan-100 dark:border-cyan-900 dark:bg-cyan-950/40 dark:text-cyan-200">
                  <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>
                  Waze
                </a>
                <a [href]="atual.links.googleMaps" target="_blank" rel="noopener noreferrer"
                   class="flex flex-col items-center justify-center gap-1 rounded-2xl border border-blue-200 bg-blue-50/70 py-3 text-xs font-black text-blue-800 transition-colors hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
                  <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>
                  Google Maps
                </a>
                <a [href]="atual.links.appleMaps" target="_blank" rel="noopener noreferrer"
                   class="flex flex-col items-center justify-center gap-1 rounded-2xl border border-gray-200 bg-gray-100/80 py-3 text-xs font-black text-gray-800 transition-colors hover:bg-gray-200 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200">
                  <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>
                  Apple Maps
                </a>
              </div>

              <!-- BOTÕES CHECK-IN / CHECK-OUT -->
              <div class="mt-4 space-y-2.5">
                @if (atual.statusExecucao === 'PENDENTE') {
                  <button type="button" [disabled]="enviando()" (click)="fazerCheckin(atual)"
                          class="btn-primary w-full justify-center py-3.5! text-sm">
                    {{ enviando() ? 'Registrando…' : 'Cheguei — Iniciar Atendimento (Check-in)' }}
                  </button>
                } @else {
                  <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button type="button" [disabled]="enviando()" (click)="abrirCheckout(atual, 'CONCLUIDA')"
                            class="btn-primary w-full justify-center py-3.5! text-sm">
                      Concluir Parada
                    </button>
                    <button type="button" [disabled]="enviando()" (click)="abrirCheckout(atual, 'NAO_ATENDIDA')"
                            class="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-black text-red-700 hover:bg-red-100 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
                      Não Atendida / Ocorrência
                    </button>
                  </div>
                }
              </div>
            </div>
          } @else if (r.dia.statusExecucao !== 'CONCLUIDA') {
            <div class="rounded-3xl border border-emerald-200 bg-emerald-50/70 p-5 text-center dark:border-emerald-900 dark:bg-emerald-950/30">
              <h2 class="text-base font-black text-emerald-800 dark:text-emerald-200">Todas as paradas foram registradas!</h2>
              <p class="mt-1 text-xs text-emerald-700/80 dark:text-emerald-300">Finalize a rota para registrar o tempo real no Banco de Horas da equipe.</p>
              <button type="button" [disabled]="enviando()" (click)="finalizarRota()"
                      class="btn-primary mt-4 w-full justify-center py-3.5! text-sm">
                {{ enviando() ? 'Finalizando…' : 'Finalizar Rota e Registrar Jornada Real' }}
              </button>
            </div>
          } @else {
            <div class="rounded-3xl border border-emerald-200 bg-emerald-50/70 p-5 text-center dark:border-emerald-900 dark:bg-emerald-950/30">
              <p class="text-xs font-black uppercase tracking-widest text-emerald-600">Expediente Encerrado</p>
              <h2 class="mt-1 text-lg font-black text-gray-900 dark:text-white">Rota concluída com sucesso!</h2>
              <p class="mt-1 text-xs text-gray-500 dark:text-gray-300">
                {{ r.progresso.concluidas }} concluída(s) · {{ r.progresso.naoAtendidas }} não atendida(s) · Jornada real conciliada no Banco de Horas.
              </p>
            </div>
          }

          <!-- LISTA COMPLETA DA FILA ORDENADA -->
          <div class="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-gray-900">
            <div class="mb-3 flex items-center justify-between">
              <h3 class="text-xs font-black uppercase tracking-widest text-gray-400">Fila Ordenada de Paradas</h3>
              @if (r.dia.trechosGoogleMaps.length) {
                <a [href]="r.dia.trechosGoogleMaps[0].url" target="_blank" rel="noopener noreferrer"
                   class="text-[11px] font-bold text-blue-600 hover:underline dark:text-blue-400">
                  Ver rota completa ↗
                </a>
              }
            </div>
            <ol class="space-y-2.5">
              @for (p of r.paradas; track p.indice) {
                <li class="rounded-2xl border p-3.5 transition-colors"
                    [class]="p.indice === r.progresso.indiceAtual ? 'border-emerald-400 bg-emerald-50/40 dark:border-emerald-700 dark:bg-emerald-950/20' : 'border-gray-100 bg-gray-50/60 dark:border-gray-800 dark:bg-gray-800/30'">
                  <div class="flex items-start justify-between gap-2">
                    <div class="flex items-start gap-2.5">
                      <span class="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-black text-white"
                            [style.backgroundColor]="p.statusExecucao === 'CONCLUIDA' ? '#059669' : (p.statusExecucao === 'NAO_ATENDIDA' ? '#dc2626' : p.corServico)">
                        {{ p.indice + 1 }}
                      </span>
                      <div>
                        <p class="text-sm font-bold text-gray-900 dark:text-white">{{ p.nome }}</p>
                        <p class="text-[11px] text-gray-400">{{ p.chegada }}–{{ p.saida }} · {{ p.tipoServico }}</p>
                        @if (p.observacaoCampo || p.motivoNaoAtendimento) {
                          <p class="mt-1 text-[11px] italic text-gray-500 dark:text-gray-300">
                            {{ p.motivoNaoAtendimento ? 'Motivo: ' + p.motivoNaoAtendimento + ' · ' : '' }}{{ p.observacaoCampo }}
                          </p>
                        }
                      </div>
                    </div>
                    <span class="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold" [class]="classeStatusParada(p.statusExecucao)">
                      {{ rotuloStatusParada(p.statusExecucao) }}
                    </span>
                  </div>
                </li>
              }
            </ol>
          </div>
        </div>
      }
    </div>

    <!-- MODAL CHECK-OUT / OCORRÊNCIA -->
    @if (modalCheckout(); as mc) {
      <app-modal [titulo]="mc.status === 'CONCLUIDA' ? 'Concluir Parada #' + (mc.parada.indice + 1) : 'Reportar Não Atendimento'"
                 [subtitulo]="mc.parada.nome + ' (' + mc.parada.tipoServico + ')'"
                 (fechar)="modalCheckout.set(null)">
        <form class="space-y-4" (ngSubmit)="confirmarCheckout()">
          @if (mc.status === 'NAO_ATENDIDA') {
            <div>
              <label class="label" for="motOcor">Motivo do não atendimento</label>
              <select id="motOcor" class="input" name="motOcor" [(ngModel)]="motivoOcorrencia" required>
                <option value="Cliente ausente no local">Cliente ausente no local</option>
                <option value="Endereço / acesso bloqueado">Endereço / acesso bloqueado</option>
                <option value="Condição climática impeditiva">Condição climática impeditiva</option>
                <option value="Falta de material / peça">Falta de material / peça</option>
                <option value="Outro motivo">Outro motivo</option>
              </select>
            </div>
          }
          <div>
            <label class="label" for="obsCampo">Observação de campo (opcional)</label>
            <textarea id="obsCampo" class="input" rows="3" name="obsCampo" [(ngModel)]="obsCampo"
                      placeholder="Ex.: Sistema testado e entregue ao responsável / portão fechado…"></textarea>
          </div>
          <button type="submit" class="btn-primary w-full justify-center" [disabled]="enviando()">
            {{ enviando() ? 'Salvando…' : (mc.status === 'CONCLUIDA' ? 'Confirmar Conclusão' : 'Registrar Ocorrência') }}
          </button>
        </form>
      </app-modal>
    }
  `,
})
export class CampoPage implements OnInit, OnDestroy {
  private http = inject(HttpClient);
  private route = inject(ActivatedRoute);

  @ViewChild('mapaCampoEl') mapaCampoEl?: ElementRef<HTMLDivElement>;

  token = '';
  carregando = signal(true);
  enviando = signal(false);
  erro = signal('');
  sucesso = signal('');
  offlineAviso = signal(false);
  dados = signal<DriverRoteiroResposta | null>(null);

  modalCheckout = signal<{ parada: DriverParada; status: 'CONCLUIDA' | 'NAO_ATENDIDA' } | null>(null);
  obsCampo = '';
  motivoOcorrencia = 'Cliente ausente no local';

  private map: L.Map | null = null;
  private camada = L.layerGroup();

  modoEscuroAtivo() {
    return typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
  }

  paradaAtual = computed(() => {
    const d = this.dados();
    if (!d || d.progresso.indiceAtual === null) return null;
    return d.paradas[d.progresso.indiceAtual] ?? null;
  });

  ngOnInit() {
    this.token = this.route.snapshot.paramMap.get('token') ?? '';
    this.carregar();
  }

  ngOnDestroy() {
    this.map?.remove();
    this.map = null;
  }

  private chaveCache() {
    return `opten.campo.${this.token.slice(0, 12)}`;
  }

  formatarDataBr(iso: string) { const [y, m, d] = (iso || '').split('-'); return y && m && d ? `${d}/${m}/${y}` : iso; }

  statusDiaRotulo(s: string) {
    if (s === 'CONCLUIDA') return 'Rota concluída';
    if (s === 'EM_ANDAMENTO') return 'Em andamento';
    return 'Aguardando início';
  }

  rotuloStatusParada(s: string) {
    switch (s) {
      case 'CONCLUIDA': return 'Concluída';
      case 'EM_ATENDIMENTO': return 'Em atendimento';
      case 'NAO_ATENDIDA': return 'Não atendida';
      default: return 'Pendente';
    }
  }

  classeStatusParada(s: string) {
    switch (s) {
      case 'CONCLUIDA': return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300';
      case 'EM_ATENDIMENTO': return 'bg-blue-50 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300';
      case 'NAO_ATENDIDA': return 'bg-red-50 text-red-700 dark:bg-red-900/40 dark:text-red-300';
      default: return 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400';
    }
  }

  carregar() {
    this.carregando.set(true);
    this.erro.set('');
    this.http.get<DriverRoteiroResposta>(`/api/v1/driver/${this.token}`).subscribe({
      next: (r) => {
        this.dados.set(r);
        this.offlineAviso.set(false);
        this.carregando.set(false);
        try { localStorage.setItem(this.chaveCache(), JSON.stringify(r)); } catch { /* ignore */ }
        setTimeout(() => this.montarMapa(), 50);
      },
      error: (e) => {
        try {
          const salvo = localStorage.getItem(this.chaveCache());
          if (salvo) {
            this.dados.set(JSON.parse(salvo));
            this.offlineAviso.set(true);
            this.carregando.set(false);
            setTimeout(() => this.montarMapa(), 50);
            return;
          }
        } catch { /* ignore */ }
        this.erro.set(mensagemErro(e));
        this.carregando.set(false);
      },
    });
  }

  private montarMapa() {
    const d = this.dados();
    const el = this.mapaCampoEl?.nativeElement;
    if (!d || !el) return;

    if (!this.map) {
      const dep = d.rota.deposito;
      this.map = L.map(el, {
        center: dep ? [dep.latitude, dep.longitude] : [-5.8434, -35.1994],
        zoom: 13,
        zoomControl: false,
        attributionControl: false,
      });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(this.map);
      this.camada.addTo(this.map);
    }

    this.camada.clearLayers();
    const bounds: [number, number][] = [];
    const dep = d.rota.deposito;
    if (dep) {
      bounds.push([dep.latitude, dep.longitude]);
      L.circleMarker([dep.latitude, dep.longitude], {
        radius: 8, color: '#fff', weight: 3, fillColor: d.empresa.corPrimaria, fillOpacity: 1,
      }).addTo(this.camada);
    }

    d.paradas.forEach((p) => {
      bounds.push([p.latitude, p.longitude]);
      const cor = p.statusExecucao === 'CONCLUIDA' ? '#059669' : (p.statusExecucao === 'NAO_ATENDIDA' ? '#dc2626' : p.corServico);
      const icone = L.divIcon({
        className: '',
        iconSize: [26, 26],
        iconAnchor: [13, 13],
        html: `<div style="width:26px;height:26px;border-radius:9999px;background:${cor};border:2.5px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.25);color:#fff;font-weight:900;font-size:11px;display:flex;align-items:center;justify-content:center">${p.indice + 1}</div>`,
      });
      L.marker([p.latitude, p.longitude], { icon: icone }).addTo(this.camada);
    });

    this.http.get<{ fonte: string; coordenadas: [number, number][] }>(`/api/v1/driver/${this.token}/geometria`).subscribe({
      next: (g) => {
        if (g.coordenadas?.length >= 2) {
          const viariaReal = g.fonte === 'osrm' || g.fonte === 'here';
          if (viariaReal) {
            L.polyline(g.coordenadas, {
              color: this.modoEscuroAtivo() ? '#0f172a' : '#ffffff',
              weight: 8,
              opacity: 0.9,
              lineJoin: 'round',
              lineCap: 'round',
            }).addTo(this.camada);
          }
          L.polyline(g.coordenadas, {
            color: d.empresa.corPrimaria,
            weight: viariaReal ? 4.5 : 3.5,
            opacity: 0.95,
            dashArray: viariaReal ? undefined : '6, 6',
            lineJoin: 'round',
            lineCap: 'round',
          }).addTo(this.camada);
        }
      },
      error: () => {},
    });

    if (bounds.length >= 2) this.map.fitBounds(bounds, { padding: [24, 24], maxZoom: 15 });
    setTimeout(() => this.map?.invalidateSize(), 100);
  }

  iniciarRota() {
    this.enviando.set(true);
    this.erro.set('');
    this.http.post<DriverRoteiroResposta>(`/api/v1/driver/${this.token}/iniciar`, {}).subscribe({
      next: (r) => { this.dados.set(r); this.enviando.set(false); this.sucesso.set('Rota iniciada! Boa viagem.'); this.montarMapa(); },
      error: (e) => { this.erro.set(mensagemErro(e)); this.enviando.set(false); },
    });
  }

  fazerCheckin(p: DriverParada) {
    this.enviando.set(true);
    this.erro.set('');
    this.http.post<DriverRoteiroResposta>(`/api/v1/driver/${this.token}/paradas/${p.indice}/checkin`, {}).subscribe({
      next: (r) => { this.dados.set(r); this.enviando.set(false); this.sucesso.set(`Check-in registrado em ${p.nome}.`); this.montarMapa(); },
      error: (e) => { this.erro.set(mensagemErro(e)); this.enviando.set(false); },
    });
  }

  abrirCheckout(parada: DriverParada, status: 'CONCLUIDA' | 'NAO_ATENDIDA') {
    this.obsCampo = '';
    this.motivoOcorrencia = 'Cliente ausente no local';
    this.modalCheckout.set({ parada, status });
  }

  confirmarCheckout() {
    const mc = this.modalCheckout();
    if (!mc) return;
    this.enviando.set(true);
    this.erro.set('');
    this.http.post<DriverRoteiroResposta>(`/api/v1/driver/${this.token}/paradas/${mc.parada.indice}/checkout`, {
      status: mc.status,
      observacao: this.obsCampo,
      motivo: mc.status === 'NAO_ATENDIDA' ? this.motivoOcorrencia : '',
    }).subscribe({
      next: (r) => {
        this.dados.set(r);
        this.modalCheckout.set(null);
        this.enviando.set(false);
        this.sucesso.set(mc.status === 'CONCLUIDA' ? `Parada ${mc.parada.nome} concluída!` : `Ocorrência registrada em ${mc.parada.nome}.`);
        this.montarMapa();
      },
      error: (e) => { this.erro.set(mensagemErro(e)); this.enviando.set(false); },
    });
  }

  finalizarRota() {
    this.enviando.set(true);
    this.erro.set('');
    this.http.post<DriverRoteiroResposta>(`/api/v1/driver/${this.token}/finalizar`, {}).subscribe({
      next: (r) => {
        this.dados.set(r);
        this.enviando.set(false);
        this.sucesso.set('Rota encerrada e horas reais registradas no Banco de Horas da empresa!');
        this.montarMapa();
      },
      error: (e) => { this.erro.set(mensagemErro(e)); this.enviando.set(false); },
    });
  }
}
