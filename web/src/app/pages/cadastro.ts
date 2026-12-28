import { HttpClient } from '@angular/common/http';
import { Component, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { mensagemErro } from '../core/api';
import { Auth } from '../core/auth';
import { AuthBackdrop } from '../shared/auth-backdrop';
import { TurnstileWidget } from '../shared/turnstile';
import { Alerta, Modal, PasswordInput } from '../shared/ui';

interface DocLegal { versao: string; conteudo: string }

@Component({
  selector: 'app-cadastro',
  imports: [FormsModule, RouterLink, AuthBackdrop, Alerta, Modal, PasswordInput, TurnstileWidget],
  template: `
    <app-auth-backdrop largura="largo">
      <form class="space-y-4" (ngSubmit)="criarConta()">
        <div>
          <h1 class="text-xl font-extrabold text-slate-900 dark:text-white">Crie sua conta gratuita</h1>
          <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Comece a otimizar sua frota em menos de 2 minutos. Sem cartão de crédito.
          </p>
        </div>

        <div class="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div class="sm:col-span-2">
            <label class="label" for="cadEmp">Nome da empresa</label>
            <input id="cadEmp" class="input" name="cadEmp" [(ngModel)]="nomeFantasia" required placeholder="Ex.: Solar Energia Ltda" />
          </div>
          <div>
            <label class="label" for="cadNome">Seu nome</label>
            <input id="cadNome" class="input" name="cadNome" [(ngModel)]="nomeAdmin" required placeholder="Seu nome completo" />
          </div>
          <div>
            <label class="label" for="cadCnpj">CNPJ (opcional)</label>
            <input id="cadCnpj" class="input" name="cadCnpj" [(ngModel)]="cnpj" placeholder="00.000.000/0001-00" />
          </div>
          <div class="sm:col-span-2">
            <label class="label" for="cadEmail">E-mail</label>
            <input id="cadEmail" class="input" type="email" name="cadEmail" [(ngModel)]="email" required autocomplete="email" placeholder="seuemail@exemplo.com" />
          </div>
          <div class="sm:col-span-2">
            <label class="label" for="cadSenha">Crie sua senha</label>
            <app-password-input inputId="cadSenha" name="cadSenha" [(valor)]="senha" [required]="true" [minlength]="8" autocomplete="new-password" placeholder="Mínimo 8 caracteres com número" />
          </div>
        </div>

        <label class="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300">
          <input type="checkbox" name="cadAceite" [(ngModel)]="aceiteTermos" class="mt-0.5 accent-emerald-600" required />
          <span>
            Concordo com os
            <button type="button" class="font-bold text-emerald-600 hover:underline dark:text-emerald-400" (click)="abrirLegal('termos')">Termos de Uso</button>
            e a
            <button type="button" class="font-bold text-emerald-600 hover:underline dark:text-emerald-400" (click)="abrirLegal('privacidade')">Política de Privacidade</button>.
          </span>
        </label>

        @if (mostrarCaptcha()) {
          <div class="pt-1">
            <app-turnstile [siteKey]="turnstileSiteKey()!" (tokenChange)="captchaToken.set($event)" />
          </div>
        }

        <app-alerta [texto]="erro()" />

        <button class="btn-primary w-full justify-center py-2.5!" type="submit" [disabled]="enviando()">
          <span>{{ enviando() ? 'Criando conta…' : 'Criar conta gratuita' }}</span>
          <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14m-7-7 7 7-7 7"/></svg>
        </button>

        <div class="border-t border-slate-100 pt-4 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          Já possui cadastro?
          <a routerLink="/login" class="font-bold text-emerald-600 hover:underline dark:text-emerald-400">Fazer login</a>
        </div>
      </form>
    </app-auth-backdrop>

    @if (modalLegal(); as doc) {
      <app-modal [titulo]="doc.titulo" (fechar)="modalLegal.set(null)">
        <pre class="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-600 dark:text-slate-300">{{ doc.conteudo }}</pre>
        <p class="mt-4 text-[10px] font-bold uppercase tracking-widest text-slate-400">Versão vigente: {{ doc.versao }}</p>
      </app-modal>
    }
  `,
})
export class CadastroPage implements OnInit {
  private auth = inject(Auth);
  private router = inject(Router);
  private http = inject(HttpClient);

  nomeFantasia = '';
  cnpj = '';
  nomeAdmin = '';
  email = '';
  senha = '';
  aceiteTermos = false;

  @ViewChild(TurnstileWidget) turnstile?: TurnstileWidget;

  enviando = signal(false);
  erro = signal('');
  docs = signal<{ termosUso: DocLegal; politicaPrivacidade: DocLegal } | null>(null);
  modalLegal = signal<{ titulo: string; versao: string; conteudo: string } | null>(null);
  turnstileSiteKey = signal<string | null>(null);
  captchaModo = signal<'desativado' | 'adaptativo' | 'sempre'>('adaptativo');
  captchaToken = signal('');

  mostrarCaptcha = computed(() => Boolean(this.turnstileSiteKey()) && this.captchaModo() !== 'desativado');

  ngOnInit() {
    this.http.get<any>('/api/legal/documentos-ativos').subscribe({
      next: (r) => {
        this.docs.set({ termosUso: r.termosUso, politicaPrivacidade: r.politicaPrivacidade });
        if (r.turnstileSiteKey) this.turnstileSiteKey.set(r.turnstileSiteKey);
        if (r.captchaModo) this.captchaModo.set(r.captchaModo);
      },
      error: () => {},
    });
  }

  abrirLegal(tipo: 'termos' | 'privacidade') {
    const d = this.docs();
    if (!d) return;
    if (tipo === 'termos') {
      this.modalLegal.set({ titulo: 'Termos de Uso — Opt.en Fleet', ...d.termosUso });
    } else {
      this.modalLegal.set({ titulo: 'Política de Privacidade', ...d.politicaPrivacidade });
    }
  }

  criarConta() {
    this.erro.set('');
    if (this.mostrarCaptcha() && !this.captchaToken()) {
      this.erro.set('Conclua a verificação anti-bot (CAPTCHA) para continuar.');
      return;
    }
    this.enviando.set(true);
    this.auth.onboardingEmpresa({
      nomeFantasia: this.nomeFantasia,
      cnpj: this.cnpj,
      nomeAdmin: this.nomeAdmin,
      email: this.email,
      senha: this.senha,
      aceiteTermos: this.aceiteTermos,
      captchaToken: this.captchaToken() || undefined,
    }).subscribe({
      next: () => this.router.navigateByUrl('/dashboard'),
      error: (e) => {
        this.erro.set(mensagemErro(e));
        this.enviando.set(false);
        this.turnstile?.reset();
      },
    });
  }
}
