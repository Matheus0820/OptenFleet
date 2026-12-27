import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, mensagemErro } from '../core/api';
import { Auth } from '../core/auth';
import { Colaborador, Usuario } from '../core/models';
import { Alerta, ConfirmModal, Modal, PasswordInput } from '../shared/ui';

const FUNCOES = ['Ajudante', 'Técnico', 'Engenheiro', 'Estagiário'];
const PERFIS = [
  { id: 'TECNICO_CAMPO', rotulo: 'Técnico de Campo' },
  { id: 'GESTOR_OPERACOES', rotulo: 'Gestor de Operações' },
  { id: 'ADMIN_EMPRESA', rotulo: 'Admin da Empresa' },
  { id: 'FINANCEIRO_ESG', rotulo: 'Financeiro / ESG' },
];
const pad = (h: number) => String(h).padStart(2, '0') + ':00';

type ModoAcesso = 'sem_login' | 'existente' | 'criar';

@Component({
  selector: 'app-colaboradores',
  imports: [FormsModule, Alerta, Modal, ConfirmModal, PasswordInput],
  template: `
    <div class="mb-8 flex items-center justify-between">
      <div>
        <h2 class="text-lg font-bold text-gray-800 dark:text-white">Recursos Humanos</h2>
        <p class="text-xs text-gray-400">Cadastre colaboradores sem login, vincule a usuários existentes ou já crie o acesso na hora.</p>
      </div>
      @if (auth.temPermissao('colaboradores:gerenciar')) { <button class="btn-primary" type="button" (click)="abrir()">+ Novo Colaborador</button> }
    </div>
    <app-alerta [texto]="erro()" />
    <div class="mt-4 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
      @for (c of itens(); track c.id) {
        <div class="card rounded-[32px] p-6">
          <div class="mb-4 flex items-start justify-between">
            <div class="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-xl font-black text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400">{{ (c.nome || '?').charAt(0) }}</div>
            <div class="flex items-center gap-2">
              <span class="rounded-full px-2.5 py-1 text-[10px] font-bold"
                    [class]="c.temLogin ? 'bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-300' : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400'">
                {{ c.temLogin ? 'Com login' : 'Sem login' }}
              </span>
              @if (auth.temPermissao('colaboradores:gerenciar')) {
                <button class="p-1.5 text-gray-300 transition-colors hover:text-emerald-600 dark:hover:text-emerald-400" type="button" [attr.aria-label]="'Editar ' + c.nome" (click)="editar(c)">
                  <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>
                </button>
                <button class="p-1.5 text-gray-300 transition-colors hover:text-red-500" type="button" [attr.aria-label]="'Remover ' + c.nome" (click)="pedirRemocao(c)">
                  <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6"/></svg>
                </button>
              }
            </div>
          </div>
          <h3 class="text-lg font-black leading-tight text-gray-800 dark:text-white">{{ c.nome }}</h3>
          <span class="text-[10px] font-black uppercase tracking-widest text-emerald-500">{{ c.funcao }}</span>
          @if (c.email) { <p class="mt-0.5 text-[11px] text-gray-400">{{ c.email }}</p> }
          <div class="mt-5 space-y-2 border-t border-gray-50 pt-4 dark:border-gray-800">
            <div class="flex justify-between text-xs"><span class="text-gray-400">Jornada</span><span class="font-bold dark:text-gray-300">{{ hora(c.horaInicioExpediente) }} - {{ hora(c.horaFimExpediente) }}</span></div>
            <div class="flex justify-between text-xs"><span class="text-gray-400">Semanal</span><span class="font-bold dark:text-gray-300">{{ c.cargaSemanalHoras }}h</span></div>
          </div>
        </div>
      } @empty { <p class="text-sm text-gray-400">Nenhum colaborador cadastrado.</p> }
    </div>

    @if (aberto()) {
      <app-modal [titulo]="editandoId() ? 'Editar Colaborador' : 'Novo Colaborador'"
                 subtitulo="Defina a função, jornada e se este colaborador terá conta de acesso ao sistema."
                 (fechar)="aberto.set(false)">
        <form class="space-y-4" (ngSubmit)="salvar()">
          <!-- Modo de acesso ao sistema -->
          @if (auth.temPermissao('usuarios:gerenciar') || auth.temPermissao('usuarios:ver')) {
            <div class="rounded-2xl border border-gray-100 bg-gray-50/70 p-3.5 dark:border-gray-800 dark:bg-gray-800/40">
              <p class="label mb-2">Acesso ao Sistema (Login)</p>
              <div class="grid grid-cols-1 gap-2" [class]="auth.temPermissao('usuarios:gerenciar') && !jaTemLogin() ? 'sm:grid-cols-3' : 'sm:grid-cols-2'">
                <button type="button" (click)="mudarModoAcesso('sem_login')"
                        class="rounded-xl border px-2.5 py-2 text-[11px] font-bold transition-colors"
                        [class]="modoAcesso() === 'sem_login' ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' : 'border-gray-200 bg-white text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300'">
                  Sem login
                </button>
                <button type="button" (click)="mudarModoAcesso('existente')"
                        [disabled]="!usuariosDisponiveis().length"
                        class="rounded-xl border px-2.5 py-2 text-[11px] font-bold transition-colors disabled:opacity-45"
                        [class]="modoAcesso() === 'existente' ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' : 'border-gray-200 bg-white text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300'">
                  Usuário existente ({{ usuariosDisponiveis().length }})
                </button>
                @if (auth.temPermissao('usuarios:gerenciar') && !jaTemLogin()) {
                  <button type="button" (click)="mudarModoAcesso('criar')"
                          class="rounded-xl border px-2.5 py-2 text-[11px] font-bold transition-colors"
                          [class]="modoAcesso() === 'criar' ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' : 'border-gray-200 bg-white text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300'">
                    + Criar acesso agora
                  </button>
                }
              </div>

              @if (modoAcesso() === 'existente') {
                <div class="mt-3">
                  <label class="label" for="usrBusca">Pesquisar usuário sem vínculo (puxa o nome automaticamente)</label>
                  @if (usuarioSelecionado(); as sel) {
                    <div class="flex items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50/70 px-3.5 py-2.5 dark:border-emerald-800 dark:bg-emerald-950/40">
                      <div class="flex min-w-0 items-center gap-2.5">
                        <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-xs font-black text-white">
                          {{ (sel.nome || '?').charAt(0).toUpperCase() }}
                        </div>
                        <div class="min-w-0">
                          <p class="truncate text-xs font-bold text-gray-800 dark:text-white">{{ sel.nome }}</p>
                          <p class="truncate text-[11px] text-emerald-700 dark:text-emerald-300">{{ sel.email }} · {{ rotuloPerfil(sel.perfil) }}</p>
                        </div>
                      </div>
                      <button type="button"
                              (click)="limparUsuarioSelecionado()"
                              class="shrink-0 rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-bold text-gray-600 transition-colors hover:border-red-300 hover:text-red-500 dark:border-emerald-800 dark:bg-gray-900 dark:text-gray-300">
                        Trocar
                      </button>
                    </div>
                  } @else {
                    <div class="relative">
                      <svg class="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>
                      <input id="usrBusca"
                             type="text"
                             autocomplete="off"
                             class="input pl-10!"
                             name="usrBusca"
                             role="combobox"
                             [attr.aria-expanded]="dropdownUsrAberto()"
                             aria-controls="usrBuscaLista"
                             aria-autocomplete="list"
                             [ngModel]="buscaUsr()"
                             (ngModelChange)="aoDigitarBuscaUsr($event)"
                             (focus)="abrirDropdownUsr()"
                             (blur)="fecharDropdownUsr()"
                             (keydown)="aoTeclarBuscaUsr($event)"
                             placeholder="Digite o nome ou e-mail do usuário…" />
                      @if (buscaUsr()) {
                        <button type="button"
                                (mousedown)="$event.preventDefault(); aoDigitarBuscaUsr('')"
                                aria-label="Limpar busca"
                                class="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
                          <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
                        </button>
                      }
                      @if (dropdownUsrAberto()) {
                        <ul id="usrBuscaLista" role="listbox"
                            class="absolute left-0 right-0 z-30 mt-1.5 max-h-48 overflow-y-auto rounded-2xl border border-gray-200 bg-white p-1.5 shadow-xl dark:border-gray-700 dark:bg-gray-900">
                          @for (u of usuariosDisponiveisFiltrados(); track u.id; let idx = $index) {
                            <li role="option" [attr.aria-selected]="indiceUsrAtivo() === idx">
                              <button type="button"
                                      (mousedown)="$event.preventDefault(); selecionarUsuario(u)"
                                      (mouseenter)="indiceUsrAtivo.set(idx)"
                                      class="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors"
                                      [class]="indiceUsrAtivo() === idx ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200' : 'text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800'">
                                <div class="flex min-w-0 items-center gap-2.5">
                                  <span class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-[11px] font-black text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                                    {{ (u.nome || '?').charAt(0).toUpperCase() }}
                                  </span>
                                  <div class="min-w-0">
                                    <p class="truncate text-xs font-bold">{{ u.nome }}</p>
                                    <p class="truncate text-[10px] text-gray-400">{{ u.email }}</p>
                                  </div>
                                </div>
                                <span class="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-bold text-gray-500 dark:bg-gray-800 dark:text-gray-400">{{ rotuloPerfil(u.perfil) }}</span>
                              </button>
                            </li>
                          } @empty {
                            <li class="px-3 py-4 text-center text-xs text-gray-400">
                              Nenhum usuário sem vínculo encontrado para "{{ buscaUsr() }}".
                            </li>
                          }
                        </ul>
                      }
                    </div>
                  }
                </div>
              }

              @if (modoAcesso() === 'criar') {
                <div class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div class="sm:col-span-2">
                    <label class="label" for="acEmail">E-mail de acesso</label>
                    <input id="acEmail" class="input" type="email" name="acEmail" [(ngModel)]="f.acessoEmail" required placeholder="colaborador@empresa.com.br" />
                  </div>
                  <div>
                    <label class="label" for="acSenha">Senha inicial</label>
                    <app-password-input inputId="acSenha" name="acSenha" [(valor)]="f.acessoSenha" [required]="true" [minlength]="6" placeholder="Mín. 6 chars + número" autocomplete="new-password" />
                  </div>
                  <div>
                    <label class="label" for="acPerfil">Perfil de acesso</label>
                    <select id="acPerfil" class="input" name="acPerfil" [(ngModel)]="f.acessoPerfil">
                      @for (p of perfis; track p.id) { <option [value]="p.id">{{ p.rotulo }}</option> }
                    </select>
                  </div>
                </div>
              }
            </div>
          }

          <div>
            <label class="label" for="nomeCol">Nome completo</label>
            <input id="nomeCol" class="input" name="nomeCol" [(ngModel)]="f.nome" required placeholder="Ex.: Marcos Silva" />
          </div>

          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div><label class="label" for="fn">Função</label><select id="fn" class="input" name="fn" [(ngModel)]="f.funcao">@for (x of funcoes; track x) { <option>{{ x }}</option> }</select></div>
            <div><label class="label" for="hi">Início do expediente (h)</label><input id="hi" class="input" type="number" min="0" max="23" name="hi" [(ngModel)]="f.horaInicioExpediente" required /></div>
          </div>
          <p class="text-[11px] text-gray-400">Jornada: 8h (Ajudante, Técnico, Engenheiro) ou 6h (Estagiário). O fim do expediente é calculado.</p>
          <app-alerta [texto]="erroModal()" />
          <button class="btn-primary w-full justify-center" type="submit" [disabled]="salvando()">
            {{ salvando() ? 'Salvando…' : (modoAcesso() === 'criar' ? 'Salvar colaborador e criar acesso' : (editandoId() ? 'Atualizar colaborador' : 'Salvar colaborador')) }}
          </button>
        </form>
      </app-modal>
    }

    @if (alvoRemocao(); as c) {
      <app-confirmar titulo="Remover colaborador"
                     [mensagem]="'Remover ' + c.nome + ' da equipe? Se houver usuário vinculado, o acesso dele é mantido.'"
                     [carregando]="removendo()"
                     (cancelar)="alvoRemocao.set(null)"
                     (confirmar)="confirmarRemocao()" />
    }`,
})
export class Colaboradores {
  private api = inject(Api);
  auth = inject(Auth);
  funcoes = FUNCOES;
  perfis = PERFIS;
  hora = pad;
  itens = signal<Colaborador[]>([]);
  usuarios = signal<Usuario[]>([]);
  erro = signal(''); erroModal = signal('');
  aberto = signal(false); salvando = signal(false);
  editandoId = signal<string | null>(null);
  jaTemLogin = signal(false);
  modoAcesso = signal<ModoAcesso>('sem_login');
  buscaUsr = signal('');
  dropdownUsrAberto = signal(false);
  indiceUsrAtivo = signal(0);
  usuarioSelecionado = signal<Usuario | null>(null);
  alvoRemocao = signal<Colaborador | null>(null);
  removendo = signal(false);
  f: any = {};

