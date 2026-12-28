import { HttpClient } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { mensagemErro } from '../core/api';
import { AuthBackdrop } from '../shared/auth-backdrop';
import { Alerta, PasswordInput } from '../shared/ui';

interface InfoTokenSenha {
  valido: boolean;
  tipo: 'DEFINIR' | 'REDEFINIR';
  nome: string;
  emailMascarado: string;
  expiraEm: string;
}

@Component({
  selector: 'app-definir-senha',
  imports: [FormsModule, RouterLink, AuthBackdrop, Alerta, PasswordInput],
  template: `
    <app-auth-backdrop>
      @if (validando()) {
        <p class="py-6 text-center text-xs text-slate-400">Validando link de acesso…</p>
      } @else if (concluido()) {
        <div class="space-y-4">
          <div class="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs leading-relaxed text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
            <p class="font-bold">Tudo certo!</p>
            <p class="mt-1">{{ mensagemSucesso() }}</p>
          </div>
          <button type="button" (click)="irParaLogin()" class="btn-primary w-full justify-center py-2.5!">
            Ir para o login
          </button>
        </div>
      } @else if (erroToken()) {
        <div class="space-y-4">
          <app-alerta [texto]="erroToken()" />
          <div class="flex flex-col gap-2">
            <a routerLink="/esqueci-senha" class="btn-primary w-full justify-center py-2.5! text-center">Solicitar novo link</a>
            <a routerLink="/login" class="text-center text-xs font-bold text-slate-500 hover:underline">Voltar ao login</a>
          </div>
        </div>
      } @else if (info(); as i) {
        <form class="space-y-4" (ngSubmit)="salvar()">
          <div>
            <h1 class="text-xl font-extrabold text-slate-900 dark:text-white">
              {{ i.tipo === 'DEFINIR' ? 'Defina sua senha de acesso' : 'Crie uma nova senha' }}
            </h1>
            <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Olá, <strong class="text-slate-800 dark:text-white">{{ i.nome }}</strong>
              (<span class="font-mono">{{ i.emailMascarado }}</span>).
            </p>
          </div>

          <div>
            <label class="label" for="novaSenha">Nova senha</label>
            <app-password-input inputId="novaSenha" name="novaSenha" [(valor)]="senha"
                                [required]="true" [minlength]="8" autocomplete="new-password"
                                placeholder="Mínimo 8 caracteres" />
            <div class="mt-2 space-y-1">
              <div class="grid grid-cols-4 gap-1">
                @for (n of [1, 2, 3, 4]; track n) {
                  <div class="h-1.5 rounded-full transition-colors"
                       [class]="forca().nivel >= n ? forca().cor : 'bg-slate-200 dark:bg-slate-800'"></div>
                }
              </div>
              <p class="text-[10px] font-semibold text-slate-400">Força: {{ forca().rotulo }}</p>
            </div>
          </div>

          <div>
            <label class="label" for="confSenha">Confirmar nova senha</label>
            <app-password-input inputId="confSenha" name="confSenha" [(valor)]="confirmacao"
                                [required]="true" [minlength]="8" autocomplete="new-password"
                                placeholder="Repita a nova senha" />
          </div>

          <app-alerta [texto]="erro()" />

          <button type="submit" class="btn-primary w-full justify-center py-2.5!" [disabled]="salvando()">
            {{ salvando() ? 'Salvando senha…' : (i.tipo === 'DEFINIR' ? 'Salvar senha e ativar acesso' : 'Redefinir minha senha') }}
          </button>
        </form>
      }
    </app-auth-backdrop>
  `,
})
export class DefinirSenhaPage implements OnInit {
  private http = inject(HttpClient);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  token = '';
  validando = signal(true);
  info = signal<InfoTokenSenha | null>(null);
  erroToken = signal('');
  erro = signal('');
  salvando = signal(false);
  concluido = signal(false);
  mensagemSucesso = signal('');

  senha = signal('');
  confirmacao = signal('');

  forca = computed(() => {
    const s = this.senha();
    if (!s) return { nivel: 0, rotulo: 'Digite sua senha', cor: 'bg-slate-300' };
    let pts = 0;
    if (s.length >= 8) pts++;
    if (/[A-Z]/.test(s) && /[a-z]/.test(s)) pts++;
    if (/\d/.test(s)) pts++;
    if (/[^A-Za-z0-9]/.test(s) || s.length >= 12) pts++;
    if (pts <= 1) return { nivel: 1, rotulo: 'Fraca', cor: 'bg-red-500' };
    if (pts === 2) return { nivel: 2, rotulo: 'Razoável', cor: 'bg-amber-500' };
    if (pts === 3) return { nivel: 3, rotulo: 'Boa', cor: 'bg-emerald-500' };
    return { nivel: 4, rotulo: 'Forte', cor: 'bg-emerald-600' };
  });

  ngOnInit() {
    this.token = this.route.snapshot.paramMap.get('token') ?? '';
    if (!this.token) {
      this.validando.set(false);
      this.erroToken.set('Link de senha ausente ou inválido.');
      return;
    }
    this.http.get<InfoTokenSenha>(`/api/auth/token-senha/${encodeURIComponent(this.token)}`).subscribe({
      next: (r) => { this.info.set(r); this.validando.set(false); },
      error: (e) => { this.erroToken.set(mensagemErro(e)); this.validando.set(false); },
    });
  }

  salvar() {
    this.erro.set('');
    if (this.senha().length < 8) {
      this.erro.set('A senha deve ter no mínimo 8 caracteres.');
      return;
    }
    if (this.senha() !== this.confirmacao()) {
      this.erro.set('As senhas digitadas não conferem.');
      return;
    }
    this.salvando.set(true);
    this.http.post<{ message: string }>('/api/auth/definir-senha', {
      token: this.token,
      senha: this.senha(),
    }).subscribe({
      next: (r) => {
        this.salvando.set(false);
        this.concluido.set(true);
        this.mensagemSucesso.set(r.message);
      },
      error: (e) => {
        this.salvando.set(false);
        this.erro.set(mensagemErro(e));
      },
    });
  }

  irParaLogin() {
    this.router.navigateByUrl('/login');
  }
}
