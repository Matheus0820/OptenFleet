import { DecimalPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, ElementRef, OnDestroy, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import * as L from 'leaflet';
import { mensagemErro } from '../core/api';
import { AnaliseImprevistosResposta, DriverParada, DriverRoteiroResposta, ImprevistoVia, SugestaoDesvio, TipoImprevisto, TipoVeiculo } from '../core/models';
import { Modal } from '../shared/ui';

const RAIO_GEOFENCE_CHEGADA_M = 80;

const OPCOES_IMPREVISTO: { tipo: TipoImprevisto; rotulo: string; atraso: string }[] = [
  { tipo: 'OBRA', rotulo: 'Obra / Interdição', atraso: '+12 min' },
  { tipo: 'TRANSITO', rotulo: 'Trânsito Intenso', atraso: '+10 min' },
  { tipo: 'ACIDENTE', rotulo: 'Acidente na Via', atraso: '+18 min' },
  { tipo: 'ALAGAMENTO', rotulo: 'Alagamento', atraso: '+15 min' },
  { tipo: 'ALTURA_BLOQUEIO', rotulo: 'Via Bloqueada / Altura', atraso: '+25 min' },
];

// Ícones 3D Realistas Top-Down (Opção 1 — estilo Uber / Google Maps) na cor da empresa
function svgVeiculoTopDown(tipo: TipoVeiculo | undefined, cor: string, corSec: string): string {
  const uid = `ov${tipo || 'CARRO'}`;
  switch (tipo) {
    case 'MOTO':
      return `<svg width="56" height="56" viewBox="0 0 64 64" fill="none">
        <defs>
          <radialGradient id="${uid}b" cx="50%" cy="100%" r="100%">
            <stop offset="0%" stop-color="#fef08a" stop-opacity="0.62"/><stop offset="100%" stop-color="#fef08a" stop-opacity="0"/>
          </radialGradient>
          <filter id="${uid}s" x="-30%" y="-20%" width="160%" height="150%">
            <feDropShadow dx="0" dy="4" stdDeviation="2.8" flood-color="#0f172a" flood-opacity="0.42"/>
          </filter>
        </defs>
        <path d="M27 12 L20 0 L44 0 L37 12 Z" fill="url(#${uid}b)"/>
        <g filter="url(#${uid}s)">
          <rect x="29" y="8" width="6" height="11" rx="3" fill="#0f172a"/>
          <rect x="28.5" y="45" width="7" height="11" rx="3.2" fill="#0f172a"/>
          <path d="M18 22 C24 19 40 19 46 22" stroke="#334155" stroke-width="3.6" stroke-linecap="round"/>
          <circle cx="18" cy="22" r="2.2" fill="#0f172a"/><circle cx="46" cy="22" r="2.2" fill="#0f172a"/>
          <path d="M26 16 C26 12 38 12 38 16 L40 31 C40 38 38 47 32 48 C26 47 24 38 24 31 Z" fill="${cor}" stroke="#ecfdf5" stroke-width="1.3"/>
          <path d="M27.5 16 C29.5 13.5 34.5 13.5 36.5 16 L35.5 20.5 L28.5 20.5 Z" fill="#1e293b"/>
          <rect x="26.5" y="37" width="11" height="10" rx="3" fill="${corSec}" stroke="#ffffff" stroke-opacity="0.5" stroke-width="1"/>
          <circle cx="32" cy="30" r="6.8" fill="#ffffff" stroke="#0f172a" stroke-width="1.5"/>
          <path d="M26.8 27.5 C29 24.8 35 24.8 37.2 27.5 C35 28.8 29 28.8 26.8 27.5 Z" fill="#0f172a"/>
          <rect x="29.5" y="10.5" width="5" height="2" rx="1" fill="#fef9c3"/>
        </g>
      </svg>`;
    case 'CAMINHAO':
      return `<svg width="56" height="56" viewBox="0 0 64 64" fill="none">
        <defs>
          <linearGradient id="${uid}c" x1="16" y1="5" x2="48" y2="21" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="${cor}"/><stop offset="100%" stop-color="${corSec}"/>
          </linearGradient>
          <linearGradient id="${uid}g" x1="20" y1="8" x2="44" y2="16" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#e0f2fe"/><stop offset="45%" stop-color="#1e293b"/><stop offset="100%" stop-color="#0f172a"/>
          </linearGradient>
          <linearGradient id="${uid}v" x1="14" y1="22" x2="50" y2="60" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#f8fafc"/><stop offset="55%" stop-color="#e2e8f0"/><stop offset="100%" stop-color="#cbd5e1"/>
          </linearGradient>
          <radialGradient id="${uid}b" cx="50%" cy="100%" r="100%">
            <stop offset="0%" stop-color="#fef08a" stop-opacity="0.58"/><stop offset="100%" stop-color="#fef08a" stop-opacity="0"/>
          </radialGradient>
          <filter id="${uid}s" x="-25%" y="-15%" width="150%" height="140%">
            <feDropShadow dx="0" dy="4" stdDeviation="3" flood-color="#0f172a" flood-opacity="0.42"/>
          </filter>
        </defs>
        <path d="M19 8 L12 0 L52 0 L45 8 Z" fill="url(#${uid}b)"/>
        <g filter="url(#${uid}s)">
          <rect x="11.5" y="10" width="5" height="3.2" rx="1.2" fill="${corSec}"/>
          <rect x="47.5" y="10" width="5" height="3.2" rx="1.2" fill="${corSec}"/>
          <rect x="16.5" y="5.5" width="31" height="15" rx="5.5" fill="url(#${uid}c)" stroke="#ecfdf5" stroke-width="1.3"/>
          <path d="M19.5 11.5 C19.5 9.2 23 8.5 32 8.5 C41 8.5 44.5 9.2 44.5 11.5 L43.5 15.5 L20.5 15.5 Z" fill="url(#${uid}g)"/>
          <rect x="19" y="6.6" width="6" height="2.2" rx="1" fill="#fef9c3"/>
          <rect x="39" y="6.6" width="6" height="2.2" rx="1" fill="#fef9c3"/>
          <rect x="27" y="20" width="10" height="3.5" fill="#1e293b"/>
          <rect x="14.5" y="22.5" width="35" height="37" rx="4" fill="url(#${uid}v)" stroke="#0f172a" stroke-width="1.5"/>
          <rect x="17.5" y="25.5" width="29" height="31" rx="2" fill="#ffffff"/>
          <rect x="21" y="28.5" width="22" height="5" rx="2" fill="${cor}"/>
          <line x1="19" y1="38" x2="45" y2="38" stroke="#cbd5e1" stroke-width="1.6"/>
          <line x1="19" y1="44" x2="45" y2="44" stroke="#cbd5e1" stroke-width="1.6"/>
          <line x1="19" y1="50" x2="45" y2="50" stroke="#cbd5e1" stroke-width="1.6"/>
          <rect x="17" y="57.2" width="7" height="1.8" rx="0.9" fill="#ef4444"/>
          <rect x="40" y="57.2" width="7" height="1.8" rx="0.9" fill="#ef4444"/>
        </g>
      </svg>`;
    case 'VAN':
      return `<svg width="56" height="56" viewBox="0 0 64 64" fill="none">
        <defs>
          <linearGradient id="${uid}v" x1="16" y1="6" x2="48" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#f8fafc"/><stop offset="50%" stop-color="#e2e8f0"/><stop offset="100%" stop-color="#cbd5e1"/>
          </linearGradient>
          <linearGradient id="${uid}g" x1="20" y1="14" x2="44" y2="24" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#e0f2fe"/><stop offset="45%" stop-color="#1e293b"/><stop offset="100%" stop-color="#0f172a"/>
          </linearGradient>
          <radialGradient id="${uid}b" cx="50%" cy="100%" r="100%">
            <stop offset="0%" stop-color="#fef08a" stop-opacity="0.58"/><stop offset="100%" stop-color="#fef08a" stop-opacity="0"/>
          </radialGradient>
          <filter id="${uid}s" x="-25%" y="-20%" width="150%" height="150%">
            <feDropShadow dx="0" dy="4" stdDeviation="3" flood-color="#0f172a" flood-opacity="0.4"/>
          </filter>
        </defs>
        <path d="M20 10 L13 0 L51 0 L44 10 Z" fill="url(#${uid}b)"/>
        <g filter="url(#${uid}s)">
          <rect x="13" y="16" width="4.5" height="3.2" rx="1.4" fill="${corSec}"/>
          <rect x="46.5" y="16" width="4.5" height="3.2" rx="1.4" fill="${corSec}"/>
          <rect x="17" y="7" width="30" height="50" rx="8.5" fill="url(#${uid}v)" stroke="${corSec}" stroke-width="1.8"/>
          <rect x="21" y="25" width="22" height="27" rx="3.5" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/>
          <rect x="25" y="29" width="14" height="4" rx="2" fill="${cor}"/>
          <line x1="23" y1="38" x2="41" y2="38" stroke="#e2e8f0" stroke-width="1.6" stroke-linecap="round"/>
          <line x1="23" y1="43" x2="41" y2="43" stroke="#e2e8f0" stroke-width="1.6" stroke-linecap="round"/>
          <line x1="23" y1="48" x2="41" y2="48" stroke="#e2e8f0" stroke-width="1.6" stroke-linecap="round"/>
          <path d="M18.5 14 C18.5 9.5 22 8.2 32 8.2 C42 8.2 45.5 9.5 45.5 14 L45.5 16.5 L18.5 16.5 Z" fill="${cor}"/>
          <path d="M20 17.5 C20 15 24 14 32 14 C40 14 44 15 44 17.5 L42.5 23 C39 22 25 22 21.5 23 Z" fill="url(#${uid}g)"/>
          <rect x="19.5" y="8.5" width="6" height="2.4" rx="1.2" fill="#fef9c3"/>
          <rect x="38.5" y="8.5" width="6" height="2.4" rx="1.2" fill="#fef9c3"/>
          <rect x="19.5" y="54.2" width="6" height="2" rx="1" fill="#ef4444"/>
          <rect x="38.5" y="54.2" width="6" height="2" rx="1" fill="#ef4444"/>
        </g>
      </svg>`;
    default: // CARRO
      return `<svg width="56" height="56" viewBox="0 0 64 64" fill="none">
        <defs>
          <linearGradient id="${uid}c" x1="20" y1="8" x2="44" y2="56" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="${cor}"/><stop offset="100%" stop-color="${corSec}"/>
          </linearGradient>
          <linearGradient id="${uid}g" x1="22" y1="18" x2="42" y2="30" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#e0f2fe"/><stop offset="45%" stop-color="#1e293b"/><stop offset="100%" stop-color="#0f172a"/>
          </linearGradient>
          <radialGradient id="${uid}b" cx="50%" cy="100%" r="100%">
            <stop offset="0%" stop-color="#fef08a" stop-opacity="0.58"/><stop offset="100%" stop-color="#fef08a" stop-opacity="0"/>
          </radialGradient>
          <filter id="${uid}s" x="-25%" y="-20%" width="150%" height="150%">
            <feDropShadow dx="0" dy="4" stdDeviation="3" flood-color="#0f172a" flood-opacity="0.4"/>
          </filter>
        </defs>
        <path d="M21 12 L14 0 L50 0 L43 12 Z" fill="url(#${uid}b)"/>
        <g filter="url(#${uid}s)">
          <rect x="14" y="21" width="5" height="3" rx="1.5" fill="${corSec}"/>
          <rect x="45" y="21" width="5" height="3" rx="1.5" fill="${corSec}"/>
          <rect x="18" y="9" width="28" height="46" rx="11" fill="url(#${uid}c)" stroke="#ecfdf5" stroke-width="1.4"/>
          <path d="M23 12 L25 21 M41 12 L39 21" stroke="#ffffff" stroke-width="1" stroke-opacity="0.55" stroke-linecap="round"/>
          <path d="M22 23 C22 19 25 18 32 18 C39 18 42 19 42 23 L40.5 29 C38 28 26 28 23.5 29 Z" fill="url(#${uid}g)"/>
          <rect x="23.5" y="28.5" width="17" height="14" rx="4.5" fill="${cor}" stroke="#ffffff" stroke-opacity="0.45" stroke-width="1"/>
          <path d="M24 43.5 L40 43.5 L41 48.5 C38 50 26 50 23 48.5 Z" fill="#1e293b"/>
          <rect x="20.5" y="10" width="5.5" height="2.4" rx="1.2" fill="#fef9c3"/>
          <rect x="38" y="10" width="5.5" height="2.4" rx="1.2" fill="#fef9c3"/>
          <rect x="21" y="52.2" width="5.5" height="2" rx="1" fill="#f87171"/>
          <rect x="37.5" y="52.2" width="5.5" height="2" rx="1" fill="#f87171"/>
        </g>
      </svg>`;
  }
}

type EstiloMapaCampo = 'esmeralda' | 'midnight' | 'ruas';

interface PosicaoGps {
  lat: number;
  lng: number;
  precisaoM: number;
  heading: number | null;
  velocidadeKmh: number;
}

interface GeometriaCampo {
  fonte: string;
  coordenadas: [number, number][];
}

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
  return (Math.atan2(dx, dy) * 180) / Math.PI;
}

