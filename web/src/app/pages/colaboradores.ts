import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, mensagemErro } from '../core/api';
import { Auth } from '../core/auth';
import { Colaborador, Usuario } from '../core/models';
import { Alerta, ConfirmModal, Modal } from '../shared/ui';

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
  imports: [FormsModule, Alerta, Modal, ConfirmModal],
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
              <div class="grid gap-2" [class]="auth.temPermissao('usuarios:gerenciar') && !jaTemLogin() ? 'grid-cols-3' : 'grid-cols-2'">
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
                  <label class="label" for="usr">Selecione o usuário (puxa o nome automaticamente)</label>
                  <select id="usr" class="input" name="usr" [(ngModel)]="f.user_id" (ngModelChange)="aoSelecionarUsuario($event)" required>
                    <option value="">Escolha um usuário…</option>
                    @for (u of usuariosDisponiveis(); track u.id) {
                      <option [value]="u.id">{{ u.nome }} — {{ u.email }} ({{ u.perfil }})</option>
                    }
                  </select>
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
                    <input id="acSenha" class="input" type="password" name="acSenha" [(ngModel)]="f.acessoSenha" required minlength="6" placeholder="Mín. 6 chars + número" />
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

          <div class="grid grid-cols-2 gap-4">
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
  alvoRemocao = signal<Colaborador | null>(null);
  removendo = signal(false);
  f: any = {};

  // Usuários da empresa ainda não vinculados a outro colaborador (ou o próprio usuário já vinculado ao editado).
  usuariosDisponiveis = computed(() => {
    const editId = this.editandoId();
    const usados = new Set(this.itens().filter((c) => c.id !== editId && c.user_id).map((c) => c.user_id));
    return this.usuarios().filter((u) => !usados.has(u.id));
  });

  constructor() { this.carregar(); }

  carregar() {
    this.api.list<Colaborador>('colaboradores').subscribe({ next: (r) => this.itens.set(r), error: (e) => this.erro.set(mensagemErro(e)) });
    if (this.auth.temPermissao('usuarios:ver')) this.api.list<Usuario>('usuarios').subscribe({ next: (r) => this.usuarios.set(r), error: () => {} });
  }

  abrir() {
    this.editandoId.set(null);
    this.jaTemLogin.set(false);
    this.modoAcesso.set('sem_login');
    this.f = { nome: '', user_id: '', funcao: 'Técnico', horaInicioExpediente: 8, acessoEmail: '', acessoSenha: '', acessoPerfil: 'TECNICO_CAMPO' };
    this.erroModal.set(''); this.aberto.set(true);
  }

  editar(c: Colaborador) {
    this.editandoId.set(c.id);
    this.jaTemLogin.set(c.temLogin);
    this.modoAcesso.set(c.temLogin ? 'existente' : 'sem_login');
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

  mudarModoAcesso(m: ModoAcesso) {
    this.modoAcesso.set(m);
    if (m === 'existente' && !this.f.user_id && this.usuariosDisponiveis().length) {
      this.f.user_id = this.usuariosDisponiveis()[0].id;
      this.aoSelecionarUsuario(this.f.user_id);
    }
    if (m === 'sem_login') {
      this.f.user_id = '';
    }
  }

  aoSelecionarUsuario(userId: string) {
    const u = this.usuariosDisponiveis().find((x) => x.id === userId);
    if (u?.nome) {
      this.f.nome = u.nome;
    }
  }

  salvar() {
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
