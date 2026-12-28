import { HttpClient } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { mensagemErro } from '../core/api';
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
  imports: [FormsModule, RouterLink, Alerta, PasswordInput],
  template: `
    <div class="flex min-h-screen items-center justify-center bg-[#F9FBF9] p-4 dark:bg-gray-950">
      <div class="w-full max-w-md space-y-5 rounded-[32px] border border-gray-100 bg-white p-8 shadow-xl dark:border-gray-800 dark:bg-gray-900 sm:p-10">
        <div class="flex items-center gap-3">
          <img src="logo.png" alt="Opt.en Fleet" class="h-11 w-11 rounded-xl object-contain" />
          <div>
            <span class="block text-xl font-extrabold leading-none text-gray-800 dark:text-white">
              Opt.en <span class="font-light text-emerald-500">Fleet</span>
            </span>
            <span class="text-[10px] font-bold uppercase tracking-widest text-gray-400">Segurança de Conta</span>
          </div>
        </div>

        @if (validando()) {
          <p class="py-6 text-center text-xs text-gray-400">Validando link de segurança…</p>
        } @else if (concluido()) {
          <div class="space-y-4">
            <div class="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs leading-relaxed text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
              <p class="font-bold">Tudo certo!</p>
              <p class="mt-1">{{ mensagemSucesso() }}</p>
            </div>
            <button type="button" (click)="irParaLogin()" class="btn-primary w-full justify-center">
              Ir para o login
            </button>
          </div>
        } @else if (erroToken()) {
          <div class="space-y-4">
            <app-alerta [texto]="erroToken()" />
            <div class="flex flex-col gap-2">
              <a routerLink="/esqueci-senha" class="btn-primary w-full justify-center text-center">Solicitar novo link</a>
              <a routerLink="/login" class="text-center text-xs font-bold text-gray-500 hover:underline">Voltar ao login</a>
            </div>
          </div>
        } @else if (info(); as i) {
          <form class="space-y-4" (ngSubmit)="salvar()">
            <div>
              <h1 class="text-lg font-extrabold text-gray-900 dark:text-white">
                {{ i.tipo === 'DEFINIR' ? 'Defina sua senha de acesso' : 'Crie uma nova senha' }}
              </h1>
              <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">
                Olá, <strong class="text-gray-800 dark:text-white">{{ i.nome }}</strong>
                (<span class="font-mono">{{ i.emailMascarado }}</span>).
              </p>
            </div>

            <div>
              <label class="label" for="novaSenha">Nova senha</label>
              <app-password-input inputId="novaSenha" name="novaSenha" [(valor)]="senha"
                                  [required]="true" [minlength]="8" autocomplete="new-password"
                                  placeholder="Mínimo 8 caracteres" />
              <!-- Barra de força da senha -->
              <div class="mt-2 space-y-1">
                <div class="grid grid-cols-4 gap-1">
                  @for (n of [1, 2, 3, 4]; track n) {
                    <div class="h-1.5 rounded-full transition-colors"
                         [class]="forca().nivel >= n ? forca().cor : 'bg-gray-200 dark:bg-gray-800'"></div>
                  }
                </div>
                <p class="text-[10px] font-bold text-gray-400">Força: {{ forca().rotulo }}</p>
              </div>
            </div>

            <div>
              <label class="label" for="confSenha">Confirmar nova senha</label>
              <app-password-input inputId="confSenha" name="confSenha" [(valor)]="confirmacao"
                                  [required]="true" [minlength]="8" autocomplete="new-password"
                                  placeholder="Repita a nova senha" />
            </div>

            <app-alerta [texto]="erro()" />

            <button type="submit" class="btn-primary w-full justify-center" [disabled]="salvando()">
              {{ salvando() ? 'Salvando senha…' : (i.tipo === 'DEFINIR' ? 'Salvar senha e ativar acesso' : 'Redefinir minha senha') }}
            </button>
          </form>
        }
      </div>
    </div>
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
    if (!s) return { nivel: 0, rotulo: 'Digite sua senha', cor: 'bg-gray-300' };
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
