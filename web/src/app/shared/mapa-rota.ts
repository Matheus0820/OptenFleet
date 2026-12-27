import { HttpClient } from '@angular/common/http';
import { AfterViewInit, Component, ElementRef, OnChanges, OnDestroy, SimpleChanges, ViewChild, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import * as L from 'leaflet';
import { Auth } from '../core/auth';
import { DiaRota, Rota } from '../core/models';

const PALETA_ROTAS = ['#10b981', '#2563eb', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#ef4444'];

function escaparHtml(txt: string) {
  return String(txt ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

@Component({
  selector: 'app-mapa-rota',
  imports: [FormsModule],
  template: `
    <div class="card overflow-hidden rounded-[28px] p-5">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 class="text-sm font-black text-gray-800 dark:text-white">Mapa Interativo da Rota</h4>
          <p class="text-[11px] text-gray-400">Clique em qualquer parada numerada para detalhes, status de execução e navegação GPS.</p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <!-- Filtro por dia -->
          <div class="flex flex-wrap gap-1">
            <button type="button" (click)="selecionarDia(null)"
                    class="rounded-xl px-2.5 py-1 text-[11px] font-bold transition-colors"
                    [class]="diaFiltro() === null ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300'">
              Todos ({{ diasUnicos().length }}d)
            </button>
            @for (numDia of diasUnicos(); track numDia) {
              <button type="button" (click)="selecionarDia(numDia)"
                      class="rounded-xl px-2.5 py-1 text-[11px] font-bold transition-colors"
                      [class]="diaFiltro() === numDia ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300'">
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

      <div #mapaEl class="h-[360px] w-full rounded-2xl border border-gray-100 sm:h-[420px] dark:border-gray-800" style="z-index: 1"></div>

      <!-- Legenda dinâmica dos trajetos visíveis -->
      <div class="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-500 dark:text-gray-400">
        <div class="flex flex-wrap items-center gap-3">
          <span class="inline-flex items-center gap-1.5 font-bold text-gray-700 dark:text-gray-200">
            <span class="inline-block h-3 w-3 rounded-md" style="background-color: var(--brand-primary)"></span>
            Depósito ({{ rota().deposito?.nome || 'Base' }})
          </span>
          @for (item of legendaVisivel(); track item.chave) {
            <span class="inline-flex items-center gap-1.5">
              <span class="inline-block h-2.5 w-5 rounded-full" [style.backgroundColor]="item.cor"></span>
              Dia {{ item.dia }} · {{ item.modelo }} ({{ item.placa }})
            </span>
          }
        </div>
        @if (carregandoGeom()) {
          <span class="text-[10px] font-semibold text-emerald-600">Carregando traçado nas vias…</span>
        }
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

  private map: L.Map | null = null;
  private camada = L.layerGroup();
  private geomCache = new Map<string, { fonte: string; coordenadas: [number, number][] }>();

  diasUnicos = computed(() => {
    const set = new Set((this.rota().dias ?? []).map((d) => d.dia));
    return [...set].sort((a, b) => a - b);
  });

  placasUnicas = computed(() => {
    const set = new Set((this.rota().dias ?? []).map((d) => d.placa));
    return [...set];
  });

  private diasFiltradosComIndice(): { diaIdx: number; d: DiaRota; cor: string }[] {
    const todos = this.rota().dias ?? [];
    const df = this.diaFiltro();
    const pf = this.placaFiltro();
    return todos
      .map((d, diaIdx) => ({ diaIdx, d, cor: PALETA_ROTAS[diaIdx % PALETA_ROTAS.length] }))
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
      scrollWheelZoom: false,
    });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(this.map);
    this.camada.addTo(this.map);
    this.renderizar();
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['rota']) {
      this.diaFiltro.set(null);
      this.placaFiltro.set('');
      if (this.map) this.renderizar();
    }
  }

  ngOnDestroy() {
    this.map?.remove();
    this.map = null;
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
      iconSize: [38, 38],
      iconAnchor: [19, 19],
      popupAnchor: [0, -18],
      html: `<div style="width:38px;height:38px;border-radius:12px;background:${cor};border:3px solid #fff;box-shadow:0 4px 12px rgba(0,0,0,.28);display:flex;align-items:center;justify-content:center">${miolo}</div>`,
    });
  }

  private criarIconeParada(ordem: number, cor: string, status?: string): L.DivIcon {
    const borda = status === 'CONCLUIDA' ? '#059669' : (status === 'NAO_ATENDIDA' ? '#dc2626' : '#ffffff');
    const opacidade = status === 'CONCLUIDA' ? '0.88' : '1';
    return L.divIcon({
      className: '',
      iconSize: [30, 30],
      iconAnchor: [15, 15],
      popupAnchor: [0, -14],
      html: `<div style="width:30px;height:30px;border-radius:9999px;background:${cor};border:3px solid ${borda};opacity:${opacidade};box-shadow:0 3px 10px rgba(0,0,0,.25);color:#fff;font-weight:900;font-size:12px;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center">${ordem}</div>`,
    });
  }

  private renderizar() {
    if (!this.map) return;
    this.camada.clearLayers();
    const bounds: [number, number][] = [];
    const r = this.rota();
    const dep = r.deposito;

    if (dep && Number.isFinite(dep.latitude) && Number.isFinite(dep.longitude)) {
      bounds.push([dep.latitude, dep.longitude]);
      L.marker([dep.latitude, dep.longitude], { icon: this.criarIconeDeposito(), zIndexOffset: 500 })
        .bindPopup(`<div style="font-family:system-ui,sans-serif;min-width:170px"><strong>${escaparHtml(dep.nome || 'Depósito')}</strong><br/><span style="color:#6b7280;font-size:11px">Ponto de saída e retorno da frota</span></div>`)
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
        const statusRotulo = p.statusExecucao === 'CONCLUIDA'
          ? 'Concluída em campo'
          : p.statusExecucao === 'EM_ATENDIMENTO'
            ? 'Em atendimento'
            : p.statusExecucao === 'NAO_ATENDIDA'
              ? 'Não atendida'
              : 'Pendente';

        L.marker([p.latitude, p.longitude], { icon: this.criarIconeParada(pIdx + 1, corPino, p.statusExecucao) })
          .bindPopup(
            `<div style="font-family:system-ui,sans-serif;min-width:200px;line-height:1.4">
              <div style="font-size:11px;font-weight:800;color:${corPino};text-transform:uppercase">Dia ${d.dia} · Parada #${pIdx + 1} · ${escaparHtml(p.tipoServico)}</div>
              <div style="font-size:13px;font-weight:800;color:#111827;margin:2px 0">${escaparHtml(p.nome)}</div>
              <div style="font-size:11px;color:#4b5563">Previsto: <b>${escaparHtml(p.chegada)}–${escaparHtml(p.saida)}</b> · ${escaparHtml(d.modelo)} (${escaparHtml(d.placa)})</div>
              <div style="font-size:11px;color:#6b7280;margin-top:2px">Status: <b>${statusRotulo}</b></div>
              <div style="display:flex;gap:8px;margin-top:8px">
                <a href="${gmaps}" target="_blank" rel="noopener noreferrer" style="font-size:11px;font-weight:700;color:#2563eb;text-decoration:none">Google Maps ↗</a>
                <a href="${waze}" target="_blank" rel="noopener noreferrer" style="font-size:11px;font-weight:700;color:#059669;text-decoration:none">Waze ↗</a>
              </div>
            </div>`,
          )
          .addTo(this.camada);
      });

      this.desenharPolilinha(r.id, diaIdx, d, cor);
    }

    if (bounds.length >= 2) {
      this.map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
    } else if (bounds.length === 1) {
      this.map.setView(bounds[0], 14);
    }
    setTimeout(() => this.map?.invalidateSize(), 120);
  }

  private desenharPolilinha(rotaId: string, diaIdx: number, d: DiaRota, cor: string) {
    const chave = `${rotaId}:${diaIdx}`;
    const cacheada = this.geomCache.get(chave);
    if (cacheada) {
      this.adicionarLinhaNoMapa(cacheada.coordenadas, cor, cacheada.fonte !== 'osrm');
      return;
    }

    // Desenha primeiro a prévia imediata e depois substitui pela polilinha real nas ruas vinda do OSRM.
    const dep = this.rota().deposito;
    const pontosFallback: [number, number][] = [
      ...(dep ? [[dep.latitude, dep.longitude] as [number, number]] : []),
      ...(d.paradas ?? []).filter((p) => p.latitude !== undefined && p.longitude !== undefined).map((p) => [p.latitude!, p.longitude!] as [number, number]),
      ...(dep ? [[dep.latitude, dep.longitude] as [number, number]] : []),
    ];

    this.carregandoGeom.set(true);
    this.http.get<{ fonte: string; coordenadas: [number, number][] }>(`/api/rotas/${rotaId}/dias/${diaIdx}/geometria`).subscribe({
      next: (g) => {
        this.carregandoGeom.set(false);
        const coords = g.coordenadas?.length >= 2 ? g.coordenadas : pontosFallback;
        this.geomCache.set(chave, { fonte: g.fonte, coordenadas: coords });
        // Só desenha se este dia ainda estiver nos filtros atuais
        if (this.diasFiltradosComIndice().some((x) => x.diaIdx === diaIdx)) {
          this.adicionarLinhaNoMapa(coords, cor, g.fonte !== 'osrm');
        }
      },
      error: () => {
        this.carregandoGeom.set(false);
        if (pontosFallback.length >= 2) this.adicionarLinhaNoMapa(pontosFallback, cor, true);
      },
    });
  }

  private adicionarLinhaNoMapa(coords: [number, number][], cor: string, tracejada: boolean) {
    if (!coords.length || !this.map) return;
    L.polyline(coords, {
      color: cor,
      weight: tracejada ? 3.5 : 4.5,
      opacity: 0.85,
      dashArray: tracejada ? '8, 8' : undefined,
      lineJoin: 'round',
    }).addTo(this.camada);
  }
}
