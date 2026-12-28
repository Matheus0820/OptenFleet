import { DecimalPipe } from '@angular/common';
import { Component, computed, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

interface TourItem {
  id: 'dashboard' | 'campo' | 'rotas';
  aba: string;
  titulo: string;
  desc: string;
  img: string;
  pontos: string[];
}

const TOUR_ITENS: TourItem[] = [
  {
    id: 'dashboard',
    aba: '1. Painel Executivo',
    titulo: 'Painel Executivo Completo em Tempo Real',
    desc: 'Acompanhe quanto sua empresa economiza todo mês, o desempenho das equipes em campo e a composição da frota em uma única tela clara — sem planilhas manuais.',
    img: 'preview-dashboard.png',
    pontos: [
      'Visão imediata de economia mensal e emissões evitadas',
      'Acompanhamento ao vivo das visitas concluídas e em andamento',
      'Personalizado com a logo e as cores da sua empresa',
    ],
  },
  {
    id: 'campo',
    aba: '2. Modo Campo 3D',
    titulo: 'Roteiro Inteligente no Celular do Técnico',
    desc: 'Envie o roteiro do dia pelo WhatsApp em 1 clique. O motorista abre direto no navegador — sem precisar baixar aplicativo — com GPS, alertas de via e integração Waze/Maps.',
    img: 'preview-campo.png',
    pontos: [
      'Navegação em tela cheia com desvios inteligentes de trânsito',
      'Check-in automático ao chegar no endereço do cliente',
      'Registro imediato de conclusão ou motivo de ocorrência',
    ],
  },
  {
    id: 'rotas',
    aba: '3. Rotas Inteligentes & Mapa',
    titulo: 'Planejamento Multi-Dia no Mapa Interativo',
    desc: 'Distribua atendimentos da semana inteira em segundos, visualizando cada dia em cores distintas no mapa viário real — com custo total, jornada da equipe e economia já calculados.',
    img: 'preview-rotas.png',
    pontos: [
      'Traçado real pelas ruas com previsão de tempo, distância e custo',
      'Priorização automática de veículos elétricos e menor gasto por km',
      'Exportação em 1 clique para Google Maps, Waze ou link do motorista',
    ],
  },
];

const FAQS = [
  {
    p: 'Preciso instalar rastreador ou algum aparelho nos veículos?',
    r: 'Não! O Opt.en Fleet funciona 100% na nuvem usando o próprio celular da equipe em campo. Você começa a operar em minutos, sem custo de hardware ou instalação.',
  },
  {
    p: 'Meus técnicos e motoristas precisam baixar algum aplicativo?',
    r: 'Não. Você gera o link do roteiro do dia e envia pelo WhatsApp. O técnico abre direto no navegador do celular e já navega pelo Google Maps ou Waze.',
  },
  {
    p: 'Funciona para frota mista (carros, motos, vans, elétricos e combustão)?',
    r: 'Sim! O sistema compara automaticamente o custo por km de gasolina, etanol, diesel e energia elétrica da sua região, priorizando sempre o menor custo operacional.',
  },
  {
    p: 'Preciso cadastrar cartão de crédito para testar?',
    r: 'Não. Ao criar sua conta você recebe 14 dias de teste gratuito (Trial) sem cartão de crédito para cadastrar sua operação, gerar rotas reais e escolher o plano ideal.',
  },
  {
    p: 'Posso usar a logo e as cores da minha própria empresa?',
    r: 'Sim! Você personaliza o painel e os relatórios em PDF e Excel com a marca e as cores da sua empresa, entregando uma apresentação profissional para seus clientes.',
  },
];

@Component({
  selector: 'app-landing',
  imports: [RouterLink, DecimalPipe],
  styles: [`
    @keyframes optenFloat {
      0%, 100% { transform: translateY(0px); }
      50% { transform: translateY(-5px); }
    }
    .opten-float { animation: optenFloat 4.2s ease-in-out infinite; }
    .opten-float-delay { animation: optenFloat 4.8s ease-in-out 0.9s infinite; }
    @media (prefers-reduced-motion: reduce) {
      .opten-float, .opten-float-delay { animation: none !important; }
    }
  `],
  template: `
    <div class="min-h-screen bg-white text-slate-900">
      <!-- NAVBAR FIXA DE CONVERSÃO -->
      <header class="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-sm">
        <div class="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <a routerLink="/" class="flex items-center gap-2.5">
            <img src="logo.png" alt="Opt.en Solution" class="h-9 w-9 rounded-xl border border-slate-200/80 bg-slate-50 object-contain p-1" />
            <div>
              <span class="block text-sm font-extrabold leading-none text-slate-900">
                Opt.en <span class="font-medium text-emerald-600">Fleet</span>
              </span>
              <span class="mt-0.5 block text-[10px] font-semibold text-slate-400">por Opt.en Solution</span>
            </div>
          </a>

          <nav class="hidden items-center gap-6 text-xs font-semibold text-slate-600 lg:flex" aria-label="Navegação da página">
            <a href="#antes-depois" class="transition-colors hover:text-emerald-700">Benefícios</a>
            <a href="#tour" class="transition-colors hover:text-emerald-700">Por dentro</a>
            <a href="#calculadora" class="transition-colors hover:text-emerald-700">Calculadora</a>
            <a href="#planos" class="transition-colors hover:text-emerald-700">Planos</a>
            <a href="#faq" class="transition-colors hover:text-emerald-700">Dúvidas</a>
          </nav>

          <div class="flex items-center gap-2">
            <a routerLink="/login" class="rounded-xl px-3.5 py-2 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-100">
              Entrar
            </a>
            <a routerLink="/cadastro" class="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-emerald-700">
              <span>Começar Grátis</span>
              <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14m-7-7 7 7-7 7"/></svg>
            </a>
          </div>
        </div>
      </header>

      <!-- HERO DE ALTO IMPACTO COMERCIAL + PRINT REAL DO SISTEMA -->
      <section class="border-b border-slate-100 bg-gradient-to-b from-[#f2fbf6] via-white to-white">
        <div class="mx-auto grid max-w-6xl grid-cols-12 items-center gap-8 px-4 py-12 sm:px-6 lg:gap-12 lg:py-20">
          <div class="col-span-12 space-y-5 lg:col-span-6">
            <div class="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1 text-xs font-bold text-emerald-800">
              <svg class="h-3.5 w-3.5 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8Z"/></svg>
              <span>Gestão de Frotas, Rotas e Equipes de Campo</span>
            </div>

            <h1 class="text-3xl font-extrabold leading-[1.08] tracking-tight text-slate-950 sm:text-4xl lg:text-[44px]">
              Reduza até <span class="text-emerald-600">30% o custo</span> da sua frota e atenda mais clientes todos os dias.
            </h1>

            <p class="text-sm leading-relaxed text-slate-600 sm:text-base">
              Chega de montar rotas no achismo, gastar combustível à toa e perder tempo no WhatsApp. Planeje a semana inteira da sua equipe em <strong class="text-slate-900">2 minutos</strong> e acompanhe cada visita ao vivo.
            </p>

            <div class="flex flex-wrap gap-3 pt-1">
              <a routerLink="/cadastro"
                 class="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-3.5 text-sm font-bold text-white shadow-md transition-colors hover:bg-emerald-700">
                <span>Começar Grátis Agora</span>
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14m-7-7 7 7-7 7"/></svg>
              </a>
              <a href="#calculadora"
                 class="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3.5 text-sm font-bold text-slate-800 transition-colors hover:bg-slate-50">
                <svg class="h-4 w-4 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-5 5"/></svg>
                <span>Simular Economia</span>
              </a>
            </div>

            <div class="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-xs font-medium text-slate-600">
              <span class="inline-flex items-center gap-1.5">
                <svg class="h-4 w-4 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
                Sem cartão de crédito
              </span>
              <span class="inline-flex items-center gap-1.5">
                <svg class="h-4 w-4 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
                Sem instalar rastreador
              </span>
              <span class="inline-flex items-center gap-1.5">
                <svg class="h-4 w-4 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
                Pronto em 2 minutos
              </span>
            </div>
          </div>

          <!-- Print Real do Dashboard com Cards Flutuantes -->
          <div class="relative col-span-12 lg:col-span-6">
            <div class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
              <div class="flex items-center gap-1.5 border-b border-slate-100 bg-slate-50 px-3.5 py-2">
                <span class="h-2.5 w-2.5 rounded-full bg-slate-300"></span>
                <span class="h-2.5 w-2.5 rounded-full bg-slate-300"></span>
                <span class="h-2.5 w-2.5 rounded-full bg-slate-300"></span>
                <span class="ml-2 text-[10px] font-semibold text-slate-400">Opt.en Fleet · Painel ao Vivo</span>
              </div>
              <img src="preview-dashboard.png" alt="Painel executivo real do Opt.en Fleet" class="block h-auto w-full" />
            </div>

            <div class="opten-float absolute -bottom-4 -left-4 hidden items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-xl sm:flex">
              <div class="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-5 5"/></svg>
              </div>
              <div>
                <p class="text-[10px] font-semibold text-slate-500">Economia média mensal</p>
                <p class="text-sm font-extrabold text-slate-900 tabular-nums">R$ 4.850 / mês</p>
              </div>
            </div>

            <div class="opten-float-delay absolute -right-3 -top-4 hidden items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-xl sm:flex">
              <div class="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>
              </div>
              <div>
                <p class="text-[10px] font-semibold text-slate-500">Roteiro no celular</p>
                <p class="text-xs font-extrabold text-emerald-700">Check-in automático</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- FAIXA DE IMPACTO -->
      <section class="bg-slate-900 text-white">
        <div class="mx-auto grid max-w-6xl grid-cols-2 gap-6 px-4 py-9 text-center sm:px-6 lg:grid-cols-4">
          <div><p class="text-2xl font-extrabold text-emerald-400 tabular-nums sm:text-3xl">-30%</p><p class="mt-1 text-xs text-slate-300">em gastos de combustível</p></div>
          <div><p class="text-2xl font-extrabold text-white tabular-nums sm:text-3xl">+35%</p><p class="mt-1 text-xs text-slate-300">mais atendimentos por dia</p></div>
          <div><p class="text-2xl font-extrabold text-emerald-400 tabular-nums sm:text-3xl">2 min</p><p class="mt-1 text-xs text-slate-300">para montar as rotas da semana</p></div>
          <div><p class="text-2xl font-extrabold text-white tabular-nums sm:text-3xl">R$ 0</p><p class="mt-1 text-xs text-slate-300">em rastreador ou hardware</p></div>
        </div>
      </section>

      <!-- ANTES VS DEPOIS -->
      <section id="antes-depois" class="bg-white py-16">
        <div class="mx-auto max-w-6xl px-4 sm:px-6">
          <div class="mx-auto mb-10 max-w-2xl text-center">
            <span class="text-xs font-bold uppercase tracking-wider text-emerald-600">Por que migrar hoje</span>
            <h2 class="mt-1 text-2xl font-extrabold text-slate-950 sm:text-3xl">O que muda na sua empresa já na primeira semana</h2>
          </div>

          <div class="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div class="space-y-4 rounded-2xl border border-red-100 bg-red-50/40 p-6 sm:p-7">
              <h3 class="text-sm font-extrabold text-red-700">Sem o Opt.en Fleet (Hoje)</h3>
              <ul class="space-y-3 text-xs text-slate-700 sm:text-sm">
                <li class="flex items-start gap-2.5">
                  <svg class="mt-0.5 h-4 w-4 shrink-0 text-red-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
                  <span>Horas perdidas montando rotas manualmente em planilhas e mapas soltos.</span>
                </li>
                <li class="flex items-start gap-2.5">
                  <svg class="mt-0.5 h-4 w-4 shrink-0 text-red-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
                  <span>Veículos cruzando a cidade inteira e queimando combustível à toa.</span>
                </li>
                <li class="flex items-start gap-2.5">
                  <svg class="mt-0.5 h-4 w-4 shrink-0 text-red-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
                  <span>Precisar ligar ou mandar mensagem para saber se o técnico chegou no cliente.</span>
                </li>
                <li class="flex items-start gap-2.5">
                  <svg class="mt-0.5 h-4 w-4 shrink-0 text-red-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
                  <span>Falta de relatórios claros para provar economia e produtividade.</span>
                </li>
              </ul>
            </div>

            <div class="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-6 sm:p-7">
              <h3 class="text-sm font-extrabold text-emerald-800">Com o Opt.en Fleet</h3>
              <ul class="space-y-3 text-xs text-slate-800 sm:text-sm">
                <li class="flex items-start gap-2.5">
                  <svg class="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
                  <span>Rotas otimizadas em 1 clique, respeitando horários, carga e equipe ideal.</span>
                </li>
                <li class="flex items-start gap-2.5">
                  <svg class="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
                  <span>Escolha automática do veículo mais econômico (priorizando elétricos).</span>
                </li>
                <li class="flex items-start gap-2.5">
                  <svg class="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
                  <span>Acompanhamento em tempo real pelo navegador do técnico, sem baixar app.</span>
                </li>
                <li class="flex items-start gap-2.5">
                  <svg class="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
                  <span>Relatórios prontos em PDF e Excel com a logo e as cores da sua empresa.</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <!-- TOUR INTERATIVO COM PRINTS REAIS DO SISTEMA -->
      <section id="tour" class="border-y border-slate-200/80 bg-[#f8fafc] py-16">
        <div class="mx-auto max-w-6xl px-4 sm:px-6">
          <div class="mx-auto mb-8 max-w-2xl text-center">
            <span class="text-xs font-bold uppercase tracking-wider text-emerald-600">Sistema por dentro</span>
            <h2 class="mt-1 text-2xl font-extrabold text-slate-950 sm:text-3xl">Veja exatamente como sua equipe vai operar</h2>
          </div>

          <div class="mb-9 flex flex-wrap justify-center gap-2">
            @for (t of tourItens; track t.id) {
              <button type="button" (click)="tourAtivo.set(t.id)"
                      class="inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold transition-colors"
                      [class]="tourAtivo() === t.id
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'">
                @if (t.id === 'dashboard') {
                  <svg class="h-4 w-4" [class]="tourAtivo() === t.id ? 'text-emerald-400' : 'text-emerald-600'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-5 5"/></svg>
                } @else if (t.id === 'campo') {
                  <svg class="h-4 w-4" [class]="tourAtivo() === t.id ? 'text-emerald-400' : 'text-emerald-600'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="2"/><path d="M12 18h.01"/></svg>
                } @else {
                  <svg class="h-4 w-4" [class]="tourAtivo() === t.id ? 'text-emerald-400' : 'text-emerald-600'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>
                }
                <span>{{ t.aba }}</span>
              </button>
            }
          </div>

          @if (tourSelecionado(); as t) {
            <div class="grid grid-cols-12 items-center gap-8">
              <div class="col-span-12 space-y-4 lg:col-span-5">
                <h3 class="text-xl font-extrabold text-slate-950">{{ t.titulo }}</h3>
                <p class="text-sm leading-relaxed text-slate-600">{{ t.desc }}</p>
                <ul class="space-y-2.5 text-xs text-slate-700 sm:text-sm">
                  @for (pt of t.pontos; track pt) {
                    <li class="flex items-start gap-2.5">
                      <svg class="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
                      <span>{{ pt }}</span>
                    </li>
                  }
                </ul>
                <a routerLink="/cadastro"
                   class="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-emerald-700">
                  <span>Testar na minha empresa</span>
                  <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14m-7-7 7 7-7 7"/></svg>
                </a>
              </div>
              <div class="col-span-12 flex justify-center lg:col-span-7">
                @if (t.id === 'campo') {
                  <div class="w-full max-w-[260px] overflow-hidden rounded-[32px] border-[8px] border-slate-900 bg-slate-900 shadow-2xl">
                    <div class="mx-auto my-1.5 h-1 w-14 rounded-full bg-slate-700"></div>
                    <img [src]="t.img" [alt]="t.titulo" class="block h-auto w-full rounded-[22px]" />
                  </div>
                } @else {
                  <div class="w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
                    <img [src]="t.img" [alt]="t.titulo" class="block h-auto w-full" />
                  </div>
                }
              </div>
            </div>
          }
        </div>
      </section>

      <!-- CALCULADORA INTERATIVA DE ECONOMIA (ROI) -->
      <section id="calculadora" class="bg-white py-16">
        <div class="mx-auto max-w-6xl px-4 sm:px-6">
          <div class="grid grid-cols-12 items-center gap-8 rounded-3xl border border-slate-200 bg-slate-950 p-7 text-white sm:p-10">
            <div class="col-span-12 space-y-5 lg:col-span-6">
              <span class="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-400">
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-5 5"/></svg>
                Calculadora de Economia
              </span>
              <h2 class="text-2xl font-extrabold leading-tight sm:text-3xl">Descubra quanto sua empresa pode economizar por ano</h2>

              <div class="space-y-4 pt-1">
                <div>
                  <div class="mb-1.5 flex justify-between text-xs">
                    <label for="calcVeic" class="text-slate-300">Quantos veículos você opera?</label>
                    <strong class="text-emerald-400 tabular-nums">{{ calcVeiculos() }} veículos</strong>
                  </div>
                  <input id="calcVeic" type="range" min="2" max="80" [value]="calcVeiculos()"
                         (input)="calcVeiculos.set(+$any($event.target).value)"
                         class="w-full cursor-pointer accent-emerald-500" />
                </div>
                <div>
                  <div class="mb-1.5 flex justify-between text-xs">
                    <label for="calcKm" class="text-slate-300">Média de km por veículo/dia</label>
                    <strong class="text-emerald-400 tabular-nums">{{ calcKmDia() }} km/dia</strong>
                  </div>
                  <input id="calcKm" type="range" min="20" max="250" step="5" [value]="calcKmDia()"
                         (input)="calcKmDia.set(+$any($event.target).value)"
                         class="w-full cursor-pointer accent-emerald-500" />
                </div>
              </div>
            </div>

            <div class="col-span-12 space-y-5 rounded-2xl border border-white/10 bg-white/5 p-6 lg:col-span-6">
              <div class="grid grid-cols-2 gap-4 tabular-nums">
                <div>
                  <p class="text-[11px] text-slate-400">Economia mensal estimada</p>
                  <p class="mt-1 text-2xl font-extrabold text-emerald-400 sm:text-3xl">R$ {{ economiaMes() | number: '1.0-0' }}</p>
                </div>
                <div>
                  <p class="text-[11px] text-slate-400">Economia em 12 meses</p>
                  <p class="mt-1 text-2xl font-extrabold text-white sm:text-3xl">R$ {{ economiaAno() | number: '1.0-0' }}</p>
                </div>
              </div>

              <div class="flex items-center gap-2 border-t border-white/10 pt-4 text-xs text-slate-300">
                <svg class="h-4 w-4 shrink-0 text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                <span>Além de recuperar cerca de <strong class="text-white tabular-nums">{{ horasMes() }} horas/mês</strong> em planejamento e deslocamento.</span>
              </div>

              <a routerLink="/cadastro"
                 class="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 text-xs font-extrabold text-slate-950 transition-colors hover:bg-emerald-400">
                <span>Quero economizar isso na minha frota</span>
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14m-7-7 7 7-7 7"/></svg>
              </a>
            </div>
          </div>
        </div>
      </section>

      <!-- PLANOS COM DESCONTO PROGRESSIVO -->
      <section id="planos" class="border-y border-slate-200/80 bg-[#f8fafc] py-16">
        <div class="mx-auto max-w-6xl px-4 sm:px-6">
          <div class="mx-auto mb-9 max-w-2xl space-y-3 text-center">
            <span class="text-xs font-bold uppercase tracking-wider text-emerald-600">Planos Transparentes</span>
            <h2 class="text-2xl font-extrabold text-slate-950 sm:text-3xl">Planos pensados para cada fase da sua frota</h2>
            <p class="text-xs text-slate-500">Todos os planos incluem 14 dias de teste grátis sem cartão de crédito.</p>
            <div class="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
              <button type="button" (click)="cicloAnual.set(false)"
                      class="rounded-lg px-4 py-1.5 text-xs font-bold transition-colors"
                      [class]="!cicloAnual() ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'">
                Mensal
              </button>
              <button type="button" (click)="cicloAnual.set(true)"
                      class="rounded-lg px-4 py-1.5 text-xs font-bold transition-colors"
                      [class]="cicloAnual() ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:text-slate-900'">
                Anual (até -25%)
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 gap-5 lg:grid-cols-3">
            @for (p of planos(); track p.nome) {
              <div class="flex flex-col justify-between rounded-2xl bg-white p-6"
                   [class]="p.destaque ? 'border-2 border-emerald-600 shadow-lg' : 'border border-slate-200'">
                <div class="space-y-3">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-base font-extrabold text-slate-900">{{ p.nome }}</span>
                    @if (p.tag) {
                      <span class="rounded-full px-2.5 py-0.5 text-[10px] font-bold"
                            [class]="p.destaque ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600'">
                        {{ p.tag }}
                      </span>
                    }
                  </div>
                  <p class="text-xs text-slate-500">{{ p.subtitulo }}</p>
                  <div class="tabular-nums">
                    <span class="text-3xl font-extrabold text-slate-950">R$ {{ p.preco | number: '1.0-0' }}</span>
                    <span class="text-xs text-slate-400">/mês</span>
                    <p class="mt-0.5 text-[11px] font-semibold text-emerald-700">{{ p.econ }}</p>
                  </div>
                  <ul class="space-y-2 border-t border-slate-100 pt-3.5 text-xs text-slate-600">
                    @for (it of p.itens; track it) {
                      <li class="flex items-start gap-2">
                        <svg class="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
                        <span>{{ it }}</span>
                      </li>
                    }
                  </ul>
                </div>
                <a routerLink="/cadastro"
                   class="mt-6 block w-full rounded-xl py-2.5 text-center text-xs font-bold text-white transition-colors"
                   [class]="p.destaque ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-slate-900 hover:bg-slate-800'">
                  Testar 14 dias grátis ({{ p.nome }})
                </a>
              </div>
            }
          </div>
        </div>
      </section>

      <!-- FAQ -->
      <section id="faq" class="bg-white py-16">
        <div class="mx-auto max-w-3xl px-4 sm:px-6">
          <div class="mb-8 text-center">
            <span class="text-xs font-bold uppercase tracking-wider text-emerald-600">Dúvidas Frequentes</span>
            <h2 class="mt-1 text-2xl font-extrabold text-slate-950">Tudo o que você precisa saber antes de começar</h2>
          </div>

          <div class="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200">
            @for (f of faqs; track f.p; let idx = $index) {
              <div class="bg-white">
                <button type="button" (click)="toggleFaq(idx)"
                        class="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-xs font-bold text-slate-900 transition-colors hover:bg-slate-50 sm:text-sm">
                  <span>{{ f.p }}</span>
                  <svg class="h-4 w-4 shrink-0 text-slate-400 transition-transform" [class.rotate-180]="faqAberto() === idx" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
                </button>
                @if (faqAberto() === idx) {
                  <div class="px-5 pb-4 text-xs leading-relaxed text-slate-600 sm:text-sm">{{ f.r }}</div>
                }
              </div>
            }
          </div>
        </div>
      </section>

      <!-- CTA FINAL + RODAPÉ -->
      <section class="bg-emerald-700 px-4 py-14 text-center text-white sm:px-6">
        <div class="mx-auto max-w-2xl space-y-4">
          <h2 class="text-2xl font-extrabold sm:text-3xl">Pronto para transformar a gestão da sua frota?</h2>
          <p class="text-sm text-emerald-100">Crie sua conta gratuita agora mesmo e gere sua primeira rota otimizada em menos de 2 minutos.</p>
          <a routerLink="/cadastro"
             class="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3 text-sm font-extrabold text-slate-950 shadow-lg transition-colors hover:bg-emerald-50">
            <span>Criar minha conta grátis</span>
            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14m-7-7 7 7-7 7"/></svg>
          </a>
        </div>
      </section>

      <footer class="bg-slate-950 text-slate-400">
        <div class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs sm:px-6">
          <div class="flex items-center gap-2.5">
            <img src="logo.png" alt="Opt.en Solution" class="h-6 w-6 rounded bg-white p-0.5 object-contain" />
            <span>© 2026 Opt.en Solution · Todos os direitos reservados</span>
          </div>
          <div class="flex flex-wrap items-center gap-5">
            <a routerLink="/legal/termos" class="hover:text-white">Termos de Uso</a>
            <a routerLink="/legal/privacidade" class="hover:text-white">Privacidade</a>
            <a routerLink="/validar" class="hover:text-white">Validar Relatório</a>
            <a routerLink="/login" class="hover:text-white">Entrar</a>
          </div>
        </div>
      </footer>
    </div>
  `,
})
export class Landing {
  tourItens = TOUR_ITENS;
  faqs = FAQS;

  tourAtivo = signal<'dashboard' | 'campo' | 'rotas'>('dashboard');
  cicloAnual = signal(true);
  calcVeiculos = signal(10);
  calcKmDia = signal(85);
  faqAberto = signal(0);

  tourSelecionado = computed(() => this.tourItens.find((t) => t.id === this.tourAtivo()) ?? this.tourItens[0]);

  economiaMes = computed(() => Math.round(this.calcVeiculos() * this.calcKmDia() * 22 * 0.24 * 0.62));
  economiaAno = computed(() => this.economiaMes() * 12);
  horasMes = computed(() => Math.round(this.calcVeiculos() * 9.5));

  planos = computed(() => {
    const anual = this.cicloAnual();
    return [
      {
        nome: 'Starter',
        subtitulo: 'Para pequenas operações saindo das planilhas.',
        tag: anual ? '-15% no anual' : '',
        preco: anual ? 167 : 197,
        econ: anual ? 'Economize R$ 360/ano (R$ 2.004/ano)' : 'Sem fidelidade · cancele quando quiser',
        itens: [
          'Até 3 veículos ativos e 2 usuários com login',
          'Até 30 rotas otimizadas/mês (Diário e Semanal)',
          'Ruas reais (OSRM) + tarifas regionais ANP/ANEEL',
          'Envio de roteiros no WhatsApp (Google Maps e Waze)',
          'Relatórios PDF e Excel com a logo da sua empresa',
        ],
        destaque: false,
      },
      {
        nome: 'Pro',
        subtitulo: 'Para integradores e frotas em crescimento.',
        tag: 'Mais escolhido',
        preco: anual ? 359 : 449,
        econ: anual ? 'Economize R$ 1.080/ano (R$ 4.308/ano)' : 'Ideal para equipes em campo',
        itens: [
          'Até 15 veículos ativos e 10 usuários com login',
          'Até 150 rotas/mês (Diário, Semanal e Mensal)',
          'Tudo do Starter + Modo Campo 3D, GPS e Auto Check-in',
          'Alocação inteligente de equipe (CP-SAT) e Banco de Horas',
          'White-Label completo + Relatório ESG com QR Code',
          'Suporte prioritário (SLA 12h)',
        ],
        destaque: true,
      },
      {
        nome: 'Enterprise',
        subtitulo: 'Operações multi-equipe com alto volume e SLA.',
        tag: anual ? '-25% no anual' : '',
        preco: anual ? 892 : 1190,
        econ: anual ? 'Economize R$ 3.576/ano (R$ 10.704/ano)' : 'Operações de grande porte',
        itens: [
          'Até 100 veículos ativos e 50 usuários com login',
          'Até 1.000 rotas/mês com processamento prioritário',
          'Tudo do Pro + frota elétrica e emissão multigás',
          'Auditoria completa, Acesso Assistido e compliance LGPD',
          'Onboarding guiado, gerente dedicado e integrações',
        ],
        destaque: false,
      },
    ];
  });

  toggleFaq(idx: number) {
    this.faqAberto.set(this.faqAberto() === idx ? -1 : idx);
  }
}
