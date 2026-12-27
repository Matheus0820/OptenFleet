import { DatePipe, DecimalPipe, KeyValuePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, mensagemErro } from '../core/api';
import { Auth } from '../core/auth';
import { RelEmissoes, RelEquipe, RelatorioAssinadoItem } from '../core/models';
import { Alerta } from '../shared/ui';

type TipoPdf = 'EMISSOES' | 'EQUIPE' | 'COMPLETO';

@Component({
  selector: 'app-relatorios',
  imports: [DatePipe, DecimalPipe, KeyValuePipe, RouterLink, Alerta],
  template: `
    <div class="mb-6 flex flex-wrap items-center justify-between gap-4">
      <div>
        <h2 class="text-lg font-bold text-gray-800 dark:text-white">Relatórios Gerenciais & ESG</h2>
        <p class="text-xs text-gray-400">Exporte relatórios PDF com a identidade da sua empresa e assinatura digital verificável por QR Code.</p>
      </div>
      @if (auth.temPermissao('relatorios:exportar')) {
        <div class="flex flex-wrap gap-2">
          <button type="button" class="btn-dark" [disabled]="!!exportando()" (click)="exportarPdf('EMISSOES')">
            {{ exportando() === 'EMISSOES' ? 'Gerando PDF…' : 'PDF Emissões' }}
          </button>
          <button type="button" class="btn-dark" [disabled]="!!exportando()" (click)="exportarPdf('EQUIPE')">
            {{ exportando() === 'EQUIPE' ? 'Gerando PDF…' : 'PDF Equipe' }}
          </button>
          <button type="button" class="btn-primary" [disabled]="!!exportando()" (click)="exportarPdf('COMPLETO')">
            {{ exportando() === 'COMPLETO' ? 'Gerando PDF…' : 'Exportar PDF Completo Assinado' }}
          </button>
        </div>
      }
    </div>

    <app-alerta [texto]="erro()" />

    @if (ultimoEmitido(); as ult) {
      <div class="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-5 py-3.5 text-xs dark:border-emerald-800 dark:bg-emerald-950/30">
        <div>
          <p class="font-bold text-emerald-800 dark:text-emerald-300">Relatório PDF assinado digitalmente e baixado com sucesso!</p>
          <p class="mt-0.5 text-emerald-700/80 dark:text-emerald-400">
            Código de verificação: <b class="font-mono">{{ ult.codigo }}</b> · SHA-256: <span class="font-mono">{{ ult.hashSha256.slice(0, 16) }}…</span>
          </p>
        </div>
        <a [routerLink]="['/validar', ult.codigo]" target="_blank" rel="noopener"
           class="whitespace-nowrap rounded-xl bg-emerald-600 px-3.5 py-2 text-[11px] font-bold text-white hover:bg-emerald-700">
          Validar autenticidade →
        </a>
      </div>
    }

    <div class="mb-6 grid grid-cols-1 gap-6 md:grid-cols-2">
      <button type="button" (click)="aba.set('emissoes')" class="flex items-center justify-between rounded-[32px] p-8 text-left text-white transition-all hover:opacity-95"
              [style.background-color]="aba() === 'emissoes' ? 'var(--brand-secondary)' : '#111827'"
              [class]="aba() === 'emissoes' ? 'ring-4 ring-emerald-200/70 dark:ring-emerald-900' : ''">
        <div><h3 class="mb-1 text-lg font-bold">Relatório de Emissões & Custos</h3><p class="text-xs opacity-80">Pegada de carbono, combustível e CO₂ evitado por mês.</p></div><span aria-hidden="true">→</span>
      </button>
      <button type="button" (click)="aba.set('equipe')" class="card flex items-center justify-between rounded-[32px] p-8 text-left transition-all"
              [class]="aba() === 'equipe' ? 'ring-4 ring-emerald-200/70 dark:ring-emerald-900' : ''">
        <div><h3 class="mb-1 text-lg font-bold text-gray-800 dark:text-white">Relatório de Equipe</h3><p class="text-xs text-gray-400">Detalhamento de horas contratadas e produtividade.</p></div><span style="color: var(--brand-primary)" aria-hidden="true">→</span>
      </button>
    </div>

    @if (aba() === 'emissoes' && em(); as e) {
      <div class="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div class="card p-6"><p class="label">CO₂ emitido (total)</p><p class="text-3xl font-black dark:text-white">{{ e.totais.co2Kg | number: '1.0-1' }} kg</p></div>
        <div class="rounded-3xl p-6 text-white" style="background-color: var(--brand-primary)"><p class="text-[10px] font-black uppercase tracking-widest opacity-80">CO₂ evitado (total)</p><p class="text-3xl font-black">{{ e.totais.reducaoCo2Kg | number: '1.0-1' }} kg</p></div>
        <div class="card p-6"><p class="label">Distância (total)</p><p class="text-3xl font-black dark:text-white">{{ e.totais.distanciaKm | number: '1.0-1' }} km</p></div>
        <div class="card p-6">
          <p class="label">Custo est. combustível</p>
          <p class="text-3xl font-black dark:text-white">R$ {{ custoCombustivel() | number: '1.2-2' }}</p>
          <p class="mt-1 text-[10px] text-gray-400">Ref.: R$ {{ precoLitro() | number: '1.2-2' }}/L</p>
        </div>
      </div>
      <div class="card overflow-x-auto">
        <table class="w-full min-w-[640px] text-left text-sm">
          <thead class="bg-gray-50 text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:bg-gray-800"><tr><th class="th">Mês</th><th class="th">Rotas</th><th class="th">Distância</th><th class="th">Combustível</th><th class="th">CO₂</th><th class="th">Evitado</th></tr></thead>
          <tbody class="divide-y divide-gray-50 dark:divide-gray-800">
            @for (m of e.meses; track m.periodo) {
              <tr><td class="px-6 py-4 font-bold dark:text-white">{{ m.periodo }}</td><td class="px-6 py-4">{{ m.rotas }}</td><td class="px-6 py-4">{{ m.distanciaKm | number: '1.0-1' }} km</td>
                <td class="px-6 py-4">{{ m.litros | number: '1.0-1' }} L</td><td class="px-6 py-4 font-black" style="color: var(--brand-secondary)">{{ m.co2Kg | number: '1.0-1' }} kg</td><td class="px-6 py-4">{{ m.reducaoCo2Kg | number: '1.0-1' }} kg</td></tr>
            } @empty { <tr><td colspan="6" class="px-6 py-8 text-center text-gray-400">Sem rotas geradas.</td></tr> }
          </tbody>
        </table>
      </div>
    }

    @if (aba() === 'equipe' && eq(); as q) {
      <div class="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div class="card p-6"><p class="label">Colaboradores</p><p class="text-3xl font-black dark:text-white">{{ q.colaboradores }}</p></div>
        <div class="card p-6"><p class="label">Horas semanais contratadas</p><p class="text-3xl font-black dark:text-white">{{ q.horasSemanaisContratadas }} h</p></div>
        <div class="rounded-3xl p-6 text-white" style="background-color: var(--brand-primary)"><p class="text-[10px] font-black uppercase tracking-widest opacity-80">Horas em rota no mês</p><p class="text-3xl font-black">{{ q.horasEmRotaNoMes | number: '1.0-1' }} h</p></div>
      </div>
      <div class="card overflow-x-auto">
        <table class="w-full min-w-[560px] text-left text-sm">
          <thead class="bg-gray-50 text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:bg-gray-800"><tr><th class="th">Colaborador</th><th class="th">Função</th><th class="th">Jornada</th><th class="th">Carga semanal</th></tr></thead>
          <tbody class="divide-y divide-gray-50 dark:divide-gray-800">
            @for (d of q.detalhe; track d.nome + d.jornada) {
              <tr><td class="px-6 py-4 font-bold dark:text-white">{{ d.nome }}</td><td class="px-6 py-4"><span class="badge">{{ d.funcao }}</span></td><td class="px-6 py-4">{{ d.jornada }}</td><td class="px-6 py-4">{{ d.cargaSemanalHoras }} h</td></tr>
            } @empty { <tr><td colspan="4" class="px-6 py-8 text-center text-gray-400">Sem colaboradores.</td></tr> }
          </tbody>
        </table>
      </div>
      <p class="mt-3 text-[11px] text-gray-400">Por função: @for (f of q.porFuncao | keyvalue; track f.key) { {{ f.key }} ({{ f.value.colaboradores }}) · }</p>
    }

    <!-- Histórico de Relatórios Assinados Emitidos -->
    <div class="card mt-8 overflow-x-auto">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-gray-50 px-6 py-4 dark:border-gray-800">
        <div>
          <h3 class="text-sm font-bold text-gray-800 dark:text-white">Relatórios PDF Assinados Digitalmente</h3>
          <p class="text-[11px] text-gray-400">Cada documento recebe assinatura criptográfica Ed25519 + SHA-256 e código público de verificação.</p>
        </div>
        <span class="badge">{{ historico().length }} emitidos</span>
      </div>
      <table class="w-full min-w-[700px] text-left text-xs">
        <thead class="bg-gray-50 text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:bg-gray-800">
          <tr><th class="th">Emitido em</th><th class="th">Código</th><th class="th">Tipo</th><th class="th">Emissor</th><th class="th">Hash SHA-256</th><th class="th text-right">Verificação</th></tr>
        </thead>
        <tbody class="divide-y divide-gray-50 dark:divide-gray-800">
          @for (h of historico(); track h.id) {
            <tr class="hover:bg-gray-50/50 dark:hover:bg-gray-800/50">
              <td class="whitespace-nowrap px-6 py-3.5 text-gray-500 dark:text-gray-400">{{ h.emitidoEm | date: 'dd/MM/yy HH:mm' }}</td>
              <td class="whitespace-nowrap px-6 py-3.5 font-mono font-bold text-gray-800 dark:text-white">{{ h.codigo }}</td>
              <td class="px-6 py-3.5"><span class="badge">{{ rotuloTipo(h.tipo) }}</span></td>
              <td class="px-6 py-3.5 text-gray-600 dark:text-gray-300">{{ h.emitidoPorNome }}</td>
              <td class="px-6 py-3.5 font-mono text-[11px] text-gray-400" [title]="h.hashSha256">{{ h.hashSha256.slice(0, 18) }}…</td>
              <td class="px-6 py-3.5 text-right">
                <a [routerLink]="['/validar', h.codigo]" target="_blank" rel="noopener"
                   class="whitespace-nowrap rounded-xl border border-gray-200 px-3 py-1.5 text-[11px] font-bold text-gray-600 hover:border-emerald-400 hover:text-emerald-600 dark:border-gray-700 dark:text-gray-300">
                  Validar QR/Código
                </a>
              </td>
            </tr>
          } @empty {
            <tr><td colspan="6" class="px-6 py-8 text-center text-gray-400">Nenhum PDF assinado emitido ainda. Clique em "Exportar PDF Completo Assinado" acima.</td></tr>
          }
        </tbody>
      </table>
    </div>`,
})
export class Relatorios {
  private api = inject(Api);
  private http = inject(HttpClient);
  auth = inject(Auth);

