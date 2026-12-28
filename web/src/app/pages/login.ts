import { HttpClient } from '@angular/common/http';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Auth } from '../core/auth';
import { mensagemErro } from '../core/api';
import { Alerta, Modal, PasswordInput } from '../shared/ui';

type ModoLogin = 'login' | 'onboarding' | 'convite';
type DocLegal = { versao: string; conteudo: string };

@Component({
  selector: 'app-login',
  imports: [FormsModule, Alerta, Modal, PasswordInput],
  template: `
    <div class="flex min-h-screen items-center justify-center bg-[#F9FBF9] p-4 dark:bg-gray-950">
      <form class="card animate-fadeIn w-full max-w-md space-y-5 p-8 sm:p-10" (ngSubmit)="enviar()">
        <div class="text-center">
          <img src="logo.png" alt="Opt.en" class="mx-auto mb-3 h-14" />
          <h1 class="text-2xl font-bold dark:text-white">Opt.en <span class="text-base font-light text-emerald-500">Fleet</span></h1>
          <p class="mt-1 text-xs text-gray-400">
            @switch (modo()) {
              @case ('login') { Acesse sua empresa ou o Painel Opten Solution }
              @case ('onboarding') { Cadastre sua empresa ({{ diasTrial() }} dias grátis) }
              @case ('convite') { Ative seu acesso por convite }
            }
          </p>
        </div>

        @if (modo() !== 'convite') {
          <div class="grid grid-cols-2 gap-2 rounded-2xl bg-gray-100 p-1 text-xs font-bold dark:bg-gray-800">
            <button type="button" (click)="trocarModo('login')"
                    class="rounded-xl py-2 transition-colors"
                    [class]="modo() === 'login' ? 'bg-white text-gray-900 shadow-sm dark:bg-gray-900 dark:text-white' : 'text-gray-500'">
              Entrar
            </button>
            <button type="button" (click)="trocarModo('onboarding')"
                    class="rounded-xl py-2 transition-colors"
                    [class]="modo() === 'onboarding' ? 'bg-white text-gray-900 shadow-sm dark:bg-gray-900 dark:text-white' : 'text-gray-500'">
              Nova Empresa
            </button>
          </div>
        }

        @if (modo() === 'login') {
          <div><label class="label" for="email">E-mail</label><input id="email" class="input" type="email" name="email" [(ngModel)]="email" required autocomplete="username" /></div>
          <div>
            <div class="flex items-center justify-between">
              <label class="label" for="senha">Senha</label>
              <a routerLink="/esqueci-senha" class="mb-1 text-[11px] font-bold text-emerald-600 hover:underline dark:text-emerald-400">Esqueci minha senha</a>
            </div>
            <app-password-input inputId="senha" name="senha" [(valor)]="senha" [required]="true" [minlength]="6" autocomplete="current-password" />
          </div>
        }

        @if (modo() === 'onboarding') {
          <div><label class="label" for="emp">Nome da empresa</label><input id="emp" class="input" name="emp" [(ngModel)]="nomeFantasia" required placeholder="Solar Energia Ltda" /></div>
          <div><label class="label" for="cnpj">CNPJ (opcional)</label><input id="cnpj" class="input" name="cnpj" [(ngModel)]="cnpj" placeholder="00.000.000/0001-00" /></div>
          <div><label class="label" for="nome">Nome do administrador</label><input id="nome" class="input" name="nome" [(ngModel)]="nomeAdmin" required /></div>
          <div><label class="label" for="email2">E-mail corporativo</label><input id="email2" class="input" type="email" name="email2" [(ngModel)]="email" required autocomplete="username" /></div>
          <div>
            <label class="label" for="senha2">Senha</label>
            <app-password-input inputId="senha2" name="senha2" [(valor)]="senha" [required]="true" [minlength]="8" autocomplete="new-password" />
            <p class="mt-1 text-[11px] text-gray-400">Mínimo 8 caracteres, com ao menos um número.</p>
          </div>
          <label class="flex items-start gap-2.5 text-xs text-gray-600 dark:text-gray-300">
            <input type="checkbox" name="aceite" [(ngModel)]="aceiteTermos" class="mt-0.5 accent-emerald-600" required />
            <span>
              Li e concordo com os
              <button type="button" class="font-bold text-emerald-600 hover:underline" (click)="abrirLegal('termos')">Termos de Uso</button>
              e a
              <button type="button" class="font-bold text-emerald-600 hover:underline" (click)="abrirLegal('privacidade')">Política de Privacidade (LGPD)</button>.
            </span>
          </label>
        }

        @if (modo() === 'convite') {
          <div><label class="label" for="tok">Código do convite</label><input id="tok" class="input font-mono text-xs" name="tok" [(ngModel)]="tokenConvite" required /></div>
          <div>
            <label class="label" for="senha3">Defina sua senha</label>
            <app-password-input inputId="senha3" name="senha3" [(valor)]="senha" [required]="true" [minlength]="6" autocomplete="new-password" />
          </div>
          <label class="flex items-start gap-2.5 text-xs text-gray-600 dark:text-gray-300">
            <input type="checkbox" name="aceiteC" [(ngModel)]="aceiteTermos" class="mt-0.5 accent-emerald-600" required />
            <span>
              Aceito os <button type="button" class="font-bold text-emerald-600 hover:underline" (click)="abrirLegal('termos')">Termos de Uso</button>
              e a <button type="button" class="font-bold text-emerald-600 hover:underline" (click)="abrirLegal('privacidade')">Política de Privacidade</button>.
            </span>
          </label>
        }

        <app-alerta [texto]="erro()" />
        <app-alerta [texto]="info()" tipo="aviso" />

        <button class="btn-primary w-full justify-center" type="submit" [disabled]="enviando()">
          @switch (modo()) {
            @case ('login') { {{ enviando() ? 'Entrando…' : 'Entrar' }} }
            @case ('onboarding') { {{ enviando() ? 'Criando empresa…' : 'Criar conta empresarial' }} }
            @case ('convite') { {{ enviando() ? 'Ativando…' : 'Ativar minha conta' }} }
          }
        </button>

        @if (modo() === 'convite') {
          <button type="button" class="w-full text-center text-xs font-bold text-emerald-600 hover:underline" (click)="trocarModo('login')">Voltar para login</button>
        }

        <div class="flex justify-center gap-4 pt-2 text-[11px] text-gray-400">
          <button type="button" class="hover:text-emerald-600" (click)="abrirLegal('termos')">Termos de Uso</button>
          <span>·</span>
          <button type="button" class="hover:text-emerald-600" (click)="abrirLegal('privacidade')">Privacidade (LGPD)</button>
        </div>
      </form>
    </div>

    @if (modalLegal(); as doc) {
      <app-modal [titulo]="doc.titulo" (fechar)="modalLegal.set(null)">
        <pre class="whitespace-pre-wrap font-sans text-xs leading-relaxed text-gray-600 dark:text-gray-300">{{ doc.conteudo }}</pre>
        <p class="mt-4 text-[10px] font-bold uppercase tracking-widest text-gray-400">Versão vigente: {{ doc.versao }}</p>
      </app-modal>
    }`,
})
export class Login implements OnInit {
  private auth = inject(Auth);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private http = inject(HttpClient);

