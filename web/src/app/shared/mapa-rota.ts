import { HttpClient } from '@angular/common/http';
import { AfterViewInit, Component, ElementRef, OnChanges, OnDestroy, SimpleChanges, ViewChild, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import * as L from 'leaflet';
import { Auth } from '../core/auth';
import { AnaliseImprevistosResposta, DiaRota, ImprevistoVia, Rota } from '../core/models';
import { svgVeiculoTopDown } from './veiculo-3d';

type EstiloMapa = 'esmeralda' | 'midnight' | 'ruas';

interface GeometriaResposta {
  fonte: string;
  coordenadas: [number, number][];
  distanciaRealKm?: number | null;
  duracaoRealMin?: number | null;
  avisosVia?: string[];
}

const PALETA_ROTAS = ['#10b981', '#2563eb', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#ef4444'];

function escaparHtml(txt: string) {
  return String(txt ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function distanciaMetros(a: [number, number], b: [number, number]) {
  const R = 6371000;
  const p1 = (a[0] * Math.PI) / 180;
  const p2 = (b[0] * Math.PI) / 180;
  const dp = ((b[0] - a[0]) * Math.PI) / 180;
  const dl = ((b[1] - a[1]) * Math.PI) / 180;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function anguloDirecaoGraus(a: [number, number], b: [number, number]) {
  const latMid = ((a[0] + b[0]) / 2) * (Math.PI / 180);
  const dx = (b[1] - a[1]) * Math.cos(latMid);
  const dy = b[0] - a[0];
  // 0° = Norte (para cima), sentido horário
  return (Math.atan2(dx, dy) * 180) / Math.PI;
}

function calcularSetasAoLongoDaVia(coords: [number, number][]): { pos: [number, number]; angulo: number }[] {
  if (coords.length < 2) return [];
  const acum: number[] = [0];
  for (let i = 1; i < coords.length; i++) {
    acum.push(acum[i - 1] + distanciaMetros(coords[i - 1], coords[i]));
  }
  const total = acum[acum.length - 1];
  if (total < 120) return [];

  const qtdSetas = Math.max(4, Math.min(16, Math.round(total / 850)));
  const passo = total / (qtdSetas + 1);
  const setas: { pos: [number, number]; angulo: number }[] = [];

  let seg = 1;
  for (let k = 1; k <= qtdSetas; k++) {
    const alvo = passo * k;
    while (seg < acum.length - 1 && acum[seg] < alvo) seg++;
    const d0 = acum[seg - 1];
    const d1 = acum[seg];
    const t = d1 > d0 ? (alvo - d0) / (d1 - d0) : 0;
    const a = coords[seg - 1];
    const b = coords[seg];
    const pos: [number, number] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    setas.push({ pos, angulo: anguloDirecaoGraus(a, b) });
  }
  return setas;
}

@Component({
  selector: 'app-mapa-rota',
  imports: [FormsModule],
  template: `
    <div class="card overflow-hidden rounded-[28px] p-5">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div class="flex flex-wrap items-center gap-2">
            <h4 class="text-sm font-black text-gray-800 dark:text-white">Mapa Interativo da Rota</h4>
            @if (fonteAtiva() === 'here') {
              <span class="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-0.5 text-[10px] font-bold text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
                <span class="h-1.5 w-1.5 rounded-full bg-blue-500"></span>
                Traçado viário ao vivo · HERE
              </span>
            } @else if (fonteAtiva() === 'osrm') {
              <span class="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                <span class="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
                Traçado viário real · OSRM
              </span>
            } @else if (fonteAtiva() === 'direta') {
              <span class="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-[10px] font-bold text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                <span class="h-1.5 w-1.5 rounded-full bg-amber-500"></span>
                Modo offline (linha direta)
              </span>
            }
            @if (imprevistosVisiveis().length > 0) {
              <span class="inline-flex items-center gap-1.5 rounded-full bg-amber-500 px-2.5 py-0.5 text-[10px] font-black text-white shadow-xs">
                <svg class="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"/><path d="M12 9v4m0 4h.01"/></svg>
                {{ imprevistosVisiveis().length }} imprevisto(s) na via
              </span>
            }
          </div>
          <p class="mt-0.5 text-[11px] text-gray-400">Rotas desenhadas sobre as vias reais com sentido de circulação. Clique em qualquer parada para navegar via GPS.</p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <!-- Seletor de estilo assinatura Opt.en -->
          <div class="inline-flex rounded-xl border border-gray-200 bg-gray-50 p-0.5 dark:border-gray-700 dark:bg-gray-800/80" role="group" aria-label="Estilo do mapa">
            <button type="button" (click)="alterarEstilo('esmeralda')"
                    class="rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors"
                    [class]="estiloMapa() === 'esmeralda' ? 'bg-emerald-600 text-white shadow-xs' : 'text-gray-500 hover:text-gray-800 dark:text-gray-400'">
              Opt.en Esmeralda
            </button>
            <button type="button" (click)="alterarEstilo('midnight')"
                    class="rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors"
                    [class]="estiloMapa() === 'midnight' ? 'bg-slate-900 text-emerald-300 shadow-xs dark:bg-emerald-400 dark:text-slate-950' : 'text-gray-500 hover:text-gray-800 dark:text-gray-400'">
              Opt.en Midnight
            </button>
            <button type="button" (click)="alterarEstilo('ruas')"
                    class="rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors"
                    [class]="estiloMapa() === 'ruas' ? 'bg-white text-gray-900 shadow-xs dark:bg-gray-900 dark:text-white' : 'text-gray-500 hover:text-gray-800 dark:text-gray-400'">
              Ruas
            </button>
          </div>

          <!-- Filtro por dia -->
          <div class="flex flex-wrap gap-1">
            <button type="button" (click)="selecionarDia(null)"
                    class="rounded-xl px-2.5 py-1 text-[11px] font-bold transition-colors"
                    [style.backgroundColor]="diaFiltro() === null ? 'var(--brand-primary)' : ''"
                    [class]="diaFiltro() === null ? 'text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300'">
              Todos ({{ diasUnicos().length }}d)
            </button>
            @for (numDia of diasUnicos(); track numDia) {
              <button type="button" (click)="selecionarDia(numDia)"
                      class="rounded-xl px-2.5 py-1 text-[11px] font-bold transition-colors"
                      [style.backgroundColor]="diaFiltro() === numDia ? 'var(--brand-primary)' : ''"
                      [class]="diaFiltro() === numDia ? 'text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300'">
                Dia {{ numDia }}
              </button>
            }
          </div>

          <!-- Filtro por veículo -->
          @if (placasUnicas().length > 1) {
            <select class="input w-auto! py-1! text-xs"
                    aria-label="Filtrar por veículo"
                    [ngModel]="placaFiltro()"
                    (ngModelChange)="selecionarPlaca($event)">
              <option value="">Todos os veículos</option>
              @for (pl of placasUnicas(); track pl) {
                <option [value]="pl">{{ pl }}</option>
              }
            </select>
          }
        </div>
      </div>

      <!-- Container do Mapa com controles e selo White-Label Opt.en -->
      <div class="relative overflow-hidden rounded-2xl border border-gray-200/80 dark:border-gray-800">
        <div #mapaEl
             class="opten-map h-[380px] w-full sm:h-[450px]"
             [class.opten-map-esmeralda]="estiloMapa() === 'esmeralda'"
             [class.opten-map-midnight]="estiloMapa() === 'midnight'"
             [class.opten-map-ruas]="estiloMapa() === 'ruas'"
             style="z-index: 1"></div>

        <!-- Selo de marca flutuante (topo esquerdo) -->
        <div class="pointer-events-none absolute top-3 left-3 z-[400] flex items-center gap-2 rounded-xl border border-white/70 bg-white/90 px-3 py-1.5 shadow-md backdrop-blur-md dark:border-gray-700/80 dark:bg-gray-900/90">
          @if (logoEmpresa(); as logo) {
            <img [src]="logo" alt="Logo da empresa" class="h-5 w-5 rounded-md object-contain" />
          } @else {
            <span class="flex h-5 w-5 items-center justify-center rounded-md text-white" style="background-color: var(--brand-primary)">
              <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>
            </span>
          }
          <span class="text-[11px] font-black tracking-tight text-gray-800 dark:text-white">{{ nomeMarca() }}</span>
          <span class="h-3 w-px bg-gray-200 dark:bg-gray-700"></span>
          <span class="text-[10px] font-bold uppercase tracking-wider" style="color: var(--brand-secondary)">Fleet Maps</span>
        </div>

        <!-- Controles customizados Opt.en (topo direito) -->
        <div class="absolute top-3 right-3 z-[400] flex flex-col gap-1.5">
          <div class="flex flex-col overflow-hidden rounded-xl border border-white/70 bg-white/92 shadow-md backdrop-blur-md dark:border-gray-700/80 dark:bg-gray-900/92">
            <button type="button" (click)="zoomIn()" title="Aproximar" aria-label="Aproximar mapa"
                    class="flex h-8 w-8 items-center justify-center text-gray-700 transition-colors hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800">
              <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
            </button>
            <span class="h-px bg-gray-200/80 dark:bg-gray-700/80"></span>
            <button type="button" (click)="zoomOut()" title="Afastar" aria-label="Afastar mapa"
                    class="flex h-8 w-8 items-center justify-center text-gray-700 transition-colors hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800">
              <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M5 12h14"/></svg>
            </button>
          </div>
          <button type="button" (click)="centralizarRota()" title="Enquadrar rota completa" aria-label="Enquadrar rota completa"
                  class="flex h-8 w-8 items-center justify-center rounded-xl border border-white/70 bg-white/92 text-gray-700 shadow-md backdrop-blur-md transition-colors hover:bg-gray-100 dark:border-gray-700/80 dark:bg-gray-900/92 dark:text-gray-200 dark:hover:bg-gray-800">
            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/></svg>
          </button>
        </div>

        @if (carregandoGeom()) {
          <div class="pointer-events-none absolute bottom-3 left-3 z-[400] inline-flex items-center gap-2 rounded-xl border border-emerald-200/80 bg-white/95 px-3 py-1.5 text-[11px] font-bold text-emerald-700 shadow-md backdrop-blur-md dark:border-emerald-800 dark:bg-gray-900/95 dark:text-emerald-300">
            <span class="h-2.5 w-2.5 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent"></span>
            Traçando rotas nas vias reais…
          </div>
        }
      </div>

      <!-- Legenda dinâmica dos trajetos visíveis -->
      <div class="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-500 dark:text-gray-400">
        <div class="flex flex-wrap items-center gap-3">
          <span class="inline-flex items-center gap-1.5 font-bold text-gray-700 dark:text-gray-200">
            <span class="inline-block h-3 w-3 rounded-md" style="background-color: var(--brand-primary)"></span>
            Base ({{ rota().deposito?.nome || 'Depósito' }})
          </span>
          @for (item of legendaVisivel(); track item.chave) {
            <span class="inline-flex items-center gap-1.5">
              <span class="inline-block h-2.5 w-5 rounded-full" [style.backgroundColor]="item.cor"></span>
              Dia {{ item.dia }} · {{ item.modelo }} ({{ item.placa }})
            </span>
          }
        </div>
        <span class="text-[10px] text-gray-400">Setas sobre a via indicam o sentido do trajeto</span>
      </div>
    </div>
  `,
})
export class MapaRota implements AfterViewInit, OnChanges, OnDestroy {
  private http = inject(HttpClient);
  private auth = inject(Auth);

  rota = input.required<Rota>();

  @ViewChild('mapaEl', { static: true }) mapaEl!: ElementRef<HTMLDivElement>;

  diaFiltro = signal<number | null>(null);
  placaFiltro = signal('');
  carregandoGeom = signal(false);
  fonteAtiva = signal<'here' | 'osrm' | 'direta' | null>(null);
  imprevistosVisiveis = signal<ImprevistoVia[]>([]);
  estiloMapa = signal<EstiloMapa>(
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark') ? 'midnight' : 'esmeralda',
  );

  private map: L.Map | null = null;
  private camada = L.layerGroup();
  private geomCache = new Map<string, GeometriaResposta>();
  private ultimosBounds: [number, number][] = [];

  logoEmpresa = computed(() => this.auth.empresa()?.tema?.logoDashboardUrl ?? null);
  nomeMarca = computed(() => this.auth.empresa()?.nomeFantasia || 'Opt.en Fleet');

  diasUnicos = computed(() => {
    const set = new Set((this.rota().dias ?? []).map((d) => d.dia));
    return [...set].sort((a, b) => a - b);
  });

  placasUnicas = computed(() => {
    const set = new Set((this.rota().dias ?? []).map((d) => d.placa));
    return [...set];
  });

  private corRotaParaIndice(diaIdx: number) {
    if (diaIdx === 0) {
      return this.auth.empresa()?.tema?.corPrimaria || PALETA_ROTAS[0];
    }
    return PALETA_ROTAS[diaIdx % PALETA_ROTAS.length];
  }

  private diasFiltradosComIndice(): { diaIdx: number; d: DiaRota; cor: string }[] {
    const todos = this.rota().dias ?? [];
    const df = this.diaFiltro();
    const pf = this.placaFiltro();
    return todos
      .map((d, diaIdx) => ({ diaIdx, d, cor: this.corRotaParaIndice(diaIdx) }))
      .filter(({ d }) => (df === null || d.dia === df) && (!pf || d.placa === pf));
  }

  legendaVisivel = computed(() =>
    this.diasFiltradosComIndice().map(({ diaIdx, d, cor }) => ({
      chave: `${diaIdx}-${d.placa}`,
      dia: d.dia,
      modelo: d.modelo,
      placa: d.placa,
      cor,
    })),
  );

  ngAfterViewInit() {
    const dep = this.rota().deposito;
    const centro: [number, number] = dep ? [dep.latitude, dep.longitude] : [-5.8434, -35.1994];
    this.map = L.map(this.mapaEl.nativeElement, {
      center: centro,
      zoom: 13,
      zoomControl: false,
      scrollWheelZoom: false,
    });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap · Opt.en Fleet',
      maxZoom: 19,
    }).addTo(this.map);
    this.camada.addTo(this.map);
    this.renderizar();
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['rota']) {
      const prev = changes['rota'].previousValue as Rota | undefined;
      const curr = changes['rota'].currentValue as Rota | undefined;
      const mesmaRota = Boolean(prev?.id && curr?.id && prev.id === curr.id);
      if (!mesmaRota) {
        this.diaFiltro.set(null);
        this.placaFiltro.set('');
        this.fonteAtiva.set(null);
      }
      if (this.map) this.renderizar(!mesmaRota);
    }
  }

  ngOnDestroy() {
    this.map?.remove();
    this.map = null;
  }

  alterarEstilo(estilo: EstiloMapa) {
    this.estiloMapa.set(estilo);
    // Re-renderiza o casing das linhas para harmonizar com o fundo claro ou escuro
    this.renderizar();
  }

  zoomIn() { this.map?.zoomIn(); }
  zoomOut() { this.map?.zoomOut(); }

  centralizarRota() {
    if (!this.map) return;
    if (this.ultimosBounds.length >= 2) {
      this.map.fitBounds(this.ultimosBounds, { padding: [44, 44], maxZoom: 15 });
    } else if (this.ultimosBounds.length === 1) {
      this.map.setView(this.ultimosBounds[0], 14);
    }
  }

  selecionarDia(d: number | null) {
    this.diaFiltro.set(d);
    this.renderizar();
  }

  selecionarPlaca(p: string) {
    this.placaFiltro.set(p);
    this.renderizar();
  }

  private criarIconeDeposito(): L.DivIcon {
    const logo = this.auth.empresa()?.tema?.logoDashboardUrl;
    const cor = this.auth.empresa()?.tema?.corPrimaria || '#10b981';
    const miolo = logo
      ? `<img src="${escaparHtml(logo)}" style="width:24px;height:24px;object-fit:contain;border-radius:6px;background:#fff;padding:1px" />`
      : `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18M5 21V7l8-4v18M19 21V11l-6-4"/></svg>`;
    return L.divIcon({
      className: '',
      iconSize: [44, 52],
      iconAnchor: [22, 22],
      popupAnchor: [0, -22],
      html: `<div style="position:relative;display:flex;flex-direction:column;align-items:center">
        <div class="opten-pulse-ring" style="position:absolute;top:0;left:3px;width:38px;height:38px;border-radius:14px;background:${cor}"></div>
        <div style="position:relative;width:38px;height:38px;border-radius:12px;background:${cor};border:3px solid #fff;box-shadow:0 6px 16px rgba(15,23,42,.32);display:flex;align-items:center;justify-content:center">${miolo}</div>
        <span style="margin-top:2px;padding:1px 6px;border-radius:9999px;background:#0f172a;color:#fff;font-size:8px;font-weight:900;letter-spacing:.08em;box-shadow:0 2px 6px rgba(0,0,0,.25)">BASE</span>
      </div>`,
    });
  }

  private criarIconeParada(ordem: number, cor: string, status?: string): L.DivIcon {
    const concluida = status === 'CONCLUIDA';
    const falhou = status === 'NAO_ATENDIDA';
    const ativa = status === 'EM_ATENDIMENTO';
    const fundo = concluida ? '#059669' : falhou ? '#dc2626' : cor;
    const selo = concluida
      ? `<span style="position:absolute;top:-4px;right:-4px;width:14px;height:14px;border-radius:9999px;background:#10b981;border:2px solid #fff;display:flex;align-items:center;justify-content:center"><svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></span>`
      : falhou
        ? `<span style="position:absolute;top:-4px;right:-4px;width:14px;height:14px;border-radius:9999px;background:#ef4444;border:2px solid #fff;display:flex;align-items:center;justify-content:center"><svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg></span>`
        : '';
    const pulso = ativa
      ? `<div class="opten-pulse-ring" style="position:absolute;top:0;left:0;width:30px;height:30px;border-radius:9999px;background:${fundo}"></div>`
      : '';
    return L.divIcon({
      className: '',
      iconSize: [30, 36],
      iconAnchor: [15, 34],
      popupAnchor: [0, -32],
      html: `<div style="position:relative;display:flex;flex-direction:column;align-items:center">
        ${pulso}
        <div style="position:relative;width:30px;height:30px;border-radius:9999px;background:${fundo};border:3px solid #fff;box-shadow:0 4px 12px rgba(15,23,42,.3);color:#fff;font-weight:900;font-size:12px;font-family:Inter,system-ui,sans-serif;display:flex;align-items:center;justify-content:center">${ordem}${selo}</div>
        <div style="width:0;height:0;margin-top:-2px;border-left:5px solid transparent;border-right:5px solid transparent;border-top:7px solid #fff;filter:drop-shadow(0 2px 2px rgba(0,0,0,.2))"></div>
      </div>`,
    });
  }

  private criarSetaVia(angulo: number, cor: string): L.DivIcon {
    return L.divIcon({
      className: '',
      iconSize: [18, 18],
      iconAnchor: [9, 9],
      html: `<div style="width:18px;height:18px;border-radius:9999px;background:${cor};border:2px solid #fff;box-shadow:0 2px 5px rgba(15,23,42,.28);display:flex;align-items:center;justify-content:center;transform:rotate(${angulo.toFixed(1)}deg)">
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 15 12 8 18 15"/></svg>
      </div>`,
    });
  }

  private renderizar(ajustarBounds = true) {
    if (!this.map) return;
    this.camada.clearLayers();
    const bounds: [number, number][] = [];
    const r = this.rota();
    const dep = r.deposito;

    if (dep && Number.isFinite(dep.latitude) && Number.isFinite(dep.longitude)) {
      bounds.push([dep.latitude, dep.longitude]);
      L.marker([dep.latitude, dep.longitude], { icon: this.criarIconeDeposito(), zIndexOffset: 600 })
        .bindPopup(`<div style="font-family:Inter,system-ui,sans-serif;min-width:180px">
          <div style="font-size:10px;font-weight:900;text-transform:uppercase;letter-spacing:.08em;color:#10b981">Base Operacional</div>
          <div style="font-size:13px;font-weight:800;color:#0f172a;margin-top:2px">${escaparHtml(dep.nome || 'Depósito')}</div>
          <div style="color:#64748b;font-size:11px;margin-top:2px">Ponto de saída e retorno da frota</div>
        </div>`)
        .addTo(this.camada);
    }

    const selecionados = this.diasFiltradosComIndice();
    for (const { diaIdx, d, cor } of selecionados) {
      (d.paradas ?? []).forEach((p, pIdx) => {
        if (p.latitude === undefined || p.longitude === undefined) return;
        bounds.push([p.latitude, p.longitude]);
        const corPino = p.corServico || cor;
        const waze = `https://waze.com/ul?ll=${p.latitude},${p.longitude}&navigate=yes`;
        const gmaps = `https://www.google.com/maps/dir/?api=1&destination=${p.latitude},${p.longitude}&travelmode=driving`;
        const apple = `https://maps.apple.com/?daddr=${p.latitude},${p.longitude}&dirflg=d`;
        const statusRotulo = p.statusExecucao === 'CONCLUIDA'
          ? 'Concluída em campo'
          : p.statusExecucao === 'EM_ATENDIMENTO'
            ? 'Em atendimento'
            : p.statusExecucao === 'NAO_ATENDIDA'
              ? 'Não atendida'
              : 'Pendente';

        L.marker([p.latitude, p.longitude], { icon: this.criarIconeParada(pIdx + 1, corPino, p.statusExecucao), zIndexOffset: 300 + pIdx })
          .bindPopup(
            `<div style="font-family:Inter,system-ui,sans-serif;min-width:215px;line-height:1.45;border-left:3px solid ${corPino};padding-left:10px">
              <div style="font-size:10px;font-weight:900;color:${corPino};text-transform:uppercase;letter-spacing:.05em">Dia ${d.dia} · Parada #${pIdx + 1} · ${escaparHtml(p.tipoServico)}</div>
              <div style="font-size:13px;font-weight:800;color:#0f172a;margin:2px 0">${escaparHtml(p.nome)}</div>
              <div style="font-size:11px;color:#475569">Previsto: <b>${escaparHtml(p.chegada)}–${escaparHtml(p.saida)}</b> · ${escaparHtml(d.modelo)} (${escaparHtml(d.placa)})</div>
              <div style="font-size:11px;color:#64748b;margin-top:2px">Status: <b>${statusRotulo}</b>${p.avaliacaoCliente?.nota ? ` · <span style="color:#d97706">★ ${p.avaliacaoCliente.nota}/5</span>` : ''}</div>
              <div style="display:flex;gap:10px;margin-top:8px;padding-top:6px;border-top:1px solid #f1f5f9">
                <a href="${gmaps}" target="_blank" rel="noopener noreferrer" style="font-size:11px;font-weight:800;color:#2563eb;text-decoration:none">Google Maps</a>
                <a href="${waze}" target="_blank" rel="noopener noreferrer" style="font-size:11px;font-weight:800;color:#059669;text-decoration:none">Waze</a>
                <a href="${apple}" target="_blank" rel="noopener noreferrer" style="font-size:11px;font-weight:800;color:#475569;text-decoration:none">Apple Maps</a>
              </div>
            </div>`,
          )
          .addTo(this.camada);
      });

      this.desenharPolilinha(r.id, diaIdx, d, cor);

      // Posição GPS ao vivo da equipe em campo (ícone 3D top-down + radar pulsante)
      if (d.statusExecucao === 'EM_ANDAMENTO' && d.ultimaPosicao?.lat != null && d.ultimaPosicao?.lng != null) {
        const eqPt: [number, number] = [Number(d.ultimaPosicao.lat), Number(d.ultimaPosicao.lng)];
        bounds.push(eqPt);
        const prox = (d.paradas ?? []).find((p) => (p.statusExecucao ?? 'PENDENTE') === 'PENDENTE' || p.statusExecucao === 'EM_ATENDIMENTO');
        const rot = prox && prox.latitude !== undefined && prox.longitude !== undefined
          ? anguloDirecaoGraus(eqPt, [prox.latitude, prox.longitude])
          : 0;
        const equipeNomes = (d.equipe ?? []).map((m) => m.nome).join(', ') || 'Equipe em campo';
        const atualizadoHora = d.ultimaPosicao.atualizadaEm
          ? new Date(d.ultimaPosicao.atualizadaEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
          : 'agora';

        const iconeVeiculo = L.divIcon({
          className: '',
          iconSize: [56, 56],
          iconAnchor: [28, 28],
          html: `<div style="position:relative;width:56px;height:56px;display:flex;align-items:center;justify-content:center">
            <div class="opten-pulse-ring" style="position:absolute;inset:8px;border-radius:9999px;background:${cor};opacity:.35"></div>
            <div style="position:relative;width:56px;height:56px;display:flex;align-items:center;justify-content:center;transform:rotate(${rot.toFixed(1)}deg);transition:transform .35s linear">
              ${svgVeiculoTopDown(d.tipoVeiculo, cor, '#047857')}
            </div>
          </div>`,
        });

        L.marker(eqPt, { icon: iconeVeiculo, zIndexOffset: 950 })
          .bindTooltip(`${d.modelo} · ${d.placa} (Ao vivo)`, { direction: 'top', offset: [0, -24] })
          .bindPopup(
            `<div style="font-family:Inter,system-ui,sans-serif;min-width:210px;line-height:1.45;border-left:3px solid ${cor};padding-left:10px">
              <div style="font-size:10px;font-weight:900;color:${cor};text-transform:uppercase;letter-spacing:.05em">● Ao vivo em campo · Dia ${d.dia}</div>
              <div style="font-size:13px;font-weight:800;color:#0f172a;margin:2px 0">${escaparHtml(d.modelo)} (${escaparHtml(d.placa)})</div>
              <div style="font-size:11px;color:#475569">Equipe: <b>${escaparHtml(equipeNomes)}</b></div>
              ${prox ? `<div style="font-size:11px;color:#059669;margin-top:2px">Alvo atual: <b>${escaparHtml(prox.nome)}</b></div>` : ''}
              <div style="font-size:10px;color:#94a3b8;margin-top:4px">GPS atualizado às ${atualizadoHora}</div>
            </div>`,
          )
          .addTo(this.camada);
      }
    }

    if (selecionados.length) {
      this.carregarImprevistosGestor(r.id, selecionados[0].diaIdx);
    }

    this.ultimosBounds = bounds;
    if (ajustarBounds) {
      if (bounds.length >= 2) {
        this.map.fitBounds(bounds, { padding: [44, 44], maxZoom: 15 });
      } else if (bounds.length === 1) {
        this.map.setView(bounds[0], 14);
      }
    }
    setTimeout(() => this.map?.invalidateSize(), 120);
  }

  private desenharPolilinha(rotaId: string, diaIdx: number, d: DiaRota, cor: string) {
    const chave = `${rotaId}:${diaIdx}`;
    const cacheada = this.geomCache.get(chave);
    if (cacheada) {
      this.atualizarFonte(cacheada.fonte);
      this.adicionarLinhaNoMapa(cacheada.coordenadas, cor, cacheada.fonte === 'direta');
      return;
    }

    const dep = this.rota().deposito;
    const pontosFallback: [number, number][] = [
      ...(dep ? [[dep.latitude, dep.longitude] as [number, number]] : []),
      ...(d.paradas ?? []).filter((p) => p.latitude !== undefined && p.longitude !== undefined).map((p) => [p.latitude!, p.longitude!] as [number, number]),
      ...(dep ? [[dep.latitude, dep.longitude] as [number, number]] : []),
    ];

    this.carregandoGeom.set(true);
    this.http.get<GeometriaResposta>(`/api/rotas/${rotaId}/dias/${diaIdx}/geometria`).subscribe({
      next: (g) => {
        this.carregandoGeom.set(false);
        const coords = g.coordenadas?.length >= 2 ? g.coordenadas : pontosFallback;
        const resposta: GeometriaResposta = { ...g, coordenadas: coords };
        this.geomCache.set(chave, resposta);
        this.atualizarFonte(g.fonte);
        if (this.diasFiltradosComIndice().some((x) => x.diaIdx === diaIdx)) {
          this.adicionarLinhaNoMapa(coords, cor, g.fonte === 'direta');
        }
      },
      error: () => {
        this.carregandoGeom.set(false);
        this.atualizarFonte('direta');
        if (pontosFallback.length >= 2) this.adicionarLinhaNoMapa(pontosFallback, cor, true);
      },
    });
  }

  private atualizarFonte(fonte: string) {
    if (fonte === 'here') {
      this.fonteAtiva.set('here');
    } else if (fonte === 'osrm' && this.fonteAtiva() !== 'here') {
      this.fonteAtiva.set('osrm');
    } else if (!this.fonteAtiva()) {
      this.fonteAtiva.set('direta');
    }
  }

  private adicionarLinhaNoMapa(coords: [number, number][], cor: string, tracejada: boolean) {
    if (!coords.length || !this.map) return;

    const ehMidnight = this.estiloMapa() === 'midnight';
    const corCasing = ehMidnight ? '#042f2e' : '#ffffff';
    const corLinha = ehMidnight && cor.toLowerCase() === '#10b981' ? '#34d399' : cor;

    // Camada externa (casing) para destacar o traçado sobre ruas e rótulos, estilo Google Maps / Waze
    if (!tracejada) {
      L.polyline(coords, {
        color: corCasing,
        weight: 9,
        opacity: 0.92,
        lineJoin: 'round',
        lineCap: 'round',
      }).addTo(this.camada);
    }

    // Linha principal seguindo as ruas reais
    L.polyline(coords, {
      color: corLinha,
      weight: tracejada ? 3.5 : 5,
      opacity: tracejada ? 0.75 : 0.96,
      dashArray: tracejada ? '8, 8' : undefined,
      lineJoin: 'round',
      lineCap: 'round',
    }).addTo(this.camada);

    // Setas direcionais (chevrons) alinhadas ao ângulo real da via
    if (!tracejada) {
      for (const seta of calcularSetasAoLongoDaVia(coords)) {
        L.marker(seta.pos, {
          icon: this.criarSetaVia(seta.angulo, corLinha),
          interactive: false,
          zIndexOffset: 100,
        }).addTo(this.camada);
      }
    }
  }

  private carregarImprevistosGestor(rotaId: string, diaIdx: number) {
    this.http.get<AnaliseImprevistosResposta>(`/api/rotas/${rotaId}/dias/${diaIdx}/imprevistos`).subscribe({
      next: (res) => {
        const lista = res.imprevistosAtivos ?? [];
        this.imprevistosVisiveis.set(lista);
        for (const imp of lista) {
          const critico = imp.severidade === 'CRITICA' || imp.tipo === 'ACIDENTE';
          const cor = critico ? '#dc2626' : '#f59e0b';
          const ic = L.divIcon({
            className: '',
            iconSize: [28, 28],
            iconAnchor: [14, 14],
            popupAnchor: [0, -14],
            html: `<div style="width:26px;height:26px;border-radius:8px;transform:rotate(45deg);background:${cor};border:2px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,.3);display:flex;align-items:center;justify-content:center">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.8" style="transform:rotate(-45deg)"><path d="M12 8v5m0 3.5h.01"/></svg>
            </div>`,
          });
          L.marker([imp.latitude, imp.longitude], { icon: ic, zIndexOffset: 700 })
            .bindPopup(
              `<div style="font-family:Inter,system-ui,sans-serif;min-width:190px;border-left:3px solid ${cor};padding-left:8px">
                <div style="font-size:10px;font-weight:900;color:${cor};text-transform:uppercase">${escaparHtml(imp.rotulo)} · +${imp.atrasoEstimadoMin} min</div>
                ${imp.descricao ? `<div style="font-size:12px;font-weight:700;color:#0f172a;margin:3px 0">${escaparHtml(imp.descricao)}</div>` : ''}
                <div style="font-size:10px;color:#64748b">Reportado por: ${escaparHtml(imp.reportadoPorNome)}</div>
              </div>`,
            )
            .addTo(this.camada);
        }
      },
      error: () => {},
    });
  }
}
