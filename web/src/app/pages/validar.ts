import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { mensagemErro } from '../core/api';
import { ValidacaoRelatorioPublica } from '../core/models';

@Component({
  selector: 'app-validar-relatorio',
  imports: [FormsModule, DatePipe, DecimalPipe, RouterLink],
  template: `
    <div class="min-h-screen bg-[#F9FBF9] px-4 py-10 dark:bg-gray-950">
      <div class="mx-auto max-w-2xl space-y-6">
        <!-- Cabeçalho público Opt.en -->
        <div class="flex flex-wrap items-center justify-between gap-4">
          <a routerLink="/" class="flex items-center gap-3">
            <img src="logo.png" alt="Opt.en Fleet" class="h-10 w-10 rounded-xl object-contain" />
            <div>
              <span class="block text-lg font-extrabold leading-none text-gray-900 dark:text-white">Opt.en <span class="font-light text-emerald-500">Fleet</span></span>
              <span class="text-[10px] font-bold uppercase tracking-widest text-gray-400">Validação Pública de Relatórios</span>
            </div>
          </a>
          <a routerLink="/login" class="rounded-xl border border-gray-200 bg-white px-4 py-2 text-xs font-bold text-gray-600 hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300">
            Acessar sistema
          </a>
        </div>

        <!-- Busca por código -->
        <form class="card p-6" (ngSubmit)="buscar()">
          <label class="label" for="codVal">Código de verificação do relatório</label>
          <div class="mt-1 flex flex-col gap-2.5 sm:flex-row">
            <input id="codVal" name="codVal" [(ngModel)]="codigoInput" required
                   placeholder="Ex.: OPT-2026-8F3A9C21"
                   class="input flex-1 font-mono uppercase" />
            <button type="submit" class="btn-primary w-full justify-center sm:w-auto" [disabled]="carregando()">
              {{ carregando() ? 'Verificando…' : 'Validar autenticidade' }}
            </button>
          </div>
          <p class="mt-2 text-[11px] text-gray-400">
            Digite o código impresso no rodapé do PDF ou escaneie o QR Code do documento. Apenas dados públicos de autenticidade são exibidos (em conformidade com a LGPD).
          </p>
        </form>

        <!-- Resultado: Inválido / Não encontrado -->
        @if (erro()) {
          <div class="rounded-3xl border border-red-200 bg-red-50 p-6 dark:border-red-900 dark:bg-red-950/30">
            <div class="flex items-start gap-3">
              <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-red-100 text-red-600 dark:bg-red-900/50 dark:text-red-300">
                <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/></svg>
              </div>
              <div>
                <h2 class="text-sm font-black text-red-700 dark:text-red-300">Documento não validado</h2>
                <p class="mt-1 text-xs text-red-600/90 dark:text-red-400">{{ erro() }}</p>
              </div>
            </div>
          </div>
        }

        <!-- Resultado: Documento Autêntico -->
        @if (resultado(); as r) {
          <div class="card overflow-hidden">
            <div class="flex flex-wrap items-center justify-between gap-3 px-6 py-5 text-white"
                 [class]="r.valido ? 'bg-emerald-600' : 'bg-red-600'">
              <div class="flex items-center gap-3">
                <div class="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/20">
                  <svg class="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    @if (r.valido) { <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/> }
                    @else { <circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/> }
                  </svg>
                </div>
                <div>
                  <h2 class="text-base font-black leading-tight">
                    {{ r.valido ? 'Relatório Autêntico e Íntegro' : 'Falha na Integridade Criptográfica' }}
                  </h2>
                  <p class="text-xs opacity-90">Assinatura verificada via {{ r.algoritmo }}</p>
                </div>
              </div>
              <span class="rounded-xl bg-black/20 px-3 py-1.5 font-mono text-xs font-bold">{{ r.codigo }}</span>
            </div>

            <div class="space-y-5 p-6">
              <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div class="rounded-2xl border border-gray-100 bg-gray-50/70 p-4 dark:border-gray-800 dark:bg-gray-800/40">
                  <p class="label mb-1">Empresa Emissora</p>
                  <p class="text-sm font-bold text-gray-800 dark:text-white">{{ r.empresa.nomeFantasia }}</p>
                  @if (r.empresa.cnpjMascarado) {
                    <p class="mt-0.5 font-mono text-[11px] text-gray-400">CNPJ: {{ r.empresa.cnpjMascarado }}</p>
                  }
                </div>
                <div class="rounded-2xl border border-gray-100 bg-gray-50/70 p-4 dark:border-gray-800 dark:bg-gray-800/40">
                  <p class="label mb-1">Emissão & Documento</p>
                  <p class="text-sm font-bold text-gray-800 dark:text-white">{{ r.titulo }}</p>
                  <p class="mt-0.5 text-[11px] text-gray-400">
                    Formato: <b>{{ r.formato === 'XLSX' ? 'Planilha Excel (.xlsx)' : 'PDF Assinado' }}</b> · Emitido em {{ r.emitidoEm | date: 'dd/MM/yyyy HH:mm:ss' }}
                  </p>
                </div>
              </div>

              <!-- Métricas públicas agregadas (sem PII) -->
              <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
                @if (r.resumoPublico.co2Kg !== undefined) {
                  <div class="rounded-2xl border border-gray-100 p-3.5 dark:border-gray-800">
                    <p class="label">CO₂ Emitido</p>
                    <p class="text-lg font-black text-gray-800 dark:text-white">{{ r.resumoPublico.co2Kg | number: '1.0-1' }} kg</p>
                  </div>
                }
                @if (r.resumoPublico.reducaoCo2Kg !== undefined) {
                  <div class="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3.5 dark:border-emerald-900 dark:bg-emerald-950/30">
                    <p class="label text-emerald-700 dark:text-emerald-400">CO₂ Evitado</p>
                    <p class="text-lg font-black text-emerald-700 dark:text-emerald-300">{{ r.resumoPublico.reducaoCo2Kg | number: '1.0-1' }} kg</p>
                  </div>
                }
                @if (r.resumoPublico.distanciaKm !== undefined) {
                  <div class="rounded-2xl border border-gray-100 p-3.5 dark:border-gray-800">
                    <p class="label">Distância Total</p>
                    <p class="text-lg font-black text-gray-800 dark:text-white">{{ r.resumoPublico.distanciaKm | number: '1.0-1' }} km</p>
                  </div>
                }
                @if (r.resumoPublico.colaboradores !== undefined) {
                  <div class="rounded-2xl border border-gray-100 p-3.5 dark:border-gray-800">
                    <p class="label">Colaboradores</p>
                    <p class="text-lg font-black text-gray-800 dark:text-white">{{ r.resumoPublico.colaboradores }}</p>
                  </div>
                }
                @if (r.resumoPublico.horasEmRotaNoMes !== undefined) {
                  <div class="rounded-2xl border border-gray-100 p-3.5 dark:border-gray-800">
                    <p class="label">Horas em Rota</p>
                    <p class="text-lg font-black text-gray-800 dark:text-white">{{ r.resumoPublico.horasEmRotaNoMes | number: '1.0-1' }} h</p>
                  </div>
                }
              </div>

              <!-- Prova criptográfica -->
              <div class="rounded-2xl border border-gray-200 bg-gray-50/80 p-4 text-[11px] dark:border-gray-800 dark:bg-gray-900/60">
                <p class="label mb-2">Prova Criptográfica</p>
                <div class="space-y-1 font-mono text-gray-600 dark:text-gray-300">
                  <p class="break-all"><span class="text-gray-400">SHA-256:</span> {{ r.hashSha256 }}</p>
                  <p><span class="text-gray-400">Chave Pública (Fingerprint):</span> {{ r.chavePublicaFingerprint }}</p>
                </div>
              </div>
            </div>
          </div>
        }
      </div>
    </div>`,
})
export class ValidarRelatorio implements OnInit {
  private http = inject(HttpClient);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  codigoInput = '';
  carregando = signal(false);
  resultado = signal<ValidacaoRelatorioPublica | null>(null);
  erro = signal('');

  ngOnInit() {
    const cod = this.route.snapshot.paramMap.get('codigo');
    if (cod) {
      this.codigoInput = cod.toUpperCase();
      this.consultar(this.codigoInput);
    }
  }

  buscar() {
    const limpo = this.codigoInput.trim().toUpperCase();
    if (!limpo) return;
    this.codigoInput = limpo;
    this.router.navigate(['/validar', limpo], { replaceUrl: true });
    this.consultar(limpo);
  }

  private consultar(codigo: string) {
    this.carregando.set(true);
    this.erro.set('');
    this.resultado.set(null);
    this.http.get<ValidacaoRelatorioPublica>(`/api/validar/${encodeURIComponent(codigo)}`).subscribe({
      next: (r) => { this.resultado.set(r); this.carregando.set(false); },
      error: (e) => { this.erro.set(mensagemErro(e)); this.carregando.set(false); },
    });
  }
}