  // Usuários da empresa ainda não vinculados a outro colaborador (ou o próprio usuário já vinculado ao editado).
  usuariosDisponiveis = computed(() => {
    const editId = this.editandoId();
    const usados = new Set(this.itens().filter((c) => c.id !== editId && c.user_id).map((c) => c.user_id));
    return this.usuarios().filter((u) => !usados.has(u.id) && (!u.colaborador || u.colaborador.id === editId));
  });

  usuariosDisponiveisFiltrados = computed(() => {
    const q = this.buscaUsr().trim().toLowerCase();
    const lista = this.usuariosDisponiveis();
    if (!q) return lista;
    return lista.filter((u) =>
      u.nome.toLowerCase().includes(q)
      || u.email.toLowerCase().includes(q)
      || this.rotuloPerfil(u.perfil).toLowerCase().includes(q),
    );
  });

  rotuloPerfil(id: string) { return PERFIS.find((p) => p.id === id)?.rotulo ?? id; }

  constructor() { this.carregar(); }

  carregar() {
    this.api.list<Colaborador>('colaboradores').subscribe({ next: (r) => this.itens.set(r), error: (e) => this.erro.set(mensagemErro(e)) });
    if (this.auth.temPermissao('usuarios:ver')) this.api.list<Usuario>('usuarios').subscribe({ next: (r) => this.usuarios.set(r), error: () => {} });
  }

