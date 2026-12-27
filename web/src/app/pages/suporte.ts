import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, mensagemErro } from '../core/api';
import { ChamadoSuporte } from '../core/models';
import { Alerta, Modal } from '../shared/ui';

@Component({
  selector: 'app-suporte',
  imports: [FormsModule, DatePipe, Alerta, Modal],
  template: `
    <div class="mb-6 flex items-center justify-between">
      <div>
        <h2 class="text-lg font-bold text-gray-800 dark:text-white">Central de Suporte Opten Solution</h2>
        <p class="text-xs text-gray-400">Abra chamados de suporte técnico, expansão de plano ou dúvidas operacionais.</p>
      </div>
      <button class="btn-primary" type="button" (click)="abrir()">+ Novo Chamado</button>
    </div>

    <app-alerta [texto]="erro()" />

    <div class="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-3">
      <div class="card divide-y divide-gray-50 overflow-hidden dark:divide-gray-800">
        @for (c of chamados(); track c.id) {
          <button type="button" (click)="selecionado.set(c)"
                  class="block w-full p-5 text-left transition-colors hover:bg-gray-50 dark:hover:bg-gray-800/50"
                  [class]="selecionado()?.id === c.id ? 'bg-emerald-50/50 dark:bg-emerald-900/20' : ''">
            <div class="flex items-center justify-between gap-2">
              <span class="badge">{{ c.status }}</span>
              <span class="text-[10px] text-gray-400">{{ c.updatedAt | date: 'dd/MM HH:mm' }}</span>
            </div>
            <p class="mt-2 font-bold text-gray-800 dark:text-white">{{ c.titulo }}</p>
            <p class="mt-0.5 text-[11px] text-gray-400">{{ c.categoria }} · Prioridade {{ c.prioridade }}</p>
          </button>
        } @empty {
          <p class="p-6 text-center text-sm text-gray-400">Nenhum chamado aberto ainda.</p>
        }
      </div>

      <div class="card p-6 lg:col-span-2">
        @if (selecionado(); as ch) {
          <div class="mb-4 border-b border-gray-100 pb-4 dark:border-gray-800">
            <div class="flex items-center justify-between">
              <h3 class="text-base font-bold dark:text-white">{{ ch.titulo }}</h3>
              <span class="badge">{{ ch.status }}</span>
            </div>
            <p class="mt-1 text-xs text-gray-400">{{ ch.categoria }} · Aberto por {{ ch.abertoPorNome }} em {{ ch.createdAt | date: 'dd/MM/yyyy HH:mm' }}</p>
          </div>
          <div class="max-h-80 space-y-3 overflow-y-auto pr-1">
            @for (m of ch.mensagens; track $index) {
              <div class="rounded-2xl p-4 text-sm"
                   [class]="m.escopoAutor === 'OPTEN_ADMIN' ? 'bg-emerald-50 dark:bg-emerald-900/20' : 'bg-gray-50 dark:bg-gray-800'">
                <div class="mb-1 flex justify-between text-[11px]">
                  <span class="font-bold" [class]="m.escopoAutor === 'OPTEN_ADMIN' ? 'text-emerald-700 dark:text-emerald-300' : 'text-gray-700 dark:text-gray-200'">
                    {{ m.autorNome }} {{ m.escopoAutor === 'OPTEN_ADMIN' ? '(Opten Solution)' : '' }}
                  </span>
                  <span class="text-gray-400">{{ m.criadaEm | date: 'dd/MM HH:mm' }}</span>
                </div>
                <p class="whitespace-pre-wrap text-gray-700 dark:text-gray-200">{{ m.texto }}</p>
              </div>
            }
          </div>
          <form class="mt-4 flex gap-2" (ngSubmit)="responder()">
            <input class="input flex-1" name="resp" [(ngModel)]="resposta" required placeholder="Escreva uma resposta…" />
            <button class="btn-primary" type="submit" [disabled]="enviando()">Enviar</button>
          </form>
        } @else {
          <p class="py-16 text-center text-sm text-gray-400">Selecione um chamado ao lado ou abra um novo.</p>
        }
      </div>
    </div>

    @if (aberto()) {
      <app-modal titulo="Abrir Chamado de Suporte" (fechar)="aberto.set(false)">
        <form class="space-y-4" (ngSubmit)="criar()">
          <div><label class="label" for="ct">Título</label><input id="ct" class="input" name="ct" [(ngModel)]="f.titulo" required placeholder="Ex.: Solicitar aumento de cota de veículos" /></div>
          <div class="grid grid-cols-2 gap-4">
            <div><label class="label" for="cc">Categoria</label>
              <select id="cc" class="input" name="cc" [(ngModel)]="f.categoria">
                <option>Dúvida</option><option>Erro em Rota</option><option>Catálogo de Veículos</option><option>Financeiro/Plano</option><option>Outro</option>
              </select></div>
            <div><label class="label" for="cp">Prioridade</label>
              <select id="cp" class="input" name="cp" [(ngModel)]="f.prioridade"><option>Baixa</option><option>Média</option><option>Alta</option></select></div>
          </div>
          <div><label class="label" for="cm">Descrição</label><textarea id="cm" class="input min-h-28" name="cm" [(ngModel)]="f.mensagem" required placeholder="Descreva sua solicitação…"></textarea></div>
          <app-alerta [texto]="erroModal()" />
          <button class="btn-primary w-full justify-center" type="submit" [disabled]="enviando()">{{ enviando() ? 'Enviando…' : 'Abrir chamado' }}</button>
        </form>
      </app-modal>
    }`,
})
export class Suporte {
  private api = inject(Api);
  chamados = signal<ChamadoSuporte[]>([]);
  selecionado = signal<ChamadoSuporte | null>(null);
  aberto = signal(false); enviando = signal(false);
  erro = signal(''); erroModal = signal('');
  resposta = '';
  f = { titulo: '', categoria: 'Dúvida', prioridade: 'Média', mensagem: '' };

  constructor() { this.carregar(); }

  carregar() {
    this.api.list<ChamadoSuporte>('suporte/chamados').subscribe({
      next: (r) => {
        this.chamados.set(r);
        const selId = this.selecionado()?.id;
        this.selecionado.set(r.find((x) => x.id === selId) ?? r[0] ?? null);
      },
      error: (e) => this.erro.set(mensagemErro(e)),
    });
  }

  abrir() { this.f = { titulo: '', categoria: 'Dúvida', prioridade: 'Média', mensagem: '' }; this.erroModal.set(''); this.aberto.set(true); }

  criar() {
    this.enviando.set(true); this.erroModal.set('');
    this.api.create<ChamadoSuporte>('suporte/chamados', this.f).subscribe({
      next: (novo) => { this.aberto.set(false); this.enviando.set(false); this.selecionado.set(novo); this.carregar(); },
      error: (e) => { this.erroModal.set(mensagemErro(e)); this.enviando.set(false); },
    });
  }

  responder() {
    const ch = this.selecionado();
    if (!ch || !this.resposta.trim()) return;
    this.enviando.set(true);
    this.api.create<ChamadoSuporte>(`suporte/chamados/${ch.id}/mensagens`, { texto: this.resposta }).subscribe({
      next: (att) => { this.resposta = ''; this.enviando.set(false); this.selecionado.set(att); this.carregar(); },
      error: (e) => { this.erro.set(mensagemErro(e)); this.enviando.set(false); },
    });
  }
}
