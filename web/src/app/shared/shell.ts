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

    <div class="flex min-h-screen overflow-x-hidden text-gray-800 transition-colors dark:text-gray-200">
      @if (menuAberto()) {
        <div class="fixed inset-0 z-40 bg-black/50 lg:hidden" (click)="menuAberto.set(false)"></div>
      }

      <aside class="fixed inset-y-0 left-0 z-50 w-64 transform border-r border-gray-100 bg-white transition-transform duration-300 ease-in-out dark:border-gray-800 dark:bg-gray-900 lg:static lg:translate-x-0"
             [class.translate-x-0]="menuAberto()" [class.-translate-x-full]="!menuAberto()">
        <div class="flex items-center justify-between border-b border-gray-50 p-7 dark:border-gray-800">
          <div class="flex min-w-0 items-center gap-3">
            <img [src]="logoSidebar()" [alt]="auth.empresa()?.nomeFantasia || 'Opt.en Fleet'"
                 class="h-11 w-11 shrink-0 rounded-[11px] bg-gray-50 object-contain p-0.5 dark:bg-gray-800" />
            <div class="min-w-0">
              @if (auth.empresa(); as emp) {
                <span class="block truncate text-base font-extrabold leading-tight dark:text-white">{{ emp.nomeFantasia }}</span>
                <span class="mt-0.5 block text-[10px] font-bold uppercase tracking-wider text-gray-400">Opt.en Fleet</span>
              } @else {
                <span class="block text-xl font-bold leading-none dark:text-white">Opt.en <span class="text-sm font-light" style="color: var(--brand-primary)">{{ auth.ehOptenAdmin() ? 'Admin' : 'Fleet' }}</span></span>
                @if (auth.ehOptenAdmin()) {
                  <span class="mt-1 block text-[10px] font-bold uppercase tracking-wider text-emerald-500">Opten Solution</span>
                }
              }
            </div>
          </div>
          <button type="button" class="p-1 text-gray-400 lg:hidden" aria-label="Fechar menu" (click)="menuAberto.set(false)"><svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m18 6-12 12M6 6l12 12"/></svg></button>
        </div>
        <nav class="mt-4" aria-label="Principal">
          @for (item of itens(); track item.rota) {
            <a [routerLink]="item.rota" routerLinkActive="active-link" (click)="menuAberto.set(false)"
               class="flex w-full items-center gap-4 px-8 py-3.5 text-sm text-gray-400 transition-all hover:bg-gray-50 hover:text-gray-700 dark:hover:bg-gray-800/60 dark:hover:text-gray-200">
              <svg class="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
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
              </svg><span>{{ item.rotulo }}</span>
            </a>
          }
        </nav>
        <div class="mt-auto border-t border-gray-100 px-8 py-4 text-[10px] text-gray-400 dark:border-gray-800">
          <div class="flex flex-wrap gap-2">
            <a routerLink="/legal/termos" target="_blank" class="hover:text-emerald-600">Termos</a>
            <span>·</span>
            <a routerLink="/legal/privacidade" target="_blank" class="hover:text-emerald-600">Privacidade</a>
            <span>·</span>
            <a routerLink="/legal/dpa" target="_blank" class="hover:text-emerald-600">DPA</a>
          </div>
        </div>
      </aside>

      <main class="w-full max-w-full flex-1 p-4 sm:p-6 xl:p-10">
        <header class="mb-8 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div class="flex items-center gap-4">
            <button type="button" class="rounded-xl border border-gray-100 bg-white p-2 shadow-sm dark:border-gray-700 dark:bg-gray-800 lg:hidden" aria-label="Abrir menu" (click)="menuAberto.set(true)"><svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button>
            <div>
              <h1 class="text-2xl font-bold leading-none tracking-tight text-gray-900 dark:text-white md:text-3xl">
                {{ auth.ehOptenAdmin() ? 'Painel Opten Solution' : (auth.empresa()?.nomeFantasia || 'Fleet Manager') }}
              </h1>
              <p class="mt-1 text-xs text-gray-400">
                {{ auth.usuario()?.nome }} • {{ auth.usuario()?.perfil }}
                @if (auth.empresa(); as emp) { · Plano {{ emp.plano }} ({{ emp.status }}) }
              </p>
            </div>
          </div>
          <div class="flex w-full items-center justify-between gap-3 sm:w-auto sm:justify-end">
            <button type="button" (click)="alternarTema()" [attr.aria-label]="escuro() ? 'Modo claro' : 'Modo escuro'"
                    class="rounded-xl border border-gray-100 bg-white p-2.5 text-gray-500 shadow-sm transition-all hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400 dark:hover:bg-gray-700">
              <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                @if (escuro()) { <circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/> }
                @else { <path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z"/> }
              </svg>
            </button>
            <div class="hidden items-center gap-3 rounded-xl border border-gray-100 bg-white p-2 px-4 shadow-sm sm:flex dark:border-gray-700 dark:bg-gray-800"
                 [title]="'Logout automático após ' + auth.configuracaoSessao().timeoutInatividadeMin + ' min sem interação'">
              <div class="h-2 w-2 animate-pulse rounded-full bg-green-500"></div>
              <span class="text-[10px] font-bold uppercase tracking-widest text-gray-500 dark:text-gray-400">Sistema Ativo</span>
            </div>
            <button type="button" (click)="abrirPerfil()"
                    aria-label="Meu perfil e foto"
                    title="Editar meu perfil e foto"
                    class="flex items-center gap-2 rounded-xl border border-gray-100 bg-white p-1.5 pr-3 shadow-sm transition-colors hover:border-gray-200 dark:border-gray-700 dark:bg-gray-800">
              @if (auth.usuario()?.avatarUrl; as av) {
                <img [src]="av" [alt]="auth.usuario()?.nome || 'Avatar'" class="h-7 w-7 rounded-lg object-cover" />
              } @else {
                <span class="flex h-7 w-7 items-center justify-center rounded-lg text-xs font-black text-white"
                      style="background-color: var(--brand-primary)">
                  {{ (auth.usuario()?.nome || '?').charAt(0).toUpperCase() }}
                </span>
              }
              <span class="hidden max-w-[110px] truncate text-xs font-bold text-gray-700 md:inline dark:text-gray-200">Perfil</span>
            </button>
            <button type="button" class="text-xs font-bold text-gray-400 hover:text-red-500" (click)="sair()">Sair</button>
          </div>
        </header>
        <div class="animate-fadeIn"><router-outlet /></div>
      </main>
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

  itens = computed(() => {
    if (this.auth.ehOptenAdmin()) {
      return [
        { rota: '/admin/resumo', rotulo: 'Visão Geral', icone: 'dashboard' },
        { rota: '/admin/empresas', rotulo: 'Empresas Clientes', icone: 'building' },
        { rota: '/admin/faturamento', rotulo: 'Faturamento', icone: 'chart' },
        { rota: '/admin/catalogo', rotulo: 'Catálogo de Veículos', icone: 'truck' },
        { rota: '/admin/chamados', rotulo: 'Chamados de Suporte', icone: 'support' },
        { rota: '/admin/configuracoes', rotulo: 'Configurações', icone: 'settings' },
        { rota: '/admin/auditoria', rotulo: 'Auditoria', icone: 'audit' },
      ];
    }
    return [
      { rota: '/dashboard', rotulo: 'Visão Geral', icone: 'dashboard' },
      ...(this.auth.temPermissao('frota:ver') ? [{ rota: '/veiculos', rotulo: 'Gestão de Veículos', icone: 'truck' }] : []),
      ...(this.auth.temPermissao('colaboradores:ver') ? [{ rota: '/colaboradores', rotulo: 'Funcionários', icone: 'users' }] : []),
      ...(this.auth.temPermissao('clientes:ver') ? [
        { rota: '/clientes', rotulo: 'Clientes', icone: 'customer' },
        { rota: '/servicos', rotulo: 'Tipos de Serviço', icone: 'services' },
      ] : []),
      ...(this.auth.temPermissao('rotas:ver') ? [{ rota: '/rotas', rotulo: 'Gestão de Rotas', icone: 'pin' }] : []),
      ...(this.auth.temPermissao('relatorios:ver') ? [{ rota: '/relatorios', rotulo: 'Relatórios', icone: 'chart' }] : []),
      ...(this.auth.temPermissao('usuarios:ver') ? [{ rota: '/usuarios', rotulo: 'Usuários & Acessos', icone: 'shield' }] : []),
      ...(this.auth.temPermissao('suporte:ver') ? [{ rota: '/suporte', rotulo: 'Suporte', icone: 'support' }] : []),
      ...(this.auth.temPermissao('empresa:personalizar') ? [
        { rota: '/assinatura', rotulo: 'Assinatura & Planos', icone: 'billing' },
        { rota: '/empresa', rotulo: 'Minha Empresa', icone: 'building' },
      ] : []),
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
