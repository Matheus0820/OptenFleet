import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { mensagemErro } from '../core/api';
import { AuthBackdrop } from '../shared/auth-backdrop';
import { Alerta } from '../shared/ui';

@Component({
  selector: 'app-esqueci-senha',
  imports: [FormsModule, RouterLink, AuthBackdrop, Alerta],
  template: `
    <app-auth-backdrop>
      <form class="space-y-4" (ngSubmit)="enviar()">
        <div>
          <h1 class="text-xl font-extrabold text-slate-900 dark:text-white">Esqueceu sua senha?</h1>
          <p class="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Informe o e-mail da sua conta. Enviaremos um link seguro para você criar uma nova senha.
          </p>
        </div>

        @if (enviado()) {
          <div class="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs leading-relaxed text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
            <p class="font-bold">Verifique sua caixa de entrada</p>
            <p class="mt-1">{{ mensagemSucesso() }}</p>
            <p class="mt-2 text-[11px] opacity-80">Não encontrou? Confira a pasta de Spam ou tente novamente em instantes.</p>
          </div>
        } @else {
          <div>
            <label class="label" for="emailRec">E-mail</label>
            <input id="emailRec" class="input" type="email" name="emailRec"
                   [(ngModel)]="email" required autocomplete="email"
                   placeholder="seuemail@exemplo.com" />
          </div>

          <app-alerta [texto]="erro()" />

          <button type="submit" class="btn-primary w-full justify-center py-2.5!" [disabled]="carregando()">
            {{ carregando() ? 'Enviando link…' : 'Enviar link de redefinição' }}
          </button>
        }

        <div class="border-t border-slate-100 pt-4 text-center dark:border-slate-800">
          <a routerLink="/login" class="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 hover:underline dark:text-emerald-400">
            <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5m7 7-7-7 7-7"/></svg>
            Voltar para o login
          </a>
        </div>
      </form>
    </app-auth-backdrop>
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