function calcularSetasVia(coords: [number, number][]): { pos: [number, number]; angulo: number }[] {
  if (coords.length < 2) return [];
  const acum: number[] = [0];
  for (let i = 1; i < coords.length; i++) {
    acum.push(acum[i - 1] + distanciaMetros(coords[i - 1], coords[i]));
  }
  const total = acum[acum.length - 1];
  if (total < 120) return [];

  const qtd = Math.max(4, Math.min(14, Math.round(total / 850)));
  const passo = total / (qtd + 1);
  const setas: { pos: [number, number]; angulo: number }[] = [];
  let seg = 1;
  for (let k = 1; k <= qtd; k++) {
    const alvo = passo * k;
    while (seg < acum.length - 1 && acum[seg] < alvo) seg++;
    const d0 = acum[seg - 1];
    const d1 = acum[seg];
    const t = d1 > d0 ? (alvo - d0) / (d1 - d0) : 0;
    const a = coords[seg - 1];
    const b = coords[seg];
    setas.push({
      pos: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
      angulo: anguloDirecaoGraus(a, b),
    });
  }
  return setas;
}

@Component({
  selector: 'app-campo',
  imports: [FormsModule, DecimalPipe, Modal],
  template: `
    @if (carregando()) {
      <div class="flex min-h-dvh items-center justify-center bg-[#edf7f2] px-4 text-gray-800 dark:bg-[#07151a] dark:text-gray-100">
        <div class="text-center">
          <div class="mx-auto mb-4 h-11 w-11 animate-spin rounded-full border-4 border-emerald-500 border-t-transparent"></div>
          <p class="text-sm font-black">Carregando navegação de campo…</p>
          <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">Preparando mapa Opt.en e traçado viário real</p>
        </div>
      </div>
    } @else if (erro() && !dados()) {
      <div class="flex min-h-dvh items-center justify-center bg-gray-50 px-4 dark:bg-gray-950">
        <div class="card w-full max-w-md rounded-3xl p-8 text-center">
          <div class="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400">
            <svg class="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 8v4m0 4h.01"/></svg>
          </div>
          <h1 class="text-lg font-black text-gray-900 dark:text-white">Link indisponível</h1>
          <p class="mt-2 text-sm text-gray-500 dark:text-gray-400">{{ erro() }}</p>
          <p class="mt-4 text-xs text-gray-400">Solicite ao gestor da sua empresa um novo link de roteiro.</p>
        </div>
      </div>
    } @else if (dados(); as r) {
      <!-- MODO CAMPO TELA CHEIA (OPÇÃO A — IMERSIVO ESTILO WAZE) -->
      <div class="relative h-dvh w-screen overflow-hidden select-none"
           [class]="ehMidnight() ? 'bg-[#07151a] text-white' : 'bg-[#edf7f2] text-slate-900'">

        <!-- MAPA 100% TELA CHEIA (COM PERSPECTIVA 3D NO MODO EM TRÂNSITO) -->
        <div class="opten-map-stage absolute inset-0 h-full w-full" style="z-index: 1">
          <div #mapaCampoEl
               class="opten-map h-full w-full"
               [class.opten-map-esmeralda]="estiloMapa() === 'esmeralda'"
               [class.opten-map-midnight]="estiloMapa() === 'midnight'"
               [class.opten-map-ruas]="estiloMapa() === 'ruas'"
               [class.opten-map-transito]="modoTransito()"
               [class.opten-map-normal]="!modoTransito()"></div>
        </div>

        <!-- HUD SUPERIOR FLUTUANTE -->
        <header class="pointer-events-none absolute top-3 right-3 left-3 z-[450] mx-auto flex max-w-xl items-start justify-between gap-2">
          <!-- Pill Esquerda: Marca + Progresso -->
          <div class="pointer-events-auto flex min-w-0 items-center gap-2.5 overflow-hidden rounded-2xl border px-3 py-2 shadow-lg backdrop-blur-md transition-colors"
               [class]="ehMidnight() ? 'border-emerald-900/70 bg-slate-950/88 text-white' : 'border-white/80 bg-white/92 text-slate-900'">
            @if (r.empresa.logoUrl) {
              <img [src]="r.empresa.logoUrl" [alt]="r.empresa.nomeFantasia" class="h-8 w-8 shrink-0 rounded-xl bg-white object-contain p-0.5 shadow-xs" />
            } @else {
              <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-black text-white shadow-xs"
                    [style.backgroundColor]="r.empresa.corPrimaria">
                {{ r.empresa.nomeFantasia.charAt(0).toUpperCase() }}
              </span>
            }
            <div class="min-w-0">
              <div class="flex items-center gap-1.5">
                <p class="truncate text-xs font-black leading-tight">{{ r.empresa.nomeFantasia }}</p>
                <span class="hidden rounded-md px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider sm:inline-block"
                      [class]="ehMidnight() ? 'bg-emerald-500/20 text-emerald-300' : 'bg-emerald-50 text-emerald-700'">
                  Opt.en
                </span>
              </div>
              <div class="mt-0.5 flex items-center gap-2 text-[11px] font-bold"
                   [class]="ehMidnight() ? 'text-emerald-300' : 'text-emerald-700'">
                <span>Dia {{ r.dia.dia }}</span>
                <span class="opacity-40">·</span>
                <span>{{ r.progresso.finalizadas }}/{{ r.progresso.total }} paradas</span>
              </div>
              <div class="mt-1 h-1 w-28 overflow-hidden rounded-full sm:w-36"
                   [class]="ehMidnight() ? 'bg-slate-800' : 'bg-emerald-100'">
                <div class="h-full rounded-full transition-all duration-300"
                     [style.backgroundColor]="r.empresa.corPrimaria"
                     [style.width.%]="r.progresso.pct"></div>
              </div>
            </div>
          </div>

          <!-- Pill Direita: Status GPS Ao Vivo -->
          <button type="button" (click)="acionarGps()"
                  class="pointer-events-auto flex shrink-0 items-center gap-2 rounded-2xl border px-3 py-2 text-xs font-extrabold shadow-lg backdrop-blur-md transition active:scale-95"
                  [class]="ehMidnight() ? 'border-emerald-900/70 bg-slate-950/90 text-white' : 'border-slate-800/15 bg-slate-900/90 text-white'">
            @if (gpsStatus() === 'ativo') {
              <span class="relative flex h-2.5 w-2.5">
                <span class="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
                <span class="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400"></span>
              </span>
              <span>GPS</span>
              @if (gpsPos(); as gp) {
                <span class="text-[10px] font-semibold text-emerald-300">±{{ gp.precisaoM }}m</span>
              }
            } @else if (gpsStatus() === 'iniciando') {
              <span class="h-2.5 w-2.5 animate-spin rounded-full border-2 border-emerald-400 border-t-transparent"></span>
              <span>GPS…</span>
            } @else {
              <span class="h-2.5 w-2.5 rounded-full bg-amber-400"></span>
              <span>Ativar GPS</span>
            }
          </button>
        </header>

        <!-- AVISOS FLUTUANTES (Toast / Offline / Erro / Tema) -->
        <div class="pointer-events-none absolute top-20 right-3 left-3 z-[440] mx-auto flex max-w-md flex-col items-center gap-1.5">
          @if (offlineAviso()) {
            <div class="pointer-events-auto inline-flex items-center gap-2 rounded-full bg-amber-500 px-3.5 py-1.5 text-[11px] font-extrabold text-white shadow-lg">
              <svg class="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"/></svg>
              Sem conexão · exibindo cache local
            </div>
          }
          @if (erro()) {
            <div class="pointer-events-auto inline-flex items-center gap-2 rounded-2xl bg-red-600 px-3.5 py-2 text-xs font-bold text-white shadow-lg">
              <span>{{ erro() }}</span>
              <button type="button" (click)="erro.set('')" class="ml-1 opacity-80 hover:opacity-100">✕</button>
            </div>
          }
          @if (sucesso()) {
            <div class="pointer-events-auto inline-flex items-center gap-2 rounded-full bg-emerald-600 px-4 py-1.5 text-xs font-extrabold text-white shadow-lg">
              <svg class="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>
              {{ sucesso() }}
            </div>
          }
          @if (avisoTema()) {
            <div class="inline-flex items-center gap-1.5 rounded-full bg-slate-900/90 px-3.5 py-1 text-[11px] font-extrabold text-emerald-300 shadow-lg backdrop-blur-md">
              Mapa: {{ rotuloTema(estiloMapa()) }}
            </div>
          }
        </div>

        <!-- BARRA FLUTUANTE DIREITA (FABs COM ÍCONES + LABELS) -->
        <aside class="absolute top-24 right-3 z-[450] flex flex-col items-end gap-2">
          <!-- Modo Em Trânsito (Câmera 3D estilo Maps/Waze) -->
          <button type="button" (click)="alternarModoTransito()" title="Alternar câmera Em Trânsito (3D) / Visão Livre (2D)"
                  class="flex h-11 w-11 flex-col items-center justify-center rounded-2xl border shadow-lg backdrop-blur-md transition active:scale-95"
                  [style.backgroundColor]="modoTransito() ? r.empresa.corPrimaria : ''"
                  [class]="modoTransito()
                    ? 'border-white/50 text-white'
                    : (ehMidnight() ? 'border-emerald-900/70 bg-slate-950/90 text-emerald-300' : 'border-white/80 bg-white/94 text-slate-700')">
            <svg class="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>
            <span class="mt-0.5 text-[8px] font-black uppercase leading-none">{{ modoTransito() ? '3D On' : 'Nav 3D' }}</span>
          </button>

          <!-- Seguir GPS -->
          <button type="button" (click)="acionarGps()" title="Centralizar e seguir minha localização GPS"
                  class="flex h-11 w-11 flex-col items-center justify-center rounded-2xl border shadow-lg backdrop-blur-md transition active:scale-95"
                  [style.backgroundColor]="seguindoGps() && gpsStatus() === 'ativo' ? r.empresa.corPrimaria : ''"
                  [class]="seguindoGps() && gpsStatus() === 'ativo'
                    ? 'border-white/40 text-white'
                    : (ehMidnight() ? 'border-emerald-900/70 bg-slate-950/90 text-emerald-300' : 'border-white/80 bg-white/94 text-slate-700')">
            <svg class="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/></svg>
            <span class="mt-0.5 text-[8px] font-black uppercase leading-none">GPS</span>
          </button>

          <!-- Alternar Tema Opt.en -->
          <button type="button" (click)="alternarTemaMapa()" [title]="'Tema atual: ' + rotuloTema(estiloMapa())"
                  class="flex h-11 w-11 flex-col items-center justify-center rounded-2xl border shadow-lg backdrop-blur-md transition active:scale-95"
                  [class]="ehMidnight() ? 'border-emerald-900/70 bg-slate-950/90 text-emerald-300' : 'border-white/80 bg-white/94 text-slate-700'">
            @if (ehMidnight()) {
              <svg class="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>
            } @else {
              <svg class="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>
            }
            <span class="mt-0.5 text-[8px] font-black uppercase leading-none">Tema</span>
          </button>

          <!-- Enquadrar Rota -->
          <button type="button" (click)="enquadrarRota()" title="Visualizar rota inteira"
                  class="flex h-11 w-11 flex-col items-center justify-center rounded-2xl border shadow-lg backdrop-blur-md transition active:scale-95"
                  [class]="ehMidnight() ? 'border-emerald-900/70 bg-slate-950/90 text-slate-200' : 'border-white/80 bg-white/94 text-slate-700'">
            <svg class="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>
            <span class="mt-0.5 text-[8px] font-black uppercase leading-none">Rota</span>
          </button>

          <!-- Abrir Fila de Paradas -->
          <button type="button" (click)="filaAberta.set(true)" title="Ver lista completa de paradas"
                  class="relative flex h-11 w-11 flex-col items-center justify-center rounded-2xl border shadow-lg backdrop-blur-md transition active:scale-95"
                  [class]="ehMidnight() ? 'border-emerald-900/70 bg-slate-950/90 text-slate-200' : 'border-white/80 bg-white/94 text-slate-700'">
            <svg class="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/></svg>
            <span class="mt-0.5 text-[8px] font-black uppercase leading-none">Fila</span>
            <span class="absolute -top-1.5 -left-1.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[9px] font-black text-white shadow"
                  [style.backgroundColor]="r.empresa.corPrimaria">
              {{ r.progresso.total }}
            </span>
          </button>

          <!-- Reportar Imprevisto na Via (estilo Waze) -->
          <button type="button" (click)="abrirModalImprevisto()" title="Reportar imprevisto na via e verificar desvio mais rápido"
                  class="relative flex h-11 w-11 flex-col items-center justify-center rounded-2xl border border-amber-400/70 bg-amber-500 text-white shadow-lg transition hover:bg-amber-600 active:scale-95">
            <svg class="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"/><path d="M12 9v4m0 4h.01"/></svg>
            <span class="mt-0.5 text-[8px] font-black uppercase leading-none">Alerta</span>
            @if (imprevistosNoCaminho().length > 0) {
              <span class="absolute -top-1.5 -left-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-black text-white shadow">
                {{ imprevistosNoCaminho().length }}
              </span>
            }
          </button>
        </aside>

        <!-- BOTTOM SHEET FLUTUANTE (OPÇÃO A) + VELOCÍMETRO EM TRÂNSITO + BANNER DE RECÁLCULO ESTILO WAZE -->
        <section class="pointer-events-none absolute right-2.5 bottom-3 left-2.5 z-[460] mx-auto max-w-lg space-y-2">
          <!-- Velocímetro + Selo do Veículo + Auto Check-in quando em modo Em Trânsito -->
          @if (modoTransito()) {
            <div class="pointer-events-none flex items-end justify-between gap-2 px-1">
              <div class="pointer-events-auto flex items-center gap-2.5 rounded-2xl border px-3 py-2 shadow-xl backdrop-blur-md"
                   [class]="ehMidnight() ? 'border-emerald-900/70 bg-slate-950/92 text-white' : 'border-white/85 bg-white/95 text-slate-900'">
                <div class="flex h-10 w-10 flex-col items-center justify-center rounded-xl font-mono"
                     [class]="ehMidnight() ? 'bg-emerald-500/20 text-emerald-300' : 'bg-emerald-50 text-emerald-700'">
                  <span class="text-sm font-black leading-none">{{ velocidadeAtualKmh() }}</span>
                  <span class="text-[8px] font-bold uppercase">km/h</span>
                </div>
                <div class="leading-tight">
                  <div class="flex items-center gap-1.5 text-[11px] font-black">
                    <span class="h-2 w-2 animate-pulse rounded-full bg-emerald-500"></span>
                    Em Trânsito · {{ rotuloTipoVeiculo(r.dia.tipoVeiculo) }}
                  </div>
                  <div class="text-[10px] font-semibold opacity-70">
                    {{ autoCheckinAtivo() ? 'Auto check-in ativo (≤ 80 m)' : 'Auto check-in pausado' }}
                  </div>
                </div>
              </div>
              <button type="button" (click)="sairModoTransito()"
                      class="pointer-events-auto rounded-xl border px-3 py-2 text-[11px] font-extrabold shadow-lg backdrop-blur-md transition active:scale-95"
                      [class]="ehMidnight() ? 'border-slate-700 bg-slate-900/92 text-slate-200' : 'border-white/85 bg-white/95 text-slate-700'">
                Visão 2D
              </button>
            </div>
          }

          <!-- Banner flutuante de desvio mais rápido (só aparece quando economiza tempo!) -->
          @if (sugestaoDesvioVisivel(); as sug) {
            <div class="pointer-events-auto rounded-2xl border border-amber-400/70 bg-slate-950/94 p-3.5 text-white shadow-2xl backdrop-blur-xl">
              <div class="flex items-start gap-2.5">
                <div class="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white">
                  <svg class="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"/><path d="M12 9v4m0 4h.01"/></svg>
                </div>
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center justify-between gap-1">
                    <span class="text-xs font-black text-amber-300">Imprevisto no trajeto · Rota mais rápida</span>
                    <span class="rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-black text-white">
                      -{{ sug.economiaMin }} min
                    </span>
                  </div>
                  <p class="mt-0.5 text-[11px] text-slate-200">{{ sug.motivo }} ({{ sug.distanciaKm | number: '1.0-1' }} km · {{ sug.duracaoMin }} min)</p>
                  <div class="mt-2.5 flex items-center gap-2">
                    <button type="button" (click)="aceitarDesvio(sug)"
                            class="flex-1 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-black text-white shadow transition hover:bg-emerald-400 active:scale-95">
                      Aceitar desvio (-{{ sug.economiaMin }} min)
                    </button>
                    <button type="button" (click)="dispensarDesvio()"
                            class="rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700">
                      Manter atual
                    </button>
                  </div>
                </div>
              </div>
            </div>
          } @else if (desvioAceitoAtivo()) {
            <div class="pointer-events-auto flex items-center justify-between gap-2 rounded-2xl border border-emerald-400/50 bg-emerald-950/90 px-3.5 py-2 text-[11px] font-bold text-emerald-200 shadow-lg backdrop-blur-md">
              <span class="flex items-center gap-1.5">
                <span class="h-2 w-2 rounded-full bg-emerald-400"></span>
                Seguindo rota alternativa (-{{ desvioAceitoAtivo()!.economiaMin }} min)
              </span>
              <button type="button" (click)="voltarRotaOriginal()" class="text-[10px] font-black text-white underline">
                Voltar à original
              </button>
            </div>
          }

          <div class="pointer-events-auto rounded-[28px] border shadow-2xl backdrop-blur-xl transition-all duration-200"
               [class]="ehMidnight()
                 ? 'border-emerald-900/70 bg-slate-950/92 text-white'
                 : 'border-white/85 bg-white/96 text-slate-900'">

            <!-- Alça / Botão Recolher ou Expandir -->
            <button type="button" (click)="sheetRecolhido.set(!sheetRecolhido())"
                    class="flex w-full items-center justify-between px-4 pt-2.5 pb-1.5 text-[10px] font-extrabold uppercase tracking-wider"
                    [class]="ehMidnight() ? 'text-slate-400' : 'text-slate-400'">
              <span class="flex items-center gap-1.5">
                <span class="h-2 w-2 rounded-full" [style.backgroundColor]="r.empresa.corPrimaria"></span>
                {{ r.dia.modelo }} · {{ r.dia.placa }} · {{ r.dia.distanciaKm | number: '1.0-1' }} km
              </span>
              <span class="h-1 w-9 rounded-full" [class]="ehMidnight() ? 'bg-slate-700' : 'bg-slate-300'"></span>
              <span class="inline-flex items-center gap-1">
                {{ sheetRecolhido() ? 'Expandir' : 'Minimizar' }}
                <svg class="h-3.5 w-3.5 transition-transform" [class.rotate-180]="sheetRecolhido()" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>
              </span>
            </button>

            @if (sheetRecolhido()) {
              <!-- MODO MINI-PILL (88% mapa visível) -->
              <div class="flex items-center justify-between gap-3 px-4 pb-3">
                @if (paradaAtual(); as atual) {
                  <div class="min-w-0">
                    <p class="truncate text-sm font-black">#{{ atual.indice + 1 }} · {{ atual.nome }}</p>
                    <p class="text-[11px] opacity-75">
                      {{ atual.tipoServico }} · {{ distanciaTexto() || (atual.chegada + '–' + atual.saida) }}
                    </p>
                  </div>
                  <a [href]="atual.links.waze" target="_blank" rel="noopener noreferrer"
                     class="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-cyan-600 px-3 py-2 text-xs font-extrabold text-white shadow">
                    <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>
                    Ir
                  </a>
                } @else {
                  <p class="text-xs font-bold">{{ statusDiaRotulo(r.dia.statusExecucao) }}</p>
                }
              </div>
            } @else {
              <!-- MODO COMPLETO -->
              <div class="px-4 pt-1 pb-4">
                @if (r.dia.statusExecucao === 'PLANEJADA') {
                  <!-- INICIAR ROTA -->
                  <div class="flex items-center justify-between gap-2">
                    <span class="rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-white"
                          [style.backgroundColor]="r.empresa.corPrimaria">
                      Pronto para sair · {{ r.paradas.length }} parada(s)
                    </span>
                    <span class="text-[11px] font-bold opacity-70">{{ formatarDataBr(r.dia.data) }}</span>
                  </div>
                  <h2 class="mt-2 text-base font-black">{{ r.rota.nome }}</h2>
                  <p class="mt-0.5 text-xs opacity-75">
                    Inicie a rota para registrar o horário real no Banco de Horas e ativar o acompanhamento passo a passo.
                  </p>
                  <button type="button" [disabled]="enviando()" (click)="iniciarRota()"
                          class="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-black text-white shadow-lg transition active:scale-[0.99] disabled:opacity-50"
                          [style.backgroundColor]="r.empresa.corPrimaria">
                    <svg class="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="5 3 19 12 5 21 5 3"/></svg>
                    {{ enviando() ? 'Iniciando…' : 'Iniciar Rota Agora' }}
                  </button>
                } @else if (paradaAtual(); as atual) {
                  <!-- PARADA ATUAL EM DESTAQUE -->
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <span class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-white"
                          [style.backgroundColor]="atual.corServico">
                      Parada #{{ atual.indice + 1 }} de {{ r.progresso.total }} · {{ atual.tipoServico }}
                    </span>
                    <span class="font-mono text-xs font-extrabold"
                          [class]="ehMidnight() ? 'text-emerald-300' : 'text-emerald-700'">
                      @if (distanciaTexto(); as distTxt) {
                        {{ distTxt }}
                      } @else {
                        {{ atual.chegada }}–{{ atual.saida }}
                      }
                    </span>
                  </div>

                  <div class="mt-1.5 flex items-baseline justify-between gap-2">
                    <h2 class="truncate text-lg font-black leading-tight">{{ atual.nome }}</h2>
                    @if (distanciaTexto()) {
                      <span class="shrink-0 text-[11px] font-semibold opacity-65">{{ atual.chegada }}–{{ atual.saida }}</span>
                    }
                  </div>

                  @if (proximoDoCliente()) {
                    <div class="mt-2 flex items-center gap-2 rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-3 py-1.5 text-[11px] font-extrabold text-emerald-600 dark:text-emerald-300">
                      <svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>
                      Você chegou próximo ao cliente ({{ distanciaMetrosAtual() }} m) · pronto para Check-in!
                    </div>
                  }

                  <!-- 3 BOTÕES DE NAVEGAÇÃO GPS COM ÍCONES + LABELS -->
                  <div class="mt-3 grid grid-cols-3 gap-2">
                    <a [href]="atual.links.waze" (click)="registrarNavegacaoExterna(atual.indice)" target="_blank" rel="noopener noreferrer"
                       class="flex items-center justify-center gap-1.5 rounded-2xl border py-2.5 text-xs font-black transition active:scale-95"
                       [class]="ehMidnight()
                         ? 'border-cyan-800/80 bg-cyan-950/60 text-cyan-200 hover:bg-cyan-900/60'
                         : 'border-cyan-200 bg-cyan-50 text-cyan-800 hover:bg-cyan-100'">
                      <svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>
                      Waze
                    </a>
                    <a [href]="atual.links.googleMaps" (click)="registrarNavegacaoExterna(atual.indice)" target="_blank" rel="noopener noreferrer"
                       class="flex items-center justify-center gap-1.5 rounded-2xl border py-2.5 text-xs font-black transition active:scale-95"
                       [class]="ehMidnight()
                         ? 'border-blue-800/80 bg-blue-950/60 text-blue-200 hover:bg-blue-900/60'
                         : 'border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100'">
                      <svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>
                      Maps
                    </a>
                    <a [href]="atual.links.appleMaps" (click)="registrarNavegacaoExterna(atual.indice)" target="_blank" rel="noopener noreferrer"
                       class="flex items-center justify-center gap-1.5 rounded-2xl border py-2.5 text-xs font-black transition active:scale-95"
                       [class]="ehMidnight()
                         ? 'border-slate-700 bg-slate-800/90 text-slate-200 hover:bg-slate-700'
                         : 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200'">
                      <svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>
                      Apple
                    </a>
                  </div>

                  <!-- AÇÃO PRINCIPAL: CHECK-IN OU CHECK-OUT / OCORRÊNCIA -->
                  <div class="mt-2.5">
                    @if (atual.statusExecucao === 'PENDENTE') {
                      <button type="button" [disabled]="enviando()" (click)="fazerCheckin(atual)"
                              class="flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-black text-white shadow-lg transition active:scale-[0.99] disabled:opacity-50"
                              [style.backgroundColor]="r.empresa.corPrimaria">
                        <svg class="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><polyline points="20 6 9 17 4 12"/></svg>
                        {{ enviando() ? 'Registrando…' : 'Cheguei · Fazer Check-in' }}
                      </button>
                    } @else {
                      <div class="space-y-2">
                        <div class="grid grid-cols-2 gap-2">
                          <button type="button" [disabled]="enviando()" (click)="abrirCheckout(atual, 'CONCLUIDA')"
                                  class="flex items-center justify-center gap-1.5 rounded-2xl py-3.5 text-xs font-black text-white shadow-lg transition active:scale-95 disabled:opacity-50"
                                  [style.backgroundColor]="r.empresa.corPrimaria">
                            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><polyline points="20 6 9 17 4 12"/></svg>
                            Concluir Parada
                          </button>
                          <button type="button" [disabled]="enviando()" (click)="abrirCheckout(atual, 'NAO_ATENDIDA')"
                                  class="flex items-center justify-center gap-1.5 rounded-2xl border px-3 py-3.5 text-xs font-black transition active:scale-95"
                                  [class]="ehMidnight()
                                    ? 'border-red-900 bg-red-950/60 text-red-300 hover:bg-red-900/60'
                                    : 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'">
                            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="12" cy="12" r="10"/><path d="M15 9l-6 6M9 9l6 6"/></svg>
                            Ocorrência
                          </button>
                        </div>
                        <button type="button" [disabled]="enviando()" (click)="estenderPrevisao(atual, 15)"
                                class="w-full rounded-xl border py-2 text-[11px] font-bold transition"
                                [class]="ehMidnight()
                                  ? 'border-slate-700 bg-slate-800/70 text-slate-300 hover:bg-slate-800'
                                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'">
                          +15 min na previsão de término (avisa o cliente)
                        </button>
                      </div>
                    }
                    <button type="button" [disabled]="enviando()" (click)="enviarLinkCliente(atual)"
                            class="mt-2 w-full rounded-xl border py-2 text-[11px] font-bold transition"
                            [class]="ehMidnight()
                              ? 'border-emerald-900/60 bg-emerald-950/40 text-emerald-300 hover:bg-emerald-950/70'
                              : 'border-emerald-200 bg-emerald-50/70 text-emerald-700 hover:bg-emerald-100/70'">
                      Compartilhar link de acompanhamento com o cliente
                    </button>
                  </div>
                } @else if (r.dia.statusExecucao !== 'CONCLUIDA') {
                  <!-- FINALIZAR ROTA -->
                  <div class="text-center">
                    <span class="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-[10px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-300">
                      Todas as paradas concluídas
                    </span>
                    <h2 class="mt-2 text-base font-black">Pronto para encerrar o expediente</h2>
                    <p class="mt-0.5 text-xs opacity-75">Concilia automaticamente o tempo real no Banco de Horas da equipe.</p>
                    <button type="button" [disabled]="enviando()" (click)="finalizarRota()"
                            class="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-black text-white shadow-lg transition active:scale-[0.99] disabled:opacity-50"
                            [style.backgroundColor]="r.empresa.corPrimaria">
                      {{ enviando() ? 'Finalizando…' : 'Finalizar Rota e Registrar Jornada' }}
                    </button>
                  </div>
                } @else {
                  <!-- ROTA CONCLUÍDA -->
                  <div class="text-center">
                    <span class="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-[10px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-300">
                      Expediente Encerrado
                    </span>
                    <h2 class="mt-1.5 text-base font-black">Rota concluída com sucesso!</h2>
                    <p class="mt-0.5 text-xs opacity-75">
                      {{ r.progresso.concluidas }} concluída(s) · {{ r.progresso.naoAtendidas }} ocorrência(s) · Jornada conciliada.
                    </p>
                  </div>
                }
              </div>
            }
          </div>
        </section>

        <!-- GAVETA DESLIZANTE: FILA COMPLETA DE PARADAS + SELETOR DE TEMA -->
        @if (filaAberta()) {
          <div class="fixed inset-0 z-[600] flex items-end justify-center bg-black/50 backdrop-blur-xs sm:items-center sm:p-4"
               (click)="filaAberta.set(false)">
            <div class="max-h-[82dvh] w-full max-w-lg overflow-hidden rounded-t-3xl border shadow-2xl sm:rounded-3xl"
                 [class]="ehMidnight() ? 'border-emerald-900/70 bg-slate-950 text-white' : 'border-gray-100 bg-white text-slate-900'"
                 (click)="$event.stopPropagation()">
              <div class="flex items-center justify-between border-b px-5 py-4"
                   [class]="ehMidnight() ? 'border-slate-800' : 'border-gray-100'">
                <div>
                  <h3 class="text-sm font-black">Fila Ordenada de Paradas</h3>
                  <p class="text-[11px] opacity-65">{{ r.rota.nome }} · Dia {{ r.dia.dia }} ({{ formatarDataBr(r.dia.data) }})</p>
                </div>
                <button type="button" (click)="filaAberta.set(false)" aria-label="Fechar fila"
                        class="flex h-8 w-8 items-center justify-center rounded-xl text-sm font-black opacity-70 hover:opacity-100"
                        [class]="ehMidnight() ? 'bg-slate-800' : 'bg-gray-100'">
                  ✕
                </button>
              </div>

              <!-- Seletor direto dos 3 temas Opt.en + Auto Check-in dentro da gaveta -->
              <div class="space-y-2.5 border-b px-5 py-3"
                   [class]="ehMidnight() ? 'border-slate-800 bg-slate-900/50' : 'border-gray-100 bg-gray-50/70'">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-[10px] font-black uppercase tracking-wider opacity-60">Tema do Mapa</span>
                  <div class="inline-flex rounded-xl border p-0.5"
                       [class]="ehMidnight() ? 'border-slate-700 bg-slate-900' : 'border-gray-200 bg-white'">
                    <button type="button" (click)="definirTemaMapa('esmeralda')"
                            class="rounded-lg px-2.5 py-1 text-[11px] font-bold transition"
                            [class]="estiloMapa() === 'esmeralda' ? 'bg-emerald-600 text-white' : 'opacity-70'">
                      Esmeralda
                    </button>
                    <button type="button" (click)="definirTemaMapa('midnight')"
                            class="rounded-lg px-2.5 py-1 text-[11px] font-bold transition"
                            [class]="estiloMapa() === 'midnight' ? 'bg-slate-800 text-emerald-300' : 'opacity-70'">
                      Midnight
                    </button>
                    <button type="button" (click)="definirTemaMapa('ruas')"
                            class="rounded-lg px-2.5 py-1 text-[11px] font-bold transition"
                            [class]="estiloMapa() === 'ruas' ? 'bg-slate-900 text-white' : 'opacity-70'">
                      Ruas
                    </button>
                  </div>
                </div>
                <div class="flex items-center justify-between gap-2">
                  <div>
                    <p class="text-[11px] font-bold">Auto Check-in por chegada GPS (≤ 80 m)</p>
                    <p class="text-[10px] opacity-60">Marca chegada sozinho em trânsito ou ao voltar do Waze / Maps.</p>
                  </div>
                  <button type="button" (click)="alternarAutoCheckin()"
                          class="rounded-full px-3 py-1 text-[10px] font-black transition"
                          [class]="autoCheckinAtivo() ? 'bg-emerald-600 text-white' : 'bg-gray-200 text-gray-600 dark:bg-slate-800 dark:text-slate-300'">
                    {{ autoCheckinAtivo() ? 'ATIVADO' : 'DESLIGADO' }}
                  </button>
                </div>
              </div>

              <div class="max-h-[54dvh] space-y-2.5 overflow-y-auto p-4">
                @for (p of r.paradas; track p.indice) {
                  <div (click)="focarParada(p)"
                       class="cursor-pointer rounded-2xl border p-3.5 transition"
                       [class]="p.indice === r.progresso.indiceAtual
                         ? (ehMidnight() ? 'border-emerald-500 bg-emerald-950/35' : 'border-emerald-400 bg-emerald-50/60')
                         : (ehMidnight() ? 'border-slate-800 bg-slate-900/60 hover:border-slate-700' : 'border-gray-100 bg-gray-50/70 hover:border-gray-200')">
                    <div class="flex items-start justify-between gap-2">
                      <div class="flex items-start gap-2.5">
                        <span class="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-black text-white"
                              [style.backgroundColor]="p.statusExecucao === 'CONCLUIDA' ? '#059669' : (p.statusExecucao === 'NAO_ATENDIDA' ? '#dc2626' : p.corServico)">
                          {{ p.indice + 1 }}
                        </span>
                        <div>
                          <p class="text-sm font-bold leading-snug">{{ p.nome }}</p>
                          <p class="text-[11px] opacity-65">{{ p.chegada }}–{{ p.saida }} · {{ p.tipoServico }}</p>
                          @if (p.observacaoCampo || p.motivoNaoAtendimento) {
                            <p class="mt-1 text-[11px] italic opacity-75">
                              {{ p.motivoNaoAtendimento ? 'Motivo: ' + p.motivoNaoAtendimento + ' · ' : '' }}{{ p.observacaoCampo }}
                            </p>
                          }
                        </div>
                      </div>
                      <span class="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold" [class]="classeStatusParada(p.statusExecucao)">
                        {{ rotuloStatusParada(p.statusExecucao) }}
                      </span>
                    </div>
                  </div>
                }
              </div>

              @if (r.dia.trechosGoogleMaps.length) {
                <div class="flex flex-wrap gap-2 border-t px-5 py-3" [class]="ehMidnight() ? 'border-slate-800' : 'border-gray-100'">
                  <button type="button" [disabled]="recalculando()" (click)="verificarRotaMaisRapida()"
                          class="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 py-2.5 text-xs font-extrabold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
                    <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 12a9 9 0 1 1-2.64-6.36L21 8m0-5v5h-5"/></svg>
                    {{ recalculando() ? 'Analisando vias…' : 'Verificar rota mais rápida' }}
                  </button>
                  <a [href]="r.dia.trechosGoogleMaps[0].url" target="_blank" rel="noopener noreferrer"
                     class="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 py-2.5 text-xs font-extrabold text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300">
                    <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>
                    Google Maps
                  </a>
                </div>
              }
            </div>
          </div>
        }
      </div>
    }

    <!-- MODAL REPORTAR IMPREVISTO NA VIA (ESTILO WAZE) -->
    @if (modalImprevistoAberto()) {
      <app-modal titulo="Reportar Imprevisto na Via"
                 subtitulo="O sinal aparecerá para a equipe e o sistema verificará automaticamente se há um desvio mais rápido."
                 (fechar)="modalImprevistoAberto.set(false)">
        <form class="space-y-4" (ngSubmit)="enviarImprevisto()">
          <div>
            <label class="label">Tipo de imprevisto</label>
            <div class="grid grid-cols-2 gap-2">
              @for (op of opcoesImprevisto; track op.tipo) {
                <button type="button" (click)="tipoImprevistoSelecionado = op.tipo"
                        class="flex flex-col items-start rounded-2xl border p-3 text-left transition"
                        [class]="tipoImprevistoSelecionado === op.tipo
                          ? 'border-amber-500 bg-amber-50 text-amber-950 ring-2 ring-amber-400/40 dark:bg-amber-950/50 dark:text-amber-100'
                          : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200'">
                  <span class="text-xs font-black">{{ op.rotulo }}</span>
                  <span class="mt-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-400">Atraso est.: {{ op.atraso }}</span>
                </button>
              }
            </div>
          </div>

          <div>
            <label class="label">Onde está o imprevisto?</label>
            <div class="grid grid-cols-2 gap-2">
              <button type="button" (click)="localImprevisto = 'trajeto'"
                      class="rounded-xl border px-3 py-2 text-xs font-bold transition"
                      [class]="localImprevisto === 'trajeto' ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200' : 'border-gray-200 text-gray-500 dark:border-gray-700'">
                À frente na via da rota
              </button>
              <button type="button" [disabled]="!gpsPos()" (click)="localImprevisto = 'gps'"
                      class="rounded-xl border px-3 py-2 text-xs font-bold transition disabled:opacity-40"
                      [class]="localImprevisto === 'gps' ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200' : 'border-gray-200 text-gray-500 dark:border-gray-700'">
                Minha posição GPS
              </button>
            </div>
          </div>

          <div>
            <label class="label" for="descImp">Detalhe curto (opcional)</label>
            <input id="descImp" class="input" name="descImp" [(ngModel)]="descricaoImprevisto"
                   placeholder="Ex.: Faixa esquerda interditada / semáforo quebrado" maxlength="160" />
          </div>

          <button type="submit" class="btn-primary w-full justify-center bg-amber-500! hover:bg-amber-600!" [disabled]="enviandoImprevisto()">
            {{ enviandoImprevisto() ? 'Registrando e calculando desvio…' : 'Reportar e Verificar Rota Mais Rápida' }}
          </button>
        </form>
      </app-modal>
    }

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
  avisoTema = signal(false);
  filaAberta = signal(false);
  sheetRecolhido = signal(false);
  dados = signal<DriverRoteiroResposta | null>(null);

  estiloMapa = signal<EstiloMapaCampo>(this.lerTemaSalvo());
  gpsPos = signal<PosicaoGps | null>(null);
  gpsStatus = signal<'iniciando' | 'ativo' | 'negado' | 'indisponivel'>('iniciando');
  seguindoGps = signal(false);
  modoTransito = signal(false);
  autoCheckinAtivo = signal(this.lerAutoCheckinSalvo());

  opcoesImprevisto = OPCOES_IMPREVISTO;

  modalCheckout = signal<{ parada: DriverParada; status: 'CONCLUIDA' | 'NAO_ATENDIDA' } | null>(null);
  modalImprevistoAberto = signal(false);
  enviandoImprevisto = signal(false);
  recalculando = signal(false);
  imprevistosAtivos = signal<ImprevistoVia[]>([]);
  imprevistosNoCaminho = signal<ImprevistoVia[]>([]);
  sugestaoDesvio = signal<SugestaoDesvio | null>(null);
  desvioDispensado = signal(false);
  desvioAceitoAtivo = signal<SugestaoDesvio | null>(null);

  tipoImprevistoSelecionado: TipoImprevisto = 'OBRA';
  localImprevisto: 'trajeto' | 'gps' = 'trajeto';
  descricaoImprevisto = '';

  obsCampo = '';
  motivoOcorrencia = 'Cliente ausente no local';

  private map: L.Map | null = null;
  private camadaRota = L.layerGroup();
  private camadaImprevistos = L.layerGroup();
  private camadaGps = L.layerGroup();
  private geomCache: GeometriaCampo | null = null;
  private ultimosBounds: [number, number][] = [];
  private watchId: number | null = null;
  private modoDemo = false;
  private timerDemo: ReturnType<typeof setInterval> | null = null;
  private demoIndice = 0;
  private timerImprevistos: ReturnType<typeof setInterval> | null = null;
  private ultimaPosGps: { lat: number; lng: number; ts: number } | null = null;
  private timerToastTema: ReturnType<typeof setTimeout> | null = null;
  private paradaAutoCheckinDisparada: number | null = null;
  private ultimoHeartbeatGpsMs = 0;
  private navegouExternoParaParada: number | null = null;
  private readonly aoMudarVisibilidade = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      this.verificarChegadaAoVoltar();
    }
  };

  ehMidnight = computed(() => this.estiloMapa() === 'midnight');
  velocidadeAtualKmh = computed(() => Math.max(0, Math.round(this.gpsPos()?.velocidadeKmh ?? 0)));

  sugestaoDesvioVisivel = computed(() => {
    const sug = this.sugestaoDesvio();
    if (!sug?.maisVantajosa || this.desvioDispensado() || this.desvioAceitoAtivo()) return null;
    return sug;
  });

  paradaAtual = computed(() => {
    const d = this.dados();
    if (!d || d.progresso.indiceAtual === null) return null;
    return d.paradas[d.progresso.indiceAtual] ?? null;
  });

  distanciaMetrosAtual = computed(() => {
    const gp = this.gpsPos();
    const atual = this.paradaAtual();
    if (!gp || !atual) return null;
    return Math.round(distanciaMetros([gp.lat, gp.lng], [atual.latitude, atual.longitude]));
  });

  distanciaTexto = computed(() => {
    const m = this.distanciaMetrosAtual();
    if (m === null) return '';
    const kmViario = (m * 1.25) / 1000;
    const etaMin = Math.max(1, Math.round((kmViario / 28) * 60));
    if (m < 1000) return `${m} m · ${etaMin} min`;
    return `${kmViario.toFixed(1).replace('.', ',')} km · ${etaMin} min`;
  });

  proximoDoCliente = computed(() => {
    const m = this.distanciaMetrosAtual();
    const atual = this.paradaAtual();
    return m !== null && m <= 150 && atual?.statusExecucao === 'PENDENTE';
  });

  ngOnInit() {
    this.token = this.route.snapshot.paramMap.get('token') ?? '';
    this.modoDemo = this.route.snapshot.queryParamMap.get('demo') === '1';
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.aoMudarVisibilidade);
    }
    this.carregar();
  }

  ngOnDestroy() {
    this.pararGps();
    if (this.timerDemo) clearInterval(this.timerDemo);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.aoMudarVisibilidade);
    }
    if (this.timerImprevistos) clearInterval(this.timerImprevistos);
    if (this.timerToastTema) clearTimeout(this.timerToastTema);
    this.map?.remove();
    this.map = null;
  }

  private lerAutoCheckinSalvo(): boolean {
    try {
      const v = localStorage.getItem('opten.campo.autoCheckin');
      return v === null ? true : v === 'true';
    } catch {
      return true;
    }
  }

  alternarAutoCheckin() {
    const novo = !this.autoCheckinAtivo();
    this.autoCheckinAtivo.set(novo);
    try { localStorage.setItem('opten.campo.autoCheckin', String(novo)); } catch { /* ignore */ }
    this.notificarSucesso(novo ? 'Auto check-in GPS (≤ 80 m) ativado.' : 'Auto check-in GPS desligado.');
  }

  rotuloTipoVeiculo(t?: TipoVeiculo) {
    switch (t) {
      case 'MOTO': return 'Moto';
      case 'VAN': return 'Van';
      case 'CAMINHAO': return 'Caminhão';
      default: return 'Carro';
    }
  }

  registrarNavegacaoExterna(paradaIdx: number) {
    this.navegouExternoParaParada = paradaIdx;
  }

  private lerTemaSalvo(): EstiloMapaCampo {
    try {
      const salvo = localStorage.getItem('opten.campo.temaMapa');
      if (salvo === 'esmeralda' || salvo === 'midnight' || salvo === 'ruas') return salvo;
    } catch { /* ignore */ }
    if (typeof document !== 'undefined' && document.documentElement.classList.contains('dark')) {
      return 'midnight';
    }
    return 'esmeralda';
  }

  private chaveCache() {
    return `opten.campo.${this.token.slice(0, 12)}`;
  }

  rotuloTema(t: EstiloMapaCampo) {
    if (t === 'esmeralda') return 'Opt.en Esmeralda';
    if (t === 'midnight') return 'Opt.en Midnight';
    return 'Ruas Clássico';
  }

  definirTemaMapa(t: EstiloMapaCampo) {
    this.estiloMapa.set(t);
    try { localStorage.setItem('opten.campo.temaMapa', t); } catch { /* ignore */ }
    this.avisoTema.set(true);
    if (this.timerToastTema) clearTimeout(this.timerToastTema);
    this.timerToastTema = setTimeout(() => this.avisoTema.set(false), 1800);
    this.redesenharCamadaRota();
  }

  alternarTemaMapa() {
    const ordem: EstiloMapaCampo[] = ['esmeralda', 'midnight', 'ruas'];
    const prox = ordem[(ordem.indexOf(this.estiloMapa()) + 1) % ordem.length];
    this.definirTemaMapa(prox);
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
        if (this.modoDemo && r.dia.statusExecucao !== 'EM_ANDAMENTO') {
          r = { ...r, dia: { ...r.dia, statusExecucao: 'EM_ANDAMENTO' } };
        }
        this.dados.set(r);
        this.offlineAviso.set(false);
        this.carregando.set(false);
        try { localStorage.setItem(this.chaveCache(), JSON.stringify(r)); } catch { /* ignore */ }
        setTimeout(() => {
          this.montarMapa();
          if (!this.modoDemo) {
            this.iniciarGps();
          }
          this.carregarImprevistos();
          if (this.timerImprevistos) clearInterval(this.timerImprevistos);
          this.timerImprevistos = setInterval(() => this.carregarImprevistos(), 60_000);
        }, 60);
      },
      error: (e) => {
        try {
          const salvo = localStorage.getItem(this.chaveCache());
          if (salvo) {
            this.dados.set(JSON.parse(salvo));
            this.offlineAviso.set(true);
            this.carregando.set(false);
            setTimeout(() => {
              this.montarMapa();
              this.iniciarGps();
            }, 60);
            return;
          }
        } catch { /* ignore */ }
        this.erro.set(mensagemErro(e));
        this.carregando.set(false);
      },
    });
  }

  private processarLeituraGps(pos: GeolocationPosition) {
    const lat = pos.coords.latitude;
    const lng = pos.coords.longitude;
    const agora = Date.now();
    let heading = pos.coords.heading !== null && !Number.isNaN(pos.coords.heading) ? pos.coords.heading : null;
    let velocidadeKmh = pos.coords.speed !== null && !Number.isNaN(pos.coords.speed) && pos.coords.speed >= 0
      ? pos.coords.speed * 3.6
      : 0;

    if (this.ultimaPosGps) {
      const dist = distanciaMetros([this.ultimaPosGps.lat, this.ultimaPosGps.lng], [lat, lng]);
      const dtSeg = (agora - this.ultimaPosGps.ts) / 1000;
      if (heading === null && dist >= 4) {
        heading = anguloDirecaoGraus([this.ultimaPosGps.lat, this.ultimaPosGps.lng], [lat, lng]);
      }
      if (velocidadeKmh === 0 && dtSeg > 0.5 && dist >= 3) {
        velocidadeKmh = Math.min(140, (dist / dtSeg) * 3.6);
      }
    }

    this.ultimaPosGps = { lat, lng, ts: agora };
    this.gpsStatus.set('ativo');
    this.gpsPos.set({
      lat,
      lng,
      precisaoM: Math.round(pos.coords.accuracy || 15),
      heading,
      velocidadeKmh,
    });
    this.desenharMarcadorGps();

    if (this.modoTransito() && this.map) {
      this.centralizarEmTransito(lat, lng);
    } else if (this.seguindoGps() && this.map) {
      this.map.panTo([lat, lng], { animate: true });
    }

    this.avaliarAutoCheckin(lat, lng);
    this.enviarHeartbeatGps(lat, lng, Math.round(pos.coords.accuracy || 15));
  }

  private enviarHeartbeatGps(lat: number, lng: number, precisaoM: number) {
    if (this.modoDemo || !this.token) return;
    const d = this.dados();
    if (!d || d.dia.statusExecucao !== 'EM_ANDAMENTO') return;
    const agora = Date.now();
    if (agora - this.ultimoHeartbeatGpsMs < 12_000) return;
    this.ultimoHeartbeatGpsMs = agora;

    this.http.post<{ ok: boolean; autoCheckinParadaIdx: number | null; roteiro: DriverRoteiroResposta | null }>(
      `/api/v1/driver/${this.token}/localizacao`,
      { lat, lng, precisaoM },
    ).subscribe({
      next: (res) => {
        if (res.roteiro) {
          this.dados.set(res.roteiro);
          this.notificarSucesso('Chegada detectada automaticamente pelo GPS!');
          this.redesenharCamadaRota();
        }
      },
      error: () => { /* ignora falha transitória de rede */ },
    });
  }

  private iniciarGps() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      this.gpsStatus.set('indisponivel');
      return;
    }
    this.pararGps();
    this.gpsStatus.set('iniciando');
    this.watchId = navigator.geolocation.watchPosition(
      (pos) => this.processarLeituraGps(pos),
      (err) => {
        this.gpsStatus.set(err.code === err.PERMISSION_DENIED ? 'negado' : 'indisponivel');
        this.seguindoGps.set(false);
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 12000 },
    );
  }

  // Ao voltar do Waze / Google Maps para a aba do Opt.en, consulta o GPS na hora e faz auto check-in se já chegou!
  private verificarChegadaAoVoltar() {
    if (!this.autoCheckinAtivo() || typeof navigator === 'undefined' || !navigator.geolocation) return;
    const d = this.dados();
    const atual = this.paradaAtual();
    if (!d || d.dia.statusExecucao !== 'EM_ANDAMENTO' || !atual || atual.statusExecucao !== 'PENDENTE') return;

    navigator.geolocation.getCurrentPosition(
      (pos) => this.processarLeituraGps(pos),
      () => {},
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 6000 },
    );
  }

  private avaliarAutoCheckin(lat: number, lng: number) {
    if (this.modoDemo || !this.autoCheckinAtivo() || this.enviando()) return;
    const d = this.dados();
    const atual = this.paradaAtual();
    if (!d || d.dia.statusExecucao !== 'EM_ANDAMENTO' || !atual || atual.statusExecucao !== 'PENDENTE') return;
    if (this.paradaAutoCheckinDisparada === atual.indice) return;

    const dist = distanciaMetros([lat, lng], [atual.latitude, atual.longitude]);
    if (dist <= RAIO_GEOFENCE_CHEGADA_M) {
      this.paradaAutoCheckinDisparada = atual.indice;
      const veioExterno = this.navegouExternoParaParada === atual.indice;
      this.navegouExternoParaParada = null;
      this.fazerCheckin(atual, true, veioExterno);
    }
  }

  private centralizarEmTransito(lat: number, lng: number, zoomFixo?: number) {
    if (!this.map) return;
    const zoomAlvo = zoomFixo ?? Math.max(this.map.getZoom(), 17);
    // Posiciona o veículo no terço inferior da tela para dar mais visão da estrada à frente (estilo Google Maps/Waze)
    const pt = this.map.project([lat, lng], zoomAlvo);
    const deslocado = this.map.unproject([pt.x, pt.y - 75], zoomAlvo);
    this.map.setView(deslocado, zoomAlvo, { animate: true });
  }

  private iniciarSimulacaoDemo() {
    const coords = this.geomCache?.coordenadas ?? [];
    if (coords.length < 2 || !this.map) return;
    if (this.timerDemo) clearInterval(this.timerDemo);

    this.demoIndice = Math.max(1, Math.floor(coords.length * 0.14));
    this.modoTransito.set(true);
    this.seguindoGps.set(true);
    this.gpsStatus.set('ativo');

    const aplicarPasso = (animar: boolean) => {
      if (!this.map) return;
      const p0 = coords[this.demoIndice];
      const p1 = coords[Math.min(coords.length - 1, this.demoIndice + 3)];
      const heading = anguloDirecaoGraus(p0, p1);
      this.gpsPos.set({
        lat: p0[0],
        lng: p0[1],
        precisaoM: 8,
        heading,
        velocidadeKmh: 46,
      });
      this.desenharMarcadorGps();
      if (this.modoTransito()) {
        const zoomAlvo = 15;
        const pt = this.map.project([p0[0], p0[1]], zoomAlvo);
        const deslocado = this.map.unproject([pt.x, pt.y - 68], zoomAlvo);
        this.map.setView(deslocado, zoomAlvo, { animate: animar });
      }
    };

    aplicarPasso(false);
    setTimeout(() => {
      this.map?.invalidateSize();
      aplicarPasso(false);
    }, 220);

    const passo = Math.max(1, Math.floor(coords.length / 45));
    this.timerDemo = setInterval(() => {
      this.demoIndice = (this.demoIndice + passo) % Math.max(2, coords.length - 4);
      aplicarPasso(true);
    }, 1500);
  }

  alternarModoTransito() {
    if (this.modoTransito()) {
      this.sairModoTransito();
      return;
    }
    this.modoTransito.set(true);
    this.seguindoGps.set(true);
    const gp = this.gpsPos();
    const dep = this.dados()?.rota.deposito;
    const alvo = gp
      ? { lat: gp.lat, lng: gp.lng }
      : (this.paradaAtual()
        ? { lat: this.paradaAtual()!.latitude, lng: this.paradaAtual()!.longitude }
        : (dep ? { lat: dep.latitude, lng: dep.longitude } : null));
    if (alvo && this.map) {
      this.centralizarEmTransito(alvo.lat, alvo.lng);
    }
    if (!gp) this.iniciarGps();
    this.desenharMarcadorGps();
  }

  sairModoTransito() {
    this.modoTransito.set(false);
    this.seguindoGps.set(false);
    setTimeout(() => this.map?.invalidateSize(), 200);
  }

  private pararGps() {
    if (this.watchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
  }

  acionarGps() {
    const gp = this.gpsPos();
    if (gp && this.map) {
      this.seguindoGps.set(true);
      this.map.setView([gp.lat, gp.lng], Math.max(this.map.getZoom(), 16), { animate: true });
      return;
    }
    this.seguindoGps.set(true);
    this.iniciarGps();
  }

  enquadrarRota() {
    this.modoTransito.set(false);
    this.seguindoGps.set(false);
    if (!this.map) return;
    const pts = [...this.ultimosBounds];
    const gp = this.gpsPos();
    if (gp) pts.push([gp.lat, gp.lng]);
    if (pts.length >= 2) {
      this.map.fitBounds(pts, { paddingTopLeft: [32, 92], paddingBottomRight: [64, 240], maxZoom: 15 });
    } else if (pts.length === 1) {
      this.map.setView(pts[0], 15);
    }
  }

  focarParada(p: DriverParada) {
    this.filaAberta.set(false);
    this.seguindoGps.set(false);
    this.map?.setView([p.latitude, p.longitude], 16, { animate: true });
  }

  private desenharMarcadorGps() {
    this.camadaGps.clearLayers();
    const gp = this.gpsPos();
    if (!gp || !this.map) return;

    const d = this.dados();
    const corMarca = d?.empresa.corPrimaria || '#10b981';
    const corSec = d?.empresa.corSecundaria || '#047857';
    const tipoVeiculo = d?.dia.tipoVeiculo ?? 'CARRO';

    // Calcula direção padrão olhando para a parada atual caso o veículo esteja parado (heading === null)
    let rot = gp.heading ?? 0;
    const atual = this.paradaAtual();
    if (gp.heading === null && atual) {
      rot = anguloDirecaoGraus([gp.lat, gp.lng], [atual.latitude, atual.longitude]);
    }

    L.circle([gp.lat, gp.lng], {
      radius: Math.min(Math.max(gp.precisaoM, 14), 160),
      color: corMarca,
      weight: 1.2,
      opacity: 0.35,
      fillColor: corMarca,
      fillOpacity: 0.12,
      interactive: false,
    }).addTo(this.camadaGps);

    const iconeVeiculo = L.divIcon({
      className: '',
      iconSize: [56, 56],
      iconAnchor: [28, 28],
      html: `<div style="position:relative;width:56px;height:56px;display:flex;align-items:center;justify-content:center">
        <div class="opten-pulse-ring" style="position:absolute;inset:8px;border-radius:9999px;background:${corMarca};opacity:.35"></div>
        <div style="position:relative;width:56px;height:56px;display:flex;align-items:center;justify-content:center;transform:rotate(${rot.toFixed(1)}deg);transition:transform .35s linear">
          ${svgVeiculoTopDown(tipoVeiculo, corMarca, corSec)}
        </div>
      </div>`,
    });

    L.marker([gp.lat, gp.lng], { icon: iconeVeiculo, zIndexOffset: 950, interactive: false }).addTo(this.camadaGps);
  }

  private montarMapa() {
    const d = this.dados();
    const el = this.mapaCampoEl?.nativeElement;
    if (!d || !el) return;

    if (!this.map) {
      const dep = d.rota.deposito;
      this.map = L.map(el, {
        center: dep ? [dep.latitude, dep.longitude] : [-5.8434, -35.1994],
        zoom: 14,
        zoomControl: false,
      });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OSM · Opt.en Fleet',
        maxZoom: 19,
      }).addTo(this.map);
      this.camadaRota.addTo(this.map);
      this.camadaImprevistos.addTo(this.map);
      this.camadaGps.addTo(this.map);
      this.map.on('dragstart', () => {
        this.seguindoGps.set(false);
        if (this.modoTransito()) this.modoTransito.set(false);
      });
    }

    this.redesenharCamadaRota();

    if (!this.geomCache) {
      this.http.get<GeometriaCampo>(`/api/v1/driver/${this.token}/geometria`).subscribe({
        next: (g) => {
          this.geomCache = g;
          this.redesenharCamadaRota();
          if (this.modoDemo) {
            this.iniciarSimulacaoDemo();
          }
        },
        error: () => {},
      });
    } else if (this.modoDemo) {
      this.iniciarSimulacaoDemo();
    }

    setTimeout(() => {
      this.map?.invalidateSize();
      if (!this.modoDemo) {
        this.enquadrarRota();
      }
    }, 120);
  }

  private redesenharCamadaRota() {
    const d = this.dados();
    if (!d || !this.map) return;

    this.camadaRota.clearLayers();
    const bounds: [number, number][] = [];
    const dep = d.rota.deposito;
    const corMarca = d.empresa.corPrimaria || '#10b981';

    // Polilinha real das ruas + preview/ativação de desvio mais rápido + setas direcionais
    const desvioAceito = this.desvioAceitoAtivo();
    const desvioPreview = this.sugestaoDesvioVisivel();
    const coordsBase = this.geomCache?.coordenadas ?? [];
    const viariaRealBase = this.geomCache?.fonte === 'osrm' || this.geomCache?.fonte === 'here';
    const corCasing = this.ehMidnight() ? '#042f2e' : '#ffffff';
    const corLinha = this.ehMidnight() && corMarca.toLowerCase() === '#10b981' ? '#34d399' : corMarca;

    const desenharViaPrincipal = (coords: [number, number][], cor: string, viariaReal: boolean) => {
      if (coords.length < 2) return;
      if (viariaReal) {
        L.polyline(coords, { color: corCasing, weight: 9.5, opacity: 0.92, lineJoin: 'round', lineCap: 'round' }).addTo(this.camadaRota);
      }
      L.polyline(coords, {
        color: cor,
        weight: viariaReal ? 5.5 : 3.5,
        opacity: 0.96,
        dashArray: viariaReal ? undefined : '8, 8',
        lineJoin: 'round',
        lineCap: 'round',
      }).addTo(this.camadaRota);

      if (viariaReal) {
        for (const seta of calcularSetasVia(coords)) {
          const icSeta = L.divIcon({
            className: '',
            iconSize: [18, 18],
            iconAnchor: [9, 9],
            html: `<div style="width:18px;height:18px;border-radius:9999px;background:${cor};border:2px solid #fff;box-shadow:0 2px 5px rgba(15,23,42,.3);display:flex;align-items:center;justify-content:center;transform:rotate(${seta.angulo.toFixed(1)}deg)">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 15 12 8 18 15"/></svg>
            </div>`,
          });
          L.marker(seta.pos, { icon: icSeta, interactive: false, zIndexOffset: 100 }).addTo(this.camadaRota);
        }
      }
    };

    if (desvioAceito?.coordenadas?.length) {
      if (coordsBase.length >= 2) {
        L.polyline(coordsBase, { color: '#94a3b8', weight: 3.5, opacity: 0.45, dashArray: '6, 8' }).addTo(this.camadaRota);
      }
      desenharViaPrincipal(desvioAceito.coordenadas, '#10b981', true);
    } else if (desvioPreview?.coordenadas?.length) {
      // Modo comparação estilo Waze: rota afetada em âmbar tracejado + rota alternativa mais rápida em verde neon!
      if (coordsBase.length >= 2) {
        L.polyline(coordsBase, { color: '#f59e0b', weight: 4.5, opacity: 0.8, dashArray: '7, 7' }).addTo(this.camadaRota);
      }
      desenharViaPrincipal(desvioPreview.coordenadas, '#10b981', true);
    } else if (coordsBase.length >= 2) {
      desenharViaPrincipal(coordsBase, corLinha, viariaRealBase);
    }

    // Pino Base
    if (dep && Number.isFinite(dep.latitude) && Number.isFinite(dep.longitude)) {
      bounds.push([dep.latitude, dep.longitude]);
      const icDep = L.divIcon({
        className: '',
        iconSize: [38, 46],
        iconAnchor: [19, 19],
        html: `<div style="display:flex;flex-direction:column;align-items:center">
          <div style="width:34px;height:34px;border-radius:11px;background:${corMarca};border:3px solid #fff;box-shadow:0 5px 14px rgba(15,23,42,.32);display:flex;align-items:center;justify-content:center">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18M5 21V7l8-4v18M19 21V11l-6-4"/></svg>
          </div>
          <span style="margin-top:2px;padding:1px 5px;border-radius:9999px;background:#0f172a;color:#fff;font-size:8px;font-weight:900;letter-spacing:.08em">BASE</span>
        </div>`,
      });
      L.marker([dep.latitude, dep.longitude], { icon: icDep, zIndexOffset: 500 }).addTo(this.camadaRota);
    }

    // Pinos das Paradas
    d.paradas.forEach((p) => {
      bounds.push([p.latitude, p.longitude]);
      const atual = p.indice === d.progresso.indiceAtual;
      const concluida = p.statusExecucao === 'CONCLUIDA';
      const falhou = p.statusExecucao === 'NAO_ATENDIDA';
      const cor = concluida ? '#059669' : falhou ? '#dc2626' : p.corServico;
      const tam = atual ? 34 : 28;
      const pulso = atual
        ? `<div class="opten-pulse-ring" style="position:absolute;top:0;left:0;width:${tam}px;height:${tam}px;border-radius:9999px;background:${cor}"></div>`
        : '';
      const selo = concluida
        ? `<span style="position:absolute;top:-4px;right:-4px;width:13px;height:13px;border-radius:9999px;background:#10b981;border:2px solid #fff;display:flex;align-items:center;justify-content:center"><svg width="7" height="7" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="4"><polyline points="20 6 9 17 4 12"/></svg></span>`
        : falhou
          ? `<span style="position:absolute;top:-4px;right:-4px;width:13px;height:13px;border-radius:9999px;background:#ef4444;border:2px solid #fff;display:flex;align-items:center;justify-content:center"><svg width="7" height="7" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="4"><path d="M18 6 6 18M6 6l12 12"/></svg></span>`
          : '';

      const icone = L.divIcon({
        className: '',
        iconSize: [tam, tam + 7],
        iconAnchor: [tam / 2, tam + 5],
        popupAnchor: [0, -(tam + 4)],
        html: `<div style="position:relative;display:flex;flex-direction:column;align-items:center">
          ${pulso}
          <div style="position:relative;width:${tam}px;height:${tam}px;border-radius:9999px;background:${cor};border:3px solid #fff;box-shadow:0 4px 12px rgba(15,23,42,.32);color:#fff;font-weight:900;font-size:${atual ? 13 : 11}px;display:flex;align-items:center;justify-content:center">${p.indice + 1}${selo}</div>
          <div style="width:0;height:0;margin-top:-2px;border-left:5px solid transparent;border-right:5px solid transparent;border-top:7px solid #fff"></div>
        </div>`,
      });

      L.marker([p.latitude, p.longitude], { icon: icone, zIndexOffset: atual ? 450 : 250 + p.indice })
        .bindPopup(
          `<div style="font-family:Inter,system-ui,sans-serif;min-width:190px;border-left:3px solid ${cor};padding-left:8px">
            <div style="font-size:10px;font-weight:900;color:${cor};text-transform:uppercase">Parada #${p.indice + 1} · ${escaparHtml(p.tipoServico)}</div>
            <div style="font-size:13px;font-weight:800;color:#0f172a;margin:2px 0">${escaparHtml(p.nome)}</div>
            <div style="font-size:11px;color:#475569">${escaparHtml(p.chegada)}–${escaparHtml(p.saida)}</div>
            <div style="display:flex;gap:10px;margin-top:6px;padding-top:6px;border-top:1px solid #f1f5f9">
              <a href="${p.links.waze}" target="_blank" rel="noopener noreferrer" style="font-size:11px;font-weight:800;color:#0891b2;text-decoration:none">Waze</a>
              <a href="${p.links.googleMaps}" target="_blank" rel="noopener noreferrer" style="font-size:11px;font-weight:800;color:#2563eb;text-decoration:none">Maps</a>
              <a href="${p.links.appleMaps}" target="_blank" rel="noopener noreferrer" style="font-size:11px;font-weight:800;color:#475569;text-decoration:none">Apple</a>
            </div>
          </div>`,
        )
        .addTo(this.camadaRota);
    });

    this.ultimosBounds = bounds;
  }

  private notificarSucesso(msg: string) {
    this.sucesso.set(msg);
    setTimeout(() => {
      if (this.sucesso() === msg) this.sucesso.set('');
    }, 3500);
  }

  private aplicarAnaliseImprevistos(res: AnaliseImprevistosResposta) {
    this.imprevistosAtivos.set(res.imprevistosAtivos ?? []);
    this.imprevistosNoCaminho.set(res.imprevistosNoCaminho ?? []);
    if (res.sugestao?.maisVantajosa) {
      this.sugestaoDesvio.set(res.sugestao);
      this.desvioDispensado.set(false);
    } else {
      this.sugestaoDesvio.set(null);
    }
    this.desenharImprevistosNoMapa();
    this.redesenharCamadaRota();
  }

  carregarImprevistos() {
    this.http.get<AnaliseImprevistosResposta>(`/api/v1/driver/${this.token}/imprevistos`).subscribe({
      next: (res) => this.aplicarAnaliseImprevistos(res),
      error: () => {},
    });
  }

  private desenharImprevistosNoMapa() {
    this.camadaImprevistos.clearLayers();
    if (!this.map) return;

    for (const imp of this.imprevistosAtivos()) {
      const critico = imp.severidade === 'CRITICA' || imp.tipo === 'ACIDENTE';
      const cor = critico ? '#dc2626' : '#f59e0b';
      const icone = L.divIcon({
        className: '',
        iconSize: [32, 32],
        iconAnchor: [16, 16],
        popupAnchor: [0, -16],
        html: `<div style="position:relative;width:32px;height:32px;display:flex;align-items:center;justify-content:center">
          <div class="opten-pulse-ring" style="position:absolute;inset:0;border-radius:9999px;background:${cor}"></div>
          <div style="position:relative;width:28px;height:28px;border-radius:10px;transform:rotate(45deg);background:${cor};border:2.5px solid #fff;box-shadow:0 4px 12px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" style="transform:rotate(-45deg)"><path d="M12 8v5m0 3.5h.01"/></svg>
          </div>
        </div>`,
      });

      L.marker([imp.latitude, imp.longitude], { icon: icone, zIndexOffset: 750 })
        .bindPopup(
          `<div style="font-family:Inter,system-ui,sans-serif;min-width:190px;border-left:3px solid ${cor};padding-left:8px">
            <div style="font-size:10px;font-weight:900;color:${cor};text-transform:uppercase">${escaparHtml(imp.rotulo)} · +${imp.atrasoEstimadoMin} min</div>
            ${imp.descricao ? `<div style="font-size:12px;font-weight:700;color:#0f172a;margin:3px 0">${escaparHtml(imp.descricao)}</div>` : ''}
            <div style="font-size:10px;color:#64748b">Reportado por: ${escaparHtml(imp.reportadoPorNome)}</div>
          </div>`,
        )
        .addTo(this.camadaImprevistos);
    }
  }

  abrirModalImprevisto() {
    this.tipoImprevistoSelecionado = 'OBRA';
    this.localImprevisto = 'trajeto';
    this.descricaoImprevisto = '';
    this.modalImprevistoAberto.set(true);
  }

  enviarImprevisto() {
    this.enviandoImprevisto.set(true);
    this.erro.set('');
    const gp = this.gpsPos();
    const payload: Record<string, unknown> = {
      tipo: this.tipoImprevistoSelecionado,
      descricao: this.descricaoImprevisto.trim(),
    };
    if (this.localImprevisto === 'gps' && gp) {
      payload['latitude'] = gp.lat;
      payload['longitude'] = gp.lng;
    }

    this.http.post<AnaliseImprevistosResposta>(`/api/v1/driver/${this.token}/imprevistos`, payload).subscribe({
      next: (res) => {
        this.enviandoImprevisto.set(false);
        this.modalImprevistoAberto.set(false);
        this.desvioAceitoAtivo.set(null);
        this.aplicarAnaliseImprevistos(res);
        if (res.sugestao?.maisVantajosa) {
          this.notificarSucesso(`Imprevisto marcado! Rota alternativa -${res.sugestao.economiaMin} min disponível.`);
        } else {
          this.notificarSucesso('Imprevisto sinalizado no mapa. Rota atual segue sendo a mais rápida.');
        }
      },
      error: (e) => {
        this.enviandoImprevisto.set(false);
        this.erro.set(mensagemErro(e));
      },
    });
  }

  verificarRotaMaisRapida() {
    this.recalculando.set(true);
    this.erro.set('');
    const gp = this.gpsPos();
    this.http.post<AnaliseImprevistosResposta>(`/api/v1/driver/${this.token}/recalcular`, gp ? { gpsLat: gp.lat, gpsLng: gp.lng } : {}).subscribe({
      next: (res) => {
        this.recalculando.set(false);
        this.filaAberta.set(false);
        this.aplicarAnaliseImprevistos(res);
        if (!res.sugestao?.maisVantajosa) {
          this.notificarSucesso('Sua rota atual já é a mais rápida no momento.');
        }
      },
      error: (e) => {
        this.recalculando.set(false);
        this.erro.set(mensagemErro(e));
      },
    });
  }

  aceitarDesvio(sug: SugestaoDesvio) {
    this.desvioAceitoAtivo.set(sug);
    this.desvioDispensado.set(false);
    this.notificarSucesso(`Desvio ativado (-${sug.economiaMin} min)!`);
    this.redesenharCamadaRota();
  }

  dispensarDesvio() {
    this.desvioDispensado.set(true);
    this.redesenharCamadaRota();
  }

  voltarRotaOriginal() {
    this.desvioAceitoAtivo.set(null);
    this.desvioDispensado.set(true);
    this.redesenharCamadaRota();
  }

  iniciarRota() {
    this.enviando.set(true);
    this.erro.set('');
    this.http.post<DriverRoteiroResposta>(`/api/v1/driver/${this.token}/iniciar`, {}).subscribe({
      next: (r) => {
        this.dados.set(r);
        this.enviando.set(false);
        this.notificarSucesso('Rota iniciada! Modo Em Trânsito ativado.');
        this.redesenharCamadaRota();
        if (!this.modoTransito()) this.alternarModoTransito();
      },
      error: (e) => { this.erro.set(mensagemErro(e)); this.enviando.set(false); },
    });
  }

  fazerCheckin(p: DriverParada, automatico = false, veioDeAppExterno = false) {
    this.enviando.set(true);
    this.erro.set('');
    this.http.post<DriverRoteiroResposta>(`/api/v1/driver/${this.token}/paradas/${p.indice}/checkin`, {}).subscribe({
      next: (r) => {
        this.dados.set(r);
        this.enviando.set(false);
        if (automatico) {
          this.notificarSucesso(
            veioDeAppExterno
              ? `Chegada detectada no retorno do GPS! Check-in automático em ${p.nome}.`
              : `Chegada detectada (≤ 80 m)! Check-in automático em ${p.nome}.`,
          );
        } else {
          this.notificarSucesso(`Check-in em ${p.nome}`);
        }
        this.redesenharCamadaRota();
      },
      error: (e) => {
        if (automatico) this.paradaAutoCheckinDisparada = null;
        this.erro.set(mensagemErro(e));
        this.enviando.set(false);
      },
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
        this.notificarSucesso(mc.status === 'CONCLUIDA' ? `Parada #${mc.parada.indice + 1} concluída!` : `Ocorrência registrada.`);
        this.redesenharCamadaRota();
      },
      error: (e) => { this.erro.set(mensagemErro(e)); this.enviando.set(false); },
    });
  }

  estenderPrevisao(p: DriverParada, minutos: number) {
    if (this.modoDemo || !this.token) return;
    this.enviando.set(true);
    this.http.post<{ previsaoTerminoEm: string; roteiro: DriverRoteiroResposta }>(
      `/api/v1/driver/${this.token}/paradas/${p.indice}/estender-previsao`,
      { minutos },
    ).subscribe({
      next: (res) => {
        this.dados.set(res.roteiro);
        this.enviando.set(false);
        this.notificarSucesso(`Previsão de término estendida em +${minutos} min!`);
      },
      error: (e) => { this.erro.set(mensagemErro(e)); this.enviando.set(false); },
    });
  }

  enviarLinkCliente(p: DriverParada) {
    if (this.modoDemo || !this.token) return;
    this.enviando.set(true);
    this.http.post<{ urlAcompanhamento: string; urlWhatsApp: string }>(
      `/api/v1/driver/${this.token}/paradas/${p.indice}/link-cliente`,
      {},
    ).subscribe({
      next: (res) => {
        this.enviando.set(false);
        navigator.clipboard?.writeText(res.urlAcompanhamento).catch(() => {});
        this.notificarSucesso(`Link copiado para ${p.nome}! Abrindo WhatsApp…`);
        window.open(res.urlWhatsApp, '_blank', 'noopener,noreferrer');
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
        this.notificarSucesso('Rota encerrada e jornada registrada!');
        this.redesenharCamadaRota();
      },
      error: (e) => { this.erro.set(mensagemErro(e)); this.enviando.set(false); },
    });
  }
}