  modo = signal<ModoLogin>('login');
  enviando = signal(false);
  erro = signal('');
  info = signal('');
  diasTrial = signal(14);
  docs = signal<{ termosUso: DocLegal; politicaPrivacidade: DocLegal } | null>(null);
  modalLegal = signal<{ titulo: string; versao: string; conteudo: string } | null>(null);

  email = '';
  senha = '';
  nomeFantasia = '';
  cnpj = '';
  nomeAdmin = '';
  aceiteTermos = false;
  tokenConvite = '';

  ngOnInit() {
    const qp = this.route.snapshot.queryParamMap;
    if (qp.get('motivo') === 'inatividade') {
      this.info.set('Sua sessão foi encerrada automaticamente por inatividade. Faça login novamente.');
    }
    const conv = qp.get('convite');
    if (conv) {
      this.tokenConvite = conv;
      this.modo.set('convite');
    }

    this.http.get<any>('/api/legal/documentos-ativos').subscribe({
      next: (r) => {
        this.docs.set({ termosUso: r.termosUso, politicaPrivacidade: r.politicaPrivacidade });
        if (r.diasTrialPadrao) this.diasTrial.set(r.diasTrialPadrao);
      },
      error: () => {},
    });
  }

  trocarModo(m: ModoLogin) {
    this.modo.set(m);
    this.erro.set('');
    this.info.set('');
  }

  abrirLegal(tipo: 'termos' | 'privacidade') {
    const d = this.docs();
    if (!d) return;
    if (tipo === 'termos') {
      this.modalLegal.set({ titulo: 'Termos de Uso — Opten Fleet', ...d.termosUso });
    } else {
      this.modalLegal.set({ titulo: 'Política de Privacidade e DPA (LGPD)', ...d.politicaPrivacidade });
    }
  }

  enviar() {
    this.erro.set('');
    this.info.set('');
    this.enviando.set(true);
    const falha = (e: unknown) => { this.erro.set(mensagemErro(e)); this.enviando.set(false); };

    if (this.modo() === 'login') {
      this.auth.login(this.email, this.senha).subscribe({
        next: (r) => this.router.navigateByUrl(r.usuario.escopo === 'OPTEN_ADMIN' ? '/admin' : '/dashboard'),
        error: falha,
      });
    } else if (this.modo() === 'onboarding') {
      this.auth.onboardingEmpresa({
        nomeFantasia: this.nomeFantasia,
        cnpj: this.cnpj,
        nomeAdmin: this.nomeAdmin,
        email: this.email,
        senha: this.senha,
        aceiteTermos: this.aceiteTermos,
      }).subscribe({
        next: () => this.router.navigateByUrl('/dashboard'),
        error: falha,
      });
    } else {
      this.auth.aceitarConvite({
        token: this.tokenConvite,
        senha: this.senha,
        aceiteTermos: this.aceiteTermos,
      }).subscribe({
        next: () => {
          this.enviando.set(false);
          this.modo.set('login');
          this.senha = '';
          this.info.set('Convite aceito! Agora entre com seu e-mail e senha.');
        },
        error: falha,
      });
    }
  }
}