  aba = signal<'emissoes' | 'equipe'>('emissoes');
  em = signal<RelEmissoes | null>(null);
  eq = signal<RelEquipe | null>(null);
  historico = signal<RelatorioAssinadoItem[]>([]);
  exportando = signal<TipoPdf | null>(null);
  ultimoEmitido = signal<{ codigo: string; hashSha256: string } | null>(null);
  erro = signal('');

  precoLitro = computed(() => this.auth.empresa()?.tarifas?.combustivelPorLitro ?? 6.19);
  custoCombustivel = computed(() => {
    const meses = this.em()?.meses ?? [];
    const litros = meses.reduce((t, m) => t + (m.litros ?? 0), 0);
    return litros * this.precoLitro();
  });

  constructor() {
    const falha = (e: unknown) => this.erro.set(mensagemErro(e));
    this.api.get<RelEmissoes>('relatorios/emissoes').subscribe({ next: (r) => this.em.set(r), error: falha });
    this.api.get<RelEquipe>('relatorios/equipe').subscribe({ next: (r) => this.eq.set(r), error: falha });
    this.carregarHistorico();
  }

  rotuloTipo(t: TipoPdf) {
    if (t === 'EMISSOES') return 'Emissões & Custos';
    if (t === 'EQUIPE') return 'Equipe';
    return 'Completo';
  }

  carregarHistorico() {
    this.api.list<RelatorioAssinadoItem>('relatorios/historico').subscribe({
      next: (r) => this.historico.set(r),
      error: () => {},
    });
  }

  exportarPdf(tipo: TipoPdf) {
    this.exportando.set(tipo);
    this.erro.set('');
    this.http.post('/api/relatorios/pdf', { tipo }, { observe: 'response', responseType: 'blob' }).subscribe({
      next: (resp) => {
        const blob = resp.body;
        const codigo = resp.headers.get('X-Opten-Codigo') || '';
        const hashSha256 = resp.headers.get('X-Opten-Hash-Sha256') || '';
        if (blob) {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `opten-relatorio-${tipo.toLowerCase()}-${(codigo || 'assinado').toLowerCase()}.pdf`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
        if (codigo) this.ultimoEmitido.set({ codigo, hashSha256 });
        this.exportando.set(null);
        this.carregarHistorico();
      },
      error: (e) => {
        this.erro.set(mensagemErro(e));
        this.exportando.set(null);
      },
    });
  }
}
