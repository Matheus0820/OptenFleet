import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, mensagemErro } from '../core/api';
import { Auth } from '../core/auth';
import { ConviteUsuario, Usuario } from '../core/models';
import { Alerta, ConfirmModal, Modal } from '../shared/ui';

const PERFIS = [
  { id: 'ADMIN_EMPRESA', rotulo: 'Admin da Empresa' },
  { id: 'GESTOR_OPERACOES', rotulo: 'Gestor de Operações' },
  { id: 'FINANCEIRO_ESG', rotulo: 'Financeiro / ESG' },
  { id: 'TECNICO_CAMPO', rotulo: 'Técnico de Campo' },
];

@Component({
  selector: 'app-usuarios',
  imports: [FormsModule, DatePipe, Alerta, Modal, ConfirmModal],
  template: `
    <div class="mb-6 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="text-lg font-bold text-gray-800 dark:text-white">Usuários & Permissões</h2>
        <p class="text-xs text-gray-400">Gerencie acessos, perfis, permissões granulares e convites da sua empresa.</p>
      </div>
      @if (auth.temPermissao('usuarios:gerenciar')) {
        <div class="flex gap-2">
          <button class="btn-dark" type="button" (click)="abrirConvite()">+ Convidar por Link</button>
          <button class="btn-primary" type="button" (click)="abrirNovo()">+ Novo Usuário</button>
        </div>
      }
    </div>

    <app-alerta [texto]="erro()" />
    <app-alerta [texto]="aviso()" tipo="aviso" />

    <div class="card mt-4 overflow-x-auto">
      <table class="w-full min-w-[720px] text-left text-sm">
        <thead class="bg-gray-50 text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:bg-gray-800">
          <tr><th class="th">Usuário</th><th class="th">Perfil</th><th class="th">Permissões</th><th class="th">Status</th><th class="th text-center">Ações</th></tr>
        </thead>
        <tbody class="divide-y divide-gray-50 dark:divide-gray-800">
          @for (u of usuarios(); track u.id) {
            <tr class="hover:bg-gray-50/50 dark:hover:bg-gray-800/50">
              <td class="px-6 py-4 font-bold dark:text-white">{{ u.nome }}<span class="block text-[11px] font-normal text-gray-400">{{ u.email }}</span></td>
              <td class="px-6 py-4"><span class="badge">{{ rotuloPerfil(u.perfil) }}</span></td>
              <td class="px-6 py-4 text-xs text-gray-500 dark:text-gray-400">{{ u.permissoes.length }} permissões</td>
              <td class="px-6 py-4">
                <span class="rounded-full px-2.5 py-1 text-[10px] font-bold"
                      [class]="u.ativo !== false ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300' : 'bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-300'">
                  {{ u.ativo !== false ? 'Ativo' : 'Desativado' }}
                </span>
              </td>
              <td class="px-6 py-4 text-center">
                @if (auth.temPermissao('usuarios:gerenciar')) {
                  <div class="inline-flex items-center gap-1">
                    <button class="p-2 text-gray-400 hover:text-emerald-600" type="button" [attr.aria-label]="'Editar ' + u.nome" (click)="editar(u)">
                      <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>
                    </button>
                    @if (u.id !== auth.usuario()?.id) {
                      <button class="p-2 text-red-300 hover:text-red-500" type="button" [attr.aria-label]="'Remover ' + u.nome" (click)="alvoRemocao.set(u)">
                        <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6"/></svg>
                      </button>
                    }
                  </div>
                }
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>

    @if (convites().length) {
      <div class="card mt-6 p-6">
        <h3 class="mb-3 text-sm font-bold text-gray-800 dark:text-white">Convites pendentes ({{ convites().length }})</h3>
        <div class="divide-y divide-gray-50 text-xs dark:divide-gray-800">
          @for (c of convites(); track c.id) {
            <div class="flex items-center justify-between py-3">
              <div>
                <p class="font-bold dark:text-white">{{ c.nome }} <span class="font-normal text-gray-400">({{ c.email }})</span></p>
                <p class="text-[11px] text-gray-400">{{ rotuloPerfil(c.perfil) }} · expira em {{ c.expiraEm | date: 'dd/MM HH:mm' }}</p>
              </div>
              @if (auth.temPermissao('usuarios:gerenciar')) {
                <button type="button" class="text-xs font-bold text-red-500 hover:underline" (click)="cancelarConvite(c.id)">Cancelar</button>
              }
            </div>
          }
        </div>
      </div>
    }

    @if (aberto()) {
      <app-modal [titulo]="editandoId() ? 'Editar Usuário e Permissões' : 'Novo Usuário'" (fechar)="aberto.set(false)">
        <form class="space-y-4" (ngSubmit)="salvar()">
          <div class="grid grid-cols-2 gap-4">
            <div class="col-span-2"><label class="label" for="un">Nome</label><input id="un" class="input" name="un" [(ngModel)]="f.nome" required /></div>
            <div class="col-span-2"><label class="label" for="ue">E-mail</label><input id="ue" class="input" type="email" name="ue" [(ngModel)]="f.email" required /></div>
            <div>
              <label class="label" for="up">Perfil base</label>
              <select id="up" class="input" name="up" [(ngModel)]="f.perfil" (ngModelChange)="aoMudarPerfil($event)">
                @for (p of perfis; track p.id) { <option [value]="p.id">{{ p.rotulo }}</option> }
              </select>
            </div>
            <div>
              <label class="label" for="us">{{ editandoId() ? 'Nova senha (opcional)' : 'Senha inicial' }}</label>
              <input id="us" class="input" type="password" name="us" [(ngModel)]="f.senha" [required]="!editandoId()" minlength="6" />
            </div>
          </div>

          @if (editandoId()) {
            <label class="flex items-center gap-2 text-xs font-semibold text-gray-600 dark:text-gray-300">
              <input type="checkbox" name="uat" [(ngModel)]="f.ativo" class="accent-emerald-600" />
              Usuário ativo (desmarque para bloquear acesso sem apagar histórico)
            </label>
          }

          <div>
            <p class="label mb-2">Permissões granulares</p>
            <div class="grid max-h-44 grid-cols-2 gap-2 overflow-y-auto rounded-2xl border border-gray-100 p-3 dark:border-gray-800">
              @for (perm of catalogo(); track perm) {
                <label class="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
                  <input type="checkbox" [checked]="f.permissoes.includes(perm)" (change)="alternarPermissao(perm)" class="accent-emerald-600" />
                  <span class="font-mono text-[11px]">{{ perm }}</span>
                </label>
              }
            </div>
          </div>

          <app-alerta [texto]="erroModal()" />
          <button class="btn-primary w-full justify-center" type="submit" [disabled]="salvando()">{{ salvando() ? 'Salvando…' : (editandoId() ? 'Atualizar usuário' : 'Criar usuário') }}</button>
        </form>
      </app-modal>
    }

    @if (modalConvite()) {
      <app-modal titulo="Convidar Usuário por Link" (fechar)="modalConvite.set(false)">
        @if (linkGerado()) {
          <div class="space-y-4">
            <p class="text-sm text-gray-600 dark:text-gray-300">Envie este link para o convidado definir a própria senha (válido por 72h):</p>
            <div class="rounded-xl bg-gray-50 p-3 font-mono text-xs break-all dark:bg-gray-800">{{ linkGerado() }}</div>
            <button type="button" class="btn-primary w-full justify-center" (click)="copiarLink()">Copiar link de convite</button>
          </div>
        } @else {
          <form class="space-y-4" (ngSubmit)="enviarConvite()">
            <div><label class="label" for="cn">Nome</label><input id="cn" class="input" name="cn" [(ngModel)]="fc.nome" required /></div>
            <div><label class="label" for="ce">E-mail</label><input id="ce" class="input" type="email" name="ce" [(ngModel)]="fc.email" required /></div>
            <div>
              <label class="label" for="cp">Perfil de acesso</label>
              <select id="cp" class="input" name="cp" [(ngModel)]="fc.perfil">
                @for (p of perfis; track p.id) { <option [value]="p.id">{{ p.rotulo }}</option> }
              </select>
            </div>
            <app-alerta [texto]="erroModal()" />
            <button class="btn-primary w-full justify-center" type="submit" [disabled]="salvando()">{{ salvando() ? 'Gerando…' : 'Gerar link de convite' }}</button>
          </form>
        }
      </app-modal>
    }

    @if (alvoRemocao(); as u) {
      <app-confirmar titulo="Remover usuário"
                     [mensagem]="'Deseja remover o acesso de ' + u.nome + ' (' + u.email + ')?'"
                     [carregando]="removendo()"
                     (cancelar)="alvoRemocao.set(null)"
                     (confirmar)="confirmarRemocao()" />
    }`,
})
export class Usuarios {
  private api = inject(Api);
  auth = inject(Auth);
  perfis = PERFIS;
  usuarios = signal<Usuario[]>([]);
  convites = signal<ConviteUsuario[]>([]);
  catalogo = signal<string[]>([]);
  mapaPerfis = signal<Record<string, string[]>>({});
  erro = signal(''); aviso = signal(''); erroModal = signal('');
  aberto = signal(false); modalConvite = signal(false); salvando = signal(false);
  editandoId = signal<string | null>(null);
  alvoRemocao = signal<Usuario | null>(null); removendo = signal(false);
  linkGerado = signal('');

