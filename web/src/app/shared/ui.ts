import { Component, input, output } from '@angular/core';

@Component({
  selector: 'app-modal',
  template: `
    <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" (click)="fechar.emit()">
      <div class="animate-fadeIn max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[32px] bg-white p-8 shadow-2xl dark:bg-gray-900"
           role="dialog" aria-modal="true" [attr.aria-label]="titulo()" (click)="$event.stopPropagation()">
        <div class="mb-6 flex items-center justify-between">
          <h3 class="text-lg font-bold text-gray-800 dark:text-white">{{ titulo() }}</h3>
          <button type="button" class="text-gray-400 hover:text-gray-600" aria-label="Fechar" (click)="fechar.emit()"><svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m18 6-12 12M6 6l12 12"/></svg></button>
        </div>
        <ng-content />
      </div>
    </div>`,
})
export class Modal {
  titulo = input.required<string>();
  fechar = output<void>();
}

@Component({
  selector: 'app-confirmar',
  imports: [Modal],
  template: `
    <app-modal [titulo]="titulo()" (fechar)="!carregando() && cancelar.emit()">
      <p class="text-sm leading-relaxed text-gray-600 dark:text-gray-300">{{ mensagem() }}</p>
      <div class="mt-6 flex justify-end gap-3">
        <button type="button"
                class="rounded-2xl border border-gray-200 px-5 py-2.5 text-xs font-bold text-gray-600 transition-colors hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                [disabled]="carregando()" (click)="cancelar.emit()">
          Cancelar
        </button>
        <button type="button"
                class="rounded-2xl bg-red-600 px-5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-red-700 disabled:opacity-50"
                [disabled]="carregando()" (click)="confirmar.emit()">
          {{ carregando() ? 'Removendo…' : textoConfirmar() }}
        </button>
      </div>
    </app-modal>`,
})
export class ConfirmModal {
  titulo = input('Confirmar exclusão');
  mensagem = input.required<string>();
  textoConfirmar = input('Remover');
  carregando = input(false);
  confirmar = output<void>();
  cancelar = output<void>();
}

@Component({
  selector: 'app-alerta',
  template: `@if (texto()) {
    <p class="rounded-xl px-4 py-3 text-xs font-semibold"
       [class]="tipo() === 'erro' ? 'bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-300' : 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300'">{{ texto() }}</p>
  }`,
})
export class Alerta {
  texto = input<string | null>('');
  tipo = input<'erro' | 'aviso'>('erro');
}
