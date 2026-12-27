import { AfterViewInit, Component, ElementRef, OnDestroy, input, output, viewChild } from '@angular/core';

let modalIdSeq = 0;

@Component({
  selector: 'app-modal',
  template: `
    <dialog #dlg
            closedby="any"
            [attr.aria-labelledby]="titleId"
            (cancel)="onCancel($event)"
            (pointerdown)="onPointerDown($event)"
            (pointerup)="onPointerUp($event)"
            class="animate-fadeIn m-auto max-h-[90vh] w-[calc(100%-2rem)] overflow-y-auto rounded-[32px] border border-gray-100 bg-white p-7 text-gray-800 shadow-2xl sm:p-8 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-100"
            [class.max-w-lg]="largura() === 'padrao'"
            [class.max-w-3xl]="largura() === 'largo'">
      <div class="mb-5 flex items-start justify-between gap-4">
        <div>
          <h1 [id]="titleId" class="text-lg font-bold text-gray-800 dark:text-white">{{ titulo() }}</h1>
          @if (subtitulo()) { <p class="mt-0.5 text-xs text-gray-400">{{ subtitulo() }}</p> }
        </div>
        <button type="button" class="rounded-lg p-1 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-800 dark:hover:text-gray-200" aria-label="Fechar" (click)="fechar.emit()">
          <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m18 6-12 12M6 6l12 12"/></svg>
        </button>
      </div>
      <ng-content />
    </dialog>`,
})
export class Modal implements AfterViewInit, OnDestroy {
  titulo = input.required<string>();
  subtitulo = input('');
  largura = input<'padrao' | 'largo'>('padrao');
  fechar = output<void>();
  private dlg = viewChild<ElementRef<HTMLDialogElement>>('dlg');
  readonly titleId = `opten-modal-title-${++modalIdSeq}`;
  private pressedOutside = false;

  ngAfterViewInit() {
    const el = this.dlg()?.nativeElement;
    if (el && !el.open) el.showModal();
  }

  ngOnDestroy() {
    const el = this.dlg()?.nativeElement;
    if (el?.open) el.close();
  }

  onCancel(ev: Event) {
    ev.preventDefault();
    this.fechar.emit();
  }

  private isOutside(ev: PointerEvent, el: HTMLDialogElement) {
    const r = el.getBoundingClientRect();
    return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
  }

  onPointerDown(ev: PointerEvent) {
    const el = this.dlg()?.nativeElement;
    this.pressedOutside = Boolean(el && this.isOutside(ev, el));
  }

  onPointerUp(ev: PointerEvent) {
    const el = this.dlg()?.nativeElement;
    if (el && this.pressedOutside && this.isOutside(ev, el)) {
      this.fechar.emit();
    }
    this.pressedOutside = false;
  }
}

@Component({
  selector: 'app-confirmar',
  imports: [Modal],
  template: `
    <app-modal [titulo]="titulo()" (fechar)="!carregando() && cancelar.emit()">
      <p class="text-sm leading-relaxed text-gray-600 dark:text-gray-300">{{ mensagem() }}</p>
      <div class="mt-6 flex justify-end gap-3">
        <button type="button"
                autofocus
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