  f: any = { nome: '', email: '', perfil: 'TECNICO_CAMPO', senha: '', ativo: true, permissoes: [] as string[] };
  fc = { nome: '', email: '', perfil: 'TECNICO_CAMPO' };

  constructor() {
    this.carregar();
    this.api.get<{ permissoes: string[]; perfis: Record<string, string[]> }>('usuarios/permissoes/catalogo').subscribe({
      next: (r) => { this.catalogo.set(r.permissoes); this.mapaPerfis.set(r.perfis); },
      error: () => {},
    });
  }

  rotuloPerfil(id: string) { return PERFIS.find((p) => p.id === id)?.rotulo ?? id; }

  carregar() {
    this.api.list<Usuario>('usuarios').subscribe({ next: (r) => this.usuarios.set(r), error: (e) => this.erro.set(mensagemErro(e)) });
    this.api.list<ConviteUsuario>('usuarios/convites').subscribe({ next: (r) => this.convites.set(r), error: () => {} });
  }

  abrirNovo() {
    this.editandoId.set(null);
    this.f = { nome: '', email: '', perfil: 'TECNICO_CAMPO', senha: '', ativo: true, permissoes: [...(this.mapaPerfis()['TECNICO_CAMPO'] ?? [])] };
    this.erroModal.set(''); this.aberto.set(true);
  }

