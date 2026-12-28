import { HttpClient } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { mensagemErro } from '../core/api';
import { DocumentosLegaisResposta } from '../core/models';
import { Alerta } from '../shared/ui';

type AbaLegal = 'termos' | 'privacidade' | 'dpa';

@Component({
  selector: 'app-legal',
  imports: [RouterLink, Alerta],
  template: `
    <div class="min-h-screen bg-gray-50 px-4 py-8 text-gray-800 dark:bg-gray-950 dark:text-gray-100 sm:px-6 lg:px-8">
      <div class="mx-auto max-w-4xl space-y-6">
        <header class="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-gray-100 bg-white p-6 shadow-sm dark:border-gray-800 dark:bg-gray-900">
          <div class="flex items-center gap-3">
            <img src="logo.png" alt="Opt.en Fleet" class="h-11 w-11 rounded-xl bg-gray-50 object-contain p-1 dark:bg-gray-800" />
            <div>
              <h1 class="text-lg font-black text-gray-900 dark:text-white">Central Jurídica & Compliance LGPD</h1>
              <p class="text-xs text-gray-400">Opten Fleet · Opten Solution · Documentos oficiais versionados</p>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <a routerLink="/login" class="rounded-xl border border-gray-200 px-3.5 py-2 text-xs font-bold text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800">
              Acessar sistema
            </a>
            <a routerLink="/" class="btn-primary py-2!">Página inicial</a>
          </div>
        </header>

        <app-alerta [texto]="erro()" />

        <!-- Abas dos 3 documentos -->
        <div class="flex flex-wrap gap-2">
          <button type="button" (click)="aba.set('termos')"
                  class="rounded-2xl px-4 py-2.5 text-xs font-extrabold transition"
                  [class]="aba() === 'termos' ? 'bg-emerald-600 text-white shadow' : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300'">
            Termos de Uso
          </button>
          <button type="button" (click)="aba.set('privacidade')"
                  class="rounded-2xl px-4 py-2.5 text-xs font-extrabold transition"
                  [class]="aba() === 'privacidade' ? 'bg-emerald-600 text-white shadow' : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300'">
            Política de Privacidade (LGPD)
          </button>
          <button type="button" (click)="aba.set('dpa')"
                  class="rounded-2xl px-4 py-2.5 text-xs font-extrabold transition"
                  [class]="aba() === 'dpa' ? 'bg-emerald-600 text-white shadow' : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300'">
            Acordo de Processamento de Dados (DPA)
          </button>
        </div>

        @if (docAtual(); as doc) {
          <article class="card space-y-5 p-6 sm:p-8">
            <div class="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 pb-4 dark:border-gray-800">
              <div>
                <h2 class="text-xl font-black text-gray-900 dark:text-white">{{ doc.titulo }}</h2>
                <p class="mt-1 text-xs text-gray-400">Versão ativa: <strong class="text-gray-700 dark:text-gray-200">{{ doc.versao }}</strong></p>
              </div>
              <div class="rounded-xl bg-gray-50 px-3 py-2 text-right font-mono text-[10px] text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                <p class="font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">Integridade SHA-256</p>
                <p class="mt-0.5 break-all">{{ doc.hashDocumento.slice(0, 24) }}…</p>
              </div>
            </div>

            <div class="whitespace-pre-line text-sm leading-relaxed text-gray-700 dark:text-gray-300">
              {{ doc.conteudo }}
            </div>

            <footer class="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-4 text-xs text-gray-400 dark:border-gray-800">
              <span>Encarregado pelo Tratamento de Dados (DPO): <strong class="text-gray-700 dark:text-gray-200">{{ docs()?.dpoEmail }}</strong></span>
              <span>Conformidade LGPD · Lei nº 13.709/2018</span>
            </footer>
          </article>
        } @else if (!erro()) {
          <p class="text-sm text-gray-400">Carregando documentos legais…</p>
        }
      </div>
    </div>
  `,
})
export class LegalPage implements OnInit {
  private http = inject(HttpClient);
  private route = inject(ActivatedRoute);

  docs = signal<DocumentosLegaisResposta | null>(null);
  erro = signal('');
  aba = signal<AbaLegal>('termos');

  docAtual = computed(() => {
    const d = this.docs();
    if (!d) return null;
    if (this.aba() === 'privacidade') return d.politicaPrivacidade;
    if (this.aba() === 'dpa') return d.dpa;
    return d.termosUso;
  });

  ngOnInit() {
    const param = (this.route.snapshot.paramMap.get('doc') || '').toLowerCase();
    if (param === 'privacidade' || param === 'dpa' || param === 'termos') {
      this.aba.set(param);
    }
    this.http.get<DocumentosLegaisResposta>('/api/legal/documentos-ativos').subscribe({
      next: (r) => this.docs.set(r),
      error: (e) => this.erro.set(mensagemErro(e)),
    });
  }
}
