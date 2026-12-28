import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { mensagemErro } from '../core/api';
import { Alerta } from '../shared/ui';

@Component({
  selector: 'app-esqueci-senha',
  imports: [FormsModule, RouterLink, Alerta],
  template: `
    <div class="flex min-h-screen items-center justify-center bg-[#F9FBF9] p-4 dark:bg-gray-950">
      <form class="w-full max-w-md space-y-5 rounded-[32px] border border-gray-100 bg-white p-8 shadow-xl dark:border-gray-800 dark:bg-gray-900 sm:p-10"
            (ngSubmit)="enviar()">
        <div class="flex items-center gap-3">
          <img src="logo.png" alt="Opt.en Fleet" class="h-11 w-11 rounded-xl object-contain" />
          <div>
            <span class="block text-xl font-extrabold leading-none text-gray-800 dark:text-white">
              Opt.en <span class="font-light text-emerald-500">Fleet</span>
            </span>
            <span class="text-[10px] font-bold uppercase tracking-widest text-gray-400">Recuperação de Acesso</span>
          </div>
        </div>

        <div>
          <h1 class="text-lg font-extrabold text-gray-900 dark:text-white">Esqueceu sua senha?</h1>
          <p class="mt-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
            Informe o e-mail da sua conta. Enviaremos um link seguro de uso único (válido por 1 hora) para você criar uma nova senha.
          </p>
        </div>

        @if (enviado()) {
          <div class="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs leading-relaxed text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
            <p class="font-bold">Verifique sua caixa de entrada</p>
            <p class="mt-1">{{ mensagemSucesso() }}</p>
            <p class="mt-2 text-[11px] opacity-80">Não encontrou? Confira a pasta de Spam ou tente novamente em alguns instantes.</p>
          </div>
        } @else {
          <div>
            <label class="label" for="emailRec">E-mail cadastrado</label>
            <input id="emailRec" class="input" type="email" name="emailRec"
                   [(ngModel)]="email" required autocomplete="email"
                   placeholder="voce@empresa.com.br" />
          </div>

          <app-alerta [texto]="erro()" />

          <button type="submit" class="btn-primary w-full justify-center" [disabled]="carregando()">
            {{ carregando() ? 'Enviando link…' : 'Enviar link de redefinição' }}
          </button>
        }

        <div class="border-t border-gray-100 pt-4 text-center dark:border-gray-800">
          <a routerLink="/login" class="text-xs font-bold text-emerald-600 hover:underline dark:text-emerald-400">
            ← Voltar para o login
          </a>
        </div>
      </form>
    </div>
  `,
})
export class EsqueciSenhaPage {
  private http = inject(HttpClient);

  email = '';
  carregando = signal(false);
  enviado = signal(false);
  erro = signal('');
  mensagemSucesso = signal('');

  enviar() {
    if (!this.email.trim()) return;
    this.carregando.set(true);
    this.erro.set('');
    this.http.post<{ message: string }>('/api/auth/esqueci-senha', { email: this.email.trim() }).subscribe({
      next: (r) => {
        this.carregando.set(false);
        this.enviado.set(true);
        this.mensagemSucesso.set(r.message);
      },
      error: (e) => {
        this.carregando.set(false);
        this.erro.set(mensagemErro(e));
      },
    });
  }
}