  editar(u: Usuario) {
    this.editandoId.set(u.id);
    this.f = { nome: u.nome, email: u.email, perfil: u.perfil, senha: '', ativo: u.ativo !== false, permissoes: [...(u.permissoes ?? [])] };
    this.erroModal.set(''); this.aberto.set(true);
  }

  aoMudarPerfil(perfil: string) {
    this.f.permissoes = [...(this.mapaPerfis()[perfil] ?? [])];
  }

  alternarPermissao(perm: string) {
    const lista: string[] = this.f.permissoes;
    this.f.permissoes = lista.includes(perm) ? lista.filter((p) => p !== perm) : [...lista, perm];
  }

  salvar() {
    this.salvando.set(true); this.erroModal.set('');
    const id = this.editandoId();
    const corpo: any = { nome: this.f.nome, email: this.f.email, perfil: this.f.perfil, permissoes: this.f.permissoes };
    if (this.f.senha) corpo.senha = this.f.senha;
    if (id) corpo.ativo = this.f.ativo;

    const req = id ? this.api.update('usuarios', id, corpo) : this.api.create('usuarios', corpo);
    req.subscribe({
      next: () => { this.aberto.set(false); this.salvando.set(false); this.carregar(); },
      error: (e) => { this.erroModal.set(mensagemErro(e)); this.salvando.set(false); },
    });
  }

  abrirConvite() {
    this.fc = { nome: '', email: '', perfil: 'TECNICO_CAMPO' };
    this.linkGerado.set(''); this.erroModal.set(''); this.modalConvite.set(true);
  }

  enviarConvite() {
    this.salvando.set(true); this.erroModal.set('');
    this.api.create<ConviteUsuario>('usuarios/convites', this.fc).subscribe({
      next: (r) => {
        this.salvando.set(false);
        this.linkGerado.set(`${window.location.origin}${r.linkConvite}`);
        this.carregar();
      },
      error: (e) => { this.erroModal.set(mensagemErro(e)); this.salvando.set(false); },
    });
  }

  copiarLink() {
    navigator.clipboard?.writeText(this.linkGerado());
    this.aviso.set('Link de convite copiado para a área de transferência.');
    this.modalConvite.set(false);
  }

  cancelarConvite(id: string) {
    this.api.remove('usuarios/convites', id).subscribe({ next: () => this.carregar(), error: (e) => this.erro.set(mensagemErro(e)) });
  }

  confirmarRemocao() {
    const u = this.alvoRemocao();
    if (!u) return;
    this.removendo.set(true);
    this.api.remove('usuarios', u.id).subscribe({
      next: () => { this.removendo.set(false); this.alvoRemocao.set(null); this.carregar(); },
      error: (e) => { this.removendo.set(false); this.alvoRemocao.set(null); this.erro.set(mensagemErro(e)); },
    });
  }
}