  abrir() {
    this.editandoId.set(null);
    this.jaTemLogin.set(false);
    this.limparEstadoAutocompleteUsr();
    this.modoAcesso.set('sem_login');
    this.f = { nome: '', user_id: '', funcao: 'Técnico', horaInicioExpediente: 8, acessoEmail: '', acessoSenha: '', acessoPerfil: 'TECNICO_CAMPO' };
    this.erroModal.set(''); this.aberto.set(true);
  }

  editar(c: Colaborador) {
    this.editandoId.set(c.id);
    this.jaTemLogin.set(c.temLogin);
    this.limparEstadoAutocompleteUsr();
    this.modoAcesso.set(c.temLogin ? 'existente' : 'sem_login');
    if (c.user_id) {
      const atual = this.usuarios().find((u) => u.id === c.user_id) ?? null;
      this.usuarioSelecionado.set(atual);
    }
    this.f = {
      nome: c.nome ?? '',
      user_id: c.user_id ?? '',
      funcao: c.funcao,
      horaInicioExpediente: c.horaInicioExpediente,
      acessoEmail: '',
      acessoSenha: '',
      acessoPerfil: 'TECNICO_CAMPO',
    };
    this.erroModal.set(''); this.aberto.set(true);
  }

  private limparEstadoAutocompleteUsr() {
    this.buscaUsr.set('');
    this.dropdownUsrAberto.set(false);
    this.indiceUsrAtivo.set(0);
    this.usuarioSelecionado.set(null);
  }

