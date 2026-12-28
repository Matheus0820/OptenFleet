import { HttpClient } from '@angular/common/http';
import { Component, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { mensagemErro } from '../core/api';
import { Auth } from '../core/auth';
import { AuthBackdrop } from '../shared/auth-backdrop';
import { TurnstileWidget } from '../shared/turnstile';
import { Alerta, Modal, PasswordInput } from '../shared/ui';

interface DocLegal { versao: string; conteudo: string }

@Component({
  selector: 'app-login',
  imports: [FormsModule, RouterLink, AuthBackdrop, Alerta, Modal, PasswordInput, TurnstileWidget],
  template: `
    <app-auth-backdrop>
      <form class="space-y-4" (ngSubmit)="enviar()">
        @if (modoConvite()) {
          <div>
            <h1 class="text-xl font-extrabold text-slate-900 dark:text-white">Ativar acesso por convite</h1>
            <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Defina sua senha pessoal para concluir a ativação.</p>
          </div>
          <div>
            <label class="label" for="tok">Código do convite</label>
            <input id="tok" class="input font-mono text-xs" name="tok" [(ngModel)]="tokenConvite" required />
          </div>
          <div>
            <label class="label" for="senha3">Defina sua senha</label>
            <app-password-input inputId="senha3" name="senha3" [(valor)]="senha" [required]="true" [minlength]="6" autocomplete="new-password" />
          </div>
          <label class="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300">
            <input type="checkbox" name="aceiteC" [(ngModel)]="aceiteTermos" class="mt-0.5 accent-emerald-600" required />
            <span>
              Concordo com os
              <button type="button" class="font-bold text-emerald-600 hover:underline dark:text-emerald-400" (click)="abrirLegal('termos')">Termos de Uso</button>
              e a
              <button type="button" class="font-bold text-emerald-600 hover:underline dark:text-emerald-400" (click)="abrirLegal('privacidade')">Política de Privacidade</button>.
            </span>
          </label>
        } @else {
          <div>
            <h1 class="text-xl font-extrabold text-slate-900 dark:text-white">Entrar na sua conta</h1>
            <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Informe seu e-mail e senha para acessar o painel.</p>
          </div>

          <div>
            <label class="label" for="email">E-mail</label>
            <input id="email" class="input" type="email" name="email" [(ngModel)]="email" required autocomplete="username" placeholder="seuemail@exemplo.com" />
          </div>

          <div>
            <div class="mb-1 flex items-center justify-between">
              <label class="label mb-0!" for="senha">Senha</label>
              <a routerLink="/esqueci-senha" class="text-[11px] font-bold text-emerald-600 hover:underline dark:text-emerald-400">Esqueci minha senha</a>
            </div>
            <app-password-input inputId="senha" name="senha" [(valor)]="senha" [required]="true" [minlength]="6" autocomplete="current-password" placeholder="Digite sua senha" />
          </div>
        }

        @if (mostrarCaptcha()) {
          <div class="pt-1">
            <app-turnstile [siteKey]="turnstileSiteKey()!" (tokenChange)="captchaToken.set($event)" />
          </div>
        }

        <app-alerta [texto]="erro()" />
        <app-alerta [texto]="info()" tipo="aviso" />

        <button class="btn-primary w-full justify-center py-2.5!" type="submit" [disabled]="enviando()">
          <span>{{ enviando() ? (modoConvite() ? 'Ativando…' : 'Entrando…') : (modoConvite() ? 'Ativar minha conta' : 'Entrar') }}</span>
          <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14m-7-7 7 7-7 7"/></svg>
        </button>

        @if (modoConvite()) {
          <button type="button" class="w-full text-center text-xs font-bold text-emerald-600 hover:underline dark:text-emerald-400" (click)="modoConvite.set(false)">
            Voltar para o login
          </button>
        } @else {
          <div class="border-t border-slate-100 pt-4 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            Ainda não tem conta?
            <a routerLink="/cadastro" class="font-bold text-emerald-600 hover:underline dark:text-emerald-400">Criar conta grátis</a>
          </div>
        }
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
export class Login implements OnInit {
  private auth = inject(Auth);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private http = inject(HttpClient);

  @ViewChild(TurnstileWidget) turnstile?: TurnstileWidget;

  modoConvite = signal(false);
  enviando = signal(false);
  erro = signal('');
  info = signal('');
  docs = signal<{ termosUso: DocLegal; politicaPrivacidade: DocLegal } | null>(null);
  modalLegal = signal<{ titulo: string; versao: string; conteudo: string } | null>(null);
  turnstileSiteKey = signal<string | null>(null);
  captchaModo = signal<'desativado' | 'adaptativo' | 'sempre'>('adaptativo');
  captchaToken = signal('');
  exigirCaptchaAdaptativo = signal(false);
  tentativasFalhas = 0;

  mostrarCaptcha = computed(() => {
    const key = this.turnstileSiteKey();
    const modo = this.captchaModo();
    if (!key || modo === 'desativado') return false;
    if (modo === 'sempre' || this.modoConvite()) return true;
    return this.exigirCaptchaAdaptativo();
  });

  email = '';
  senha = '';
  aceiteTermos = false;
  tokenConvite = '';

  ngOnInit() {
    const qp = this.route.snapshot.queryParamMap;
    if (qp.get('modo') === 'onboarding') {
      this.router.navigateByUrl('/cadastro');
      return;
    }
    if (qp.get('motivo') === 'inatividade') {
      this.info.set('Sua sessão foi encerrada automaticamente por inatividade. Faça login novamente.');
    }
    const conv = qp.get('convite');
    if (conv) {
      this.tokenConvite = conv;
      this.modoConvite.set(true);
    }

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

  enviar() {
    this.erro.set('');
    this.info.set('');
    if (this.mostrarCaptcha() && !this.captchaToken()) {
      this.erro.set('Conclua a verificação anti-bot (CAPTCHA) para continuar.');
      return;
    }
    this.enviando.set(true);
    const falha = (e: unknown) => {
      const msg = mensagemErro(e);
      this.erro.set(msg);
      this.enviando.set(false);
      this.tentativasFalhas += 1;
      if (this.tentativasFalhas >= 2 || /captcha/i.test(msg)) {
        this.exigirCaptchaAdaptativo.set(true);
      }
      this.turnstile?.reset();
    };

    const token = this.captchaToken() || undefined;
    if (!this.modoConvite()) {
      this.auth.login(this.email, this.senha, token).subscribe({
        next: (r) => this.router.navigateByUrl(r.usuario.escopo === 'OPTEN_ADMIN' ? '/admin' : '/dashboard'),
        error: falha,
      });
    } else {
      this.auth.aceitarConvite({
        token: this.tokenConvite,
        senha: this.senha,
        aceiteTermos: this.aceiteTermos,
        captchaToken: token,
      }).subscribe({
        next: () => {
          this.enviando.set(false);
          this.modoConvite.set(false);
          this.senha = '';
          this.info.set('Convite aceito! Agora entre com seu e-mail e senha.');
        },
        error: falha,
      });
    }
  }
}
