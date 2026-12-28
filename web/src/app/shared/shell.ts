import { HttpClient } from '@angular/common/http';
import { Component, OnDestroy, OnInit, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { mensagemErro } from '../core/api';
import { Auth } from '../core/auth';
import { IdleMonitor } from '../core/idle';
import { Usuario } from '../core/models';
import { ThemeService } from '../core/theme';
import { Alerta, Modal } from './ui';

const TEMA = 'opten.tema';

@Component({
  selector: 'app-shell',
  imports: [FormsModule, RouterOutlet, RouterLink, RouterLinkActive, Modal, Alerta],
  template: `
    @if (auth.estaImpersonando()) {
      <div class="flex flex-wrap items-center justify-between gap-3 bg-amber-500 px-6 py-2.5 text-xs font-bold text-white">
        <span>Modo Acesso Assistido (Suporte Opten Solution) — visualizando: {{ auth.empresa()?.nomeFantasia }}</span>
        <button type="button" (click)="sairAcessoAssistido()" class="rounded-lg bg-black/20 px-3 py-1 hover:bg-black/30">
          Voltar ao Painel Opten
        </button>
      </div>
    }

    <div class="flex min-h-screen overflow-x-clip bg-[#f8fafc] text-slate-800 transition-colors dark:bg-[#0b1120] dark:text-slate-200">
      @if (menuAberto()) {
        <div class="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[1px] lg:hidden" (click)="menuAberto.set(false)"></div>
      }

      <aside class="fixed inset-y-0 left-0 z-50 flex h-dvh w-[264px] shrink-0 flex-col border-r border-slate-200/90 bg-white transition-transform duration-300 ease-in-out dark:border-slate-800 dark:bg-slate-900 lg:sticky lg:top-0 lg:self-start lg:translate-x-0"
             [class.translate-x-0]="menuAberto()" [class.-translate-x-full]="!menuAberto()">
        <div class="flex shrink-0 items-center justify-between border-b border-slate-100 px-5 py-4.5 dark:border-slate-800">
          <div class="flex min-w-0 items-center gap-3">
            <img [src]="logoSidebar()" [alt]="auth.empresa()?.nomeFantasia || 'Opt.en Fleet'"
                 class="h-10 w-10 shrink-0 rounded-xl border border-slate-200/80 bg-slate-50 object-contain p-1 dark:border-slate-700 dark:bg-slate-800" />
            <div class="min-w-0">
              @if (auth.empresa(); as emp) {
                <span class="block truncate text-sm font-bold leading-tight text-slate-900 dark:text-white">{{ emp.nomeFantasia }}</span>
                <span class="mt-0.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                  <span class="h-1.5 w-1.5 rounded-full" style="background-color: var(--brand-primary)"></span>
                  Plano {{ emp.plano }}
                </span>
              } @else {
                <span class="block text-base font-bold leading-none text-slate-900 dark:text-white">Opt.en <span class="font-medium" style="color: var(--brand-primary)">{{ auth.ehOptenAdmin() ? 'Admin' : 'Fleet' }}</span></span>
                @if (auth.ehOptenAdmin()) {
                  <span class="mt-0.5 block text-[11px] font-medium text-emerald-600 dark:text-emerald-400">Opten Solution</span>
                }
              }
            </div>
          </div>
          <button type="button" class="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 lg:hidden dark:hover:bg-slate-800" aria-label="Fechar menu" (click)="menuAberto.set(false)"><svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m18 6-12 12M6 6l12 12"/></svg></button>
        </div>

        <nav class="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 py-5" aria-label="Principal">
          @for (grupo of gruposMenu(); track grupo.titulo) {
            <div>
              <p class="mb-2 px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">{{ grupo.titulo }}</p>
              <div class="space-y-1">
                @for (item of grupo.itens; track item.rota) {
                  <a [routerLink]="item.rota" routerLinkActive="active-link" (click)="menuAberto.set(false)"
                     class="group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium text-slate-600 transition-colors hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100">
                    <svg class="h-[18px] w-[18px] shrink-0 text-slate-400 transition-colors group-hover:text-slate-700 dark:text-slate-500 dark:group-hover:text-slate-200" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      @switch (item.icone) {
                        @case ('dashboard') { <rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="5" rx="1"/><rect x="13" y="10" width="8" height="11" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/> }
                        @case ('truck') { <path d="M3 6h11v12H3zM14 10h4l3 3v5h-7z"/><circle cx="7.5" cy="18" r="1.5"/><circle cx="17.5" cy="18" r="1.5"/> }
                        @case ('users') { <path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/> }
                        @case ('customer') { <circle cx="12" cy="8" r="5"/><path d="M3 21a9 9 0 0 1 18 0"/> }
                        @case ('services') { <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76Z"/> }
                        @case ('pin') { <path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/> }
                        @case ('chart') { <path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-5 5"/> }
                        @case ('shield') { <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/> }
                        @case ('support') { <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z"/> }
                        @case ('building') { <path d="M3 21h18M5 21V7l8-4v18M19 21V11l-6-4"/> }
                        @case ('settings') { <circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l-.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/> }
                        @case ('audit') { <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M9 13h6M9 17h4"/> }
                        @case ('billing') { <rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/> }
                      }
                    </svg>
                    <span class="truncate">{{ item.rotulo }}</span>
                  </a>
                }
              </div>
            </div>
          }
        </nav>

        <div class="shrink-0 space-y-3 border-t border-slate-100 p-3.5 dark:border-slate-800">
          <button type="button" (click)="abrirPerfil(); menuAberto.set(false)"
                  class="flex w-full items-center gap-2.5 rounded-xl border border-slate-200/70 bg-slate-50/70 px-2.5 py-2 text-left transition-colors hover:bg-slate-100/80 dark:border-slate-800 dark:bg-slate-800/40 dark:hover:bg-slate-800">
            @if (auth.usuario()?.avatarUrl; as av) {
              <img [src]="av" [alt]="auth.usuario()?.nome || 'Avatar'" class="h-8 w-8 shrink-0 rounded-lg object-cover" />
            } @else {
              <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white"
                    style="background-color: var(--brand-primary)">
                {{ (auth.usuario()?.nome || '?').charAt(0).toUpperCase() }}
              </span>
            }
            <div class="min-w-0 flex-1">
              <p class="truncate text-xs font-semibold text-slate-800 dark:text-white">{{ auth.usuario()?.nome }}</p>
              <p class="truncate text-[10px] text-slate-400">{{ auth.usuario()?.email }}</p>
            </div>
          </button>
          <div class="flex flex-wrap items-center gap-2 px-1 text-[10px] text-slate-400">
            <a routerLink="/legal/termos" target="_blank" class="hover:text-emerald-600 dark:hover:text-emerald-400">Termos</a>
            <span>·</span>
            <a routerLink="/legal/privacidade" target="_blank" class="hover:text-emerald-600 dark:hover:text-emerald-400">Privacidade</a>
            <span>·</span>
            <a routerLink="/legal/dpa" target="_blank" class="hover:text-emerald-600 dark:hover:text-emerald-400">DPA</a>
          </div>
        </div>
      </aside>

      <div class="flex min-w-0 flex-1 flex-col">
        <header class="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-sm sm:px-6 lg:px-8 dark:border-slate-800 dark:bg-slate-900/90">
          <div class="flex min-w-0 items-center gap-3">
            <button type="button" class="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 lg:hidden" aria-label="Abrir menu" (click)="menuAberto.set(true)"><svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button>
            <div class="min-w-0">
              <h1 class="truncate text-base font-bold leading-tight tracking-tight text-slate-900 sm:text-lg dark:text-white">
                {{ auth.ehOptenAdmin() ? 'Painel Opten Solution' : (auth.empresa()?.nomeFantasia || 'Opt.en Fleet') }}
              </h1>
              <p class="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {{ auth.usuario()?.nome }}
                @if (auth.empresa(); as emp) { · Plano {{ emp.plano }} }
              </p>
            </div>
          </div>
          <div class="flex shrink-0 items-center gap-2">
            <div class="hidden items-center gap-1.5 rounded-lg border border-slate-200/80 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 sm:flex dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                 [title]="'Logout automático após ' + auth.configuracaoSessao().timeoutInatividadeMin + ' min sem interação'">
              <span class="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
              <span>Online</span>
            </div>
            <button type="button" (click)="alternarTema()" [attr.aria-label]="escuro() ? 'Modo claro' : 'Modo escuro'"
                    class="rounded-lg border border-slate-200/80 bg-white p-2 text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-white">
              <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                @if (escuro()) { <circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/> }
                @else { <path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z"/> }
              </svg>
            </button>
            <button type="button" (click)="abrirPerfil()"
                    aria-label="Meu perfil e foto"
                    title="Editar meu perfil e foto"
                    class="flex items-center gap-2 rounded-lg border border-slate-200/80 bg-white p-1 transition-colors hover:bg-slate-50 md:pr-2.5 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700">
              @if (auth.usuario()?.avatarUrl; as av) {
                <img [src]="av" [alt]="auth.usuario()?.nome || 'Avatar'" class="h-6 w-6 rounded-md object-cover" />
              } @else {
                <span class="flex h-6 w-6 items-center justify-center rounded-md text-[11px] font-bold text-white"
                      style="background-color: var(--brand-primary)">
                  {{ (auth.usuario()?.nome || '?').charAt(0).toUpperCase() }}
                </span>
              }
              <span class="hidden max-w-[100px] truncate text-xs font-semibold text-slate-700 md:inline dark:text-slate-200">Perfil</span>
            </button>
            <button type="button" class="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400" (click)="sair()">Sair</button>
          </div>
        </header>

        <main class="mx-auto w-full max-w-[1400px] flex-1 p-4 sm:p-6 lg:p-8">
          <div class="animate-fadeIn"><router-outlet /></div>
        </main>
      </div>
    </div>

    <!-- MODAL MEU PERFIL & FOTO (AVATAR) -->
    @if (perfilAberto()) {
      <app-modal titulo="Meu Perfil" subtitulo="Atualize seu nome e sua foto de perfil (PNG, JPEG ou WebP até 2 MB)." (fechar)="perfilAberto.set(false)">
        <div class="space-y-5">
          <div class="flex flex-col items-center gap-4 rounded-2xl border border-gray-100 bg-gray-50/70 p-5 sm:flex-row dark:border-gray-800 dark:bg-gray-800/40">
            @if (auth.usuario()?.avatarUrl; as av) {
              <img [src]="av" [alt]="auth.usuario()?.nome || 'Foto de perfil'" class="h-20 w-20 shrink-0 rounded-2xl border border-gray-200 object-cover dark:border-gray-700" />
            } @else {
              <div class="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl text-2xl font-black text-white"
                   style="background-color: var(--brand-primary)">
                {{ (auth.usuario()?.nome || '?').charAt(0).toUpperCase() }}
              </div>
            }
            <div class="flex-1 space-y-2 text-center sm:text-left">
              <p class="text-xs font-bold text-gray-800 dark:text-white">{{ auth.usuario()?.email }}</p>
              <p class="text-[11px] text-gray-400">Metadados EXIF/GPS são removidos automaticamente no servidor.</p>
              <div class="flex flex-wrap justify-center gap-2 sm:justify-start">
                <label class="btn-primary cursor-pointer py-2! text-[11px]">
                  {{ enviandoAvatar() ? 'Enviando…' : 'Enviar nova foto' }}
                  <input type="file" accept="image/png,image/jpeg,image/webp" class="sr-only" [disabled]="enviandoAvatar()" (change)="aoEscolherAvatar($event)" />
                </label>
                @if (auth.usuario()?.avatarUrl) {
                  <button type="button" [disabled]="enviandoAvatar()" (click)="removerAvatar()"
                          class="rounded-xl border border-gray-200 px-3 py-2 text-[11px] font-bold text-gray-500 hover:border-red-300 hover:text-red-500 dark:border-gray-700 dark:text-gray-300">
                    Remover foto
                  </button>
                }
              </div>
            </div>
          </div>

          <form class="space-y-4" (ngSubmit)="salvarNomePerfil()">
            <div>
              <label class="label" for="meuNome">Nome exibido</label>
              <input id="meuNome" class="input" name="meuNome" [(ngModel)]="nomePerfil" required minlength="2" />
            </div>
            <app-alerta [texto]="erroPerfil()" />
            <app-alerta [texto]="okPerfil()" tipo="aviso" />
            <div class="flex justify-end gap-2">
              <button type="button" class="rounded-xl border border-gray-200 px-4 py-2 text-xs font-bold text-gray-500 dark:border-gray-700 dark:text-gray-300" (click)="perfilAberto.set(false)">Fechar</button>
              <button class="btn-primary" type="submit" [disabled]="salvandoPerfil()">{{ salvandoPerfil() ? 'Salvando…' : 'Salvar nome' }}</button>
            </div>
          </form>
        </div>
      </app-modal>
    }

    @if (idle.avisoAberto()) {
      <app-modal titulo="Você ainda está aí?" (fechar)="idle.continuarConectado()">
        <div class="space-y-4">
          <p class="text-sm leading-relaxed text-gray-600 dark:text-gray-300">
            Por segurança, sua sessão será encerrada por inatividade em
            <strong class="text-lg font-black" style="color: var(--brand-secondary)">{{ tempoFormatado() }}</strong>.
          </p>
          <p class="text-xs text-gray-400">
            Clique em <b>Continuar conectado</b> para manter sua sessão ativa sem perder seu trabalho.
          </p>
          <div class="mt-6 flex justify-end gap-3">
            <button type="button"
                    class="rounded-2xl border border-gray-200 px-5 py-2.5 text-xs font-bold text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                    (click)="idle.sairAgora()">
              Sair agora
            </button>
            <button type="button"
                    autofocus
                    class="btn-primary"
                    [disabled]="idle.confirmando()"
                    (click)="idle.continuarConectado()">
              {{ idle.confirmando() ? 'Renovando…' : 'Continuar conectado' }}
            </button>
          </div>
        </div>
      </app-modal>
    }`,
})
export class Shell implements OnInit, OnDestroy {
  private http = inject(HttpClient);
  private theme = inject(ThemeService);
  auth = inject(Auth);
  idle = inject(IdleMonitor);
  menuAberto = signal(false);
  escuro = signal(this.temaSalvo());

  perfilAberto = signal(false);
  nomePerfil = '';
  salvandoPerfil = signal(false);
  enviandoAvatar = signal(false);
  erroPerfil = signal('');
  okPerfil = signal('');

  logoSidebar = computed(() => {
    if (this.auth.ehOptenAdmin()) return 'logo.png';
    return this.auth.empresa()?.tema?.logoDashboardUrl || 'logo.png';
  });

  tempoFormatado = computed(() => {
    const s = Math.max(0, this.idle.segundosRestantes());
    const min = Math.floor(s / 60);
    const seg = s % 60;
    return `${String(min).padStart(2, '0')}:${String(seg).padStart(2, '0')}`;
  });

  gruposMenu = computed(() => {
    if (this.auth.ehOptenAdmin()) {
      return [
        {
          titulo: 'Executivo',
          itens: [
            { rota: '/admin/resumo', rotulo: 'Visão Geral', icone: 'dashboard' },
            { rota: '/admin/empresas', rotulo: 'Empresas Clientes', icone: 'building' },
            { rota: '/admin/faturamento', rotulo: 'Faturamento', icone: 'chart' },
          ],
        },
        {
          titulo: 'Plataforma',
          itens: [
            { rota: '/admin/catalogo', rotulo: 'Catálogo de Veículos', icone: 'truck' },
            { rota: '/admin/chamados', rotulo: 'Chamados de Suporte', icone: 'support' },
          ],
        },
        {
          titulo: 'Governança',
          itens: [
            { rota: '/admin/configuracoes', rotulo: 'Configurações', icone: 'settings' },
            { rota: '/admin/auditoria', rotulo: 'Auditoria', icone: 'audit' },
          ],
        },
      ];
    }

    const operacao = [
      { rota: '/dashboard', rotulo: 'Visão Geral', icone: 'dashboard' },
      ...(this.auth.temPermissao('rotas:ver') ? [{ rota: '/rotas', rotulo: 'Gestão de Rotas', icone: 'pin' }] : []),
      ...(this.auth.temPermissao('relatorios:ver') ? [{ rota: '/relatorios', rotulo: 'Relatórios ESG', icone: 'chart' }] : []),
    ];
    const cadastros = [
      ...(this.auth.temPermissao('frota:ver') ? [{ rota: '/veiculos', rotulo: 'Frota & Veículos', icone: 'truck' }] : []),
      ...(this.auth.temPermissao('colaboradores:ver') ? [{ rota: '/colaboradores', rotulo: 'Equipe de Campo', icone: 'users' }] : []),
      ...(this.auth.temPermissao('clientes:ver') ? [
        { rota: '/clientes', rotulo: 'Clientes', icone: 'customer' },
        { rota: '/servicos', rotulo: 'Tipos de Serviço', icone: 'services' },
      ] : []),
    ];
    const conta = [
      ...(this.auth.temPermissao('usuarios:ver') ? [{ rota: '/usuarios', rotulo: 'Usuários & Acessos', icone: 'shield' }] : []),
      ...(this.auth.temPermissao('suporte:ver') ? [{ rota: '/suporte', rotulo: 'Suporte', icone: 'support' }] : []),
      ...(this.auth.temPermissao('empresa:personalizar') ? [
        { rota: '/assinatura', rotulo: 'Assinatura & Planos', icone: 'billing' },
        { rota: '/empresa', rotulo: 'Minha Empresa', icone: 'building' },
      ] : []),
    ];

    return [
      { titulo: 'Operação', itens: operacao },
      ...(cadastros.length ? [{ titulo: 'Cadastros', itens: cadastros }] : []),
      ...(conta.length ? [{ titulo: 'Conta & Gestão', itens: conta }] : []),
    ];
  });

  constructor() {
    effect(() => {
      document.documentElement.classList.toggle('dark', this.escuro());
      try { localStorage.setItem(TEMA, this.escuro() ? 'escuro' : 'claro'); } catch { /* ignore */ }
    });
    effect(() => {
      this.theme.aplicarDaEmpresa(this.auth.empresa(), this.auth.ehOptenAdmin());
    });
  }

  ngOnInit() {
    this.idle.iniciar();
    this.auth.sincronizarPerfil().subscribe({ error: () => {} });
  }

  ngOnDestroy() {
    this.idle.parar();
  }

  sair() {
    this.theme.resetar();
    this.auth.logout();
  }

  sairAcessoAssistido() {
    this.theme.resetar();
    this.auth.encerrarAcessoAssistido().subscribe();
  }

  abrirPerfil() {
    this.nomePerfil = this.auth.usuario()?.nome ?? '';
    this.erroPerfil.set('');
    this.okPerfil.set('');
    this.perfilAberto.set(true);
  }

  salvarNomePerfil() {
    this.salvandoPerfil.set(true); this.erroPerfil.set(''); this.okPerfil.set('');
    this.http.patch<{ usuario: Usuario }>('/api/auth/perfil', { nome: this.nomePerfil }).subscribe({
      next: (r) => {
        this.auth.atualizarUsuario(r.usuario);
        this.salvandoPerfil.set(false);
        this.okPerfil.set('Nome atualizado com sucesso.');
      },
      error: (e) => { this.erroPerfil.set(mensagemErro(e)); this.salvandoPerfil.set(false); },
    });
  }

  aoEscolherAvatar(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const arquivo = input.files?.[0];
    input.value = '';
    if (!arquivo) return;

    this.enviandoAvatar.set(true); this.erroPerfil.set(''); this.okPerfil.set('');
    const fd = new FormData();
    fd.append('arquivo', arquivo);
    this.http.post<{ usuario: Usuario }>('/api/auth/perfil/avatar', fd).subscribe({
      next: (r) => {
        this.auth.atualizarUsuario(r.usuario);
        this.enviandoAvatar.set(false);
        this.okPerfil.set('Foto de perfil atualizada!');
      },
      error: (e) => { this.erroPerfil.set(mensagemErro(e)); this.enviandoAvatar.set(false); },
    });
  }

  removerAvatar() {
    this.enviandoAvatar.set(true); this.erroPerfil.set(''); this.okPerfil.set('');
    this.http.delete<{ usuario: Usuario }>('/api/auth/perfil/avatar').subscribe({
      next: (r) => {
        this.auth.atualizarUsuario(r.usuario);
        this.enviandoAvatar.set(false);
        this.okPerfil.set('Foto de perfil removida.');
      },
      error: (e) => { this.erroPerfil.set(mensagemErro(e)); this.enviandoAvatar.set(false); },
    });
  }

  alternarTema() { this.escuro.update((v) => !v); }

  private temaSalvo() {
    try { return localStorage.getItem(TEMA) === 'escuro'; } catch { return false; }
  }
}