  mudarModoAcesso(m: ModoAcesso) {
    this.modoAcesso.set(m);
    if (m === 'existente') {
      if (!this.usuarioSelecionado()) {
        this.buscaUsr.set('');
        this.indiceUsrAtivo.set(0);
        this.dropdownUsrAberto.set(true);
      }
    } else {
      this.f.user_id = '';
      this.limparEstadoAutocompleteUsr();
    }
  }

  abrirDropdownUsr() {
    this.indiceUsrAtivo.set(0);
    this.dropdownUsrAberto.set(true);
  }

  fecharDropdownUsr() {
    this.dropdownUsrAberto.set(false);
  }

  aoDigitarBuscaUsr(valor: string) {
    this.buscaUsr.set(valor);
    this.indiceUsrAtivo.set(0);
    this.dropdownUsrAberto.set(true);
  }

  selecionarUsuario(u: Usuario) {
    this.usuarioSelecionado.set(u);
    this.f.user_id = u.id;
    if (u.nome) this.f.nome = u.nome;
    this.buscaUsr.set(u.nome);
    this.dropdownUsrAberto.set(false);
    this.erroModal.set('');
  }

  limparUsuarioSelecionado() {
    this.usuarioSelecionado.set(null);
    this.f.user_id = '';
    this.buscaUsr.set('');
    this.indiceUsrAtivo.set(0);
    this.dropdownUsrAberto.set(true);
  }

  aoTeclarBuscaUsr(ev: KeyboardEvent) {
    const lista = this.usuariosDisponiveisFiltrados();
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      this.dropdownUsrAberto.set(true);
      if (lista.length) this.indiceUsrAtivo.set((this.indiceUsrAtivo() + 1) % lista.length);
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      this.dropdownUsrAberto.set(true);
      if (lista.length) this.indiceUsrAtivo.set((this.indiceUsrAtivo() - 1 + lista.length) % lista.length);
    } else if (ev.key === 'Enter' && this.dropdownUsrAberto()) {
      ev.preventDefault();
      const escolhido = lista[this.indiceUsrAtivo()];
      if (escolhido) this.selecionarUsuario(escolhido);
    } else if (ev.key === 'Escape') {
      this.dropdownUsrAberto.set(false);
    }
  }

  salvar() {
    if (this.modoAcesso() === 'existente' && !this.f.user_id) {
      this.erroModal.set('Pesquise e selecione um usuário sem vínculo na lista.');
      return;
    }
    this.salvando.set(true); this.erroModal.set('');
    const id = this.editandoId();
    const corpo: any = {
      nome: this.f.nome,
      funcao: this.f.funcao,
      horaInicioExpediente: Number(this.f.horaInicioExpediente),
    };

    if (this.modoAcesso() === 'sem_login') {
      corpo.user_id = null;
    } else if (this.modoAcesso() === 'existente') {
      corpo.user_id = this.f.user_id || null;
    } else if (this.modoAcesso() === 'criar') {
      corpo.criarUsuario = {
        email: this.f.acessoEmail,
        senha: this.f.acessoSenha,
        perfil: this.f.acessoPerfil,
      };
    }

    const req = id ? this.api.update('colaboradores', id, corpo) : this.api.create('colaboradores', corpo);
    req.subscribe({
      next: () => { this.aberto.set(false); this.salvando.set(false); this.carregar(); },
      error: (e) => { this.erroModal.set(mensagemErro(e)); this.salvando.set(false); },
    });
  }

  pedirRemocao(c: Colaborador) { this.alvoRemocao.set(c); }

  confirmarRemocao() {
    const c = this.alvoRemocao();
    if (!c) return;
    this.removendo.set(true);
    this.api.remove('colaboradores', c.id).subscribe({
      next: () => { this.removendo.set(false); this.alvoRemocao.set(null); this.carregar(); },
      error: (e) => { this.removendo.set(false); this.alvoRemocao.set(null); this.erro.set(mensagemErro(e)); },
    });
  }
}
