import { AfterViewInit, Component, ElementRef, OnDestroy, computed, inject, input, output, signal, viewChild } from '@angular/core';

let modalIdSeq = 0;

const MESES_COMPLETOS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];
const MESES_CURTOS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const pad2 = (n: number) => String(n).padStart(2, '0');
const paraIso = (ano: number, mes: number, dia: number) => `${ano}-${pad2(mes + 1)}-${pad2(dia)}`;
const parseIso = (iso?: string | null): { ano: number; mes: number; dia: number } | null => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [a, m, d] = iso.split('-').map(Number);
  return { ano: a, mes: m - 1, dia: d };
};

@Component({
  selector: 'app-date-picker',
  host: {
    class: 'relative block',
    '[class.z-50]': 'aberto()',
    '(document:mousedown)': 'aoClicarFora($event)',
    '(document:keydown.escape)': 'fechar()',
  },
  template: `
    <button type="button"
            [id]="inputId()"
            (click)="alternar()"
            [attr.aria-expanded]="aberto()"
            aria-haspopup="dialog"
            class="input flex w-full items-center justify-between gap-2 py-2.5! text-left text-xs">
      <span class="flex min-w-0 items-center gap-2">
        <svg class="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>
        </svg>
        <span class="truncate" [class]="valorFormatado() ? 'font-semibold text-gray-800 dark:text-white' : 'text-gray-400'">
          {{ valorFormatado() || placeholder() }}
        </span>
      </span>
      @if (valor()) {
        <span role="button" tabindex="0" aria-label="Limpar data"
              (click)="limpar($event)"
              (keydown.enter)="limpar($event)"
              class="rounded-md p-0.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-red-500 dark:hover:bg-gray-800">
          <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </span>
      }
    </button>

    @if (aberto()) {
      <div role="dialog" aria-label="Selecionar data"
           class="absolute left-0 z-50 mt-1.5 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-gray-200 bg-white p-3.5 shadow-2xl dark:border-gray-700 dark:bg-gray-900">
        <!-- Cabeçalho: navegação + seletores de Mês e Ano -->
        <div class="mb-3 flex items-center justify-between gap-1">
          <button type="button" (click)="navegar(-1)" aria-label="Período anterior"
                  class="inline-flex h-8 w-8 items-center justify-center rounded-xl text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white">
            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>
          </button>

          <div class="flex items-center gap-1">
            @if (visao() === 'dias') {
              <button type="button" (click)="visao.set('meses')"
                      title="Escolher mês"
                      class="rounded-lg px-2 py-1 text-xs font-bold text-gray-800 transition-colors hover:bg-emerald-50 hover:text-emerald-700 dark:text-white dark:hover:bg-emerald-900/40 dark:hover:text-emerald-300">
                {{ nomeMesVisivel() }}
              </button>
              <button type="button" (click)="abrirAnos()"
                      title="Escolher ano"
                      class="rounded-lg px-2 py-1 text-xs font-bold text-emerald-600 transition-colors hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-900/40">
                {{ anoVisivel() }}
              </button>
            } @else if (visao() === 'meses') {
              <button type="button" (click)="abrirAnos()"
                      title="Escolher ano"
                      class="rounded-lg px-2.5 py-1 text-xs font-bold text-emerald-600 transition-colors hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-900/40">
                {{ anoVisivel() }}
              </button>
            } @else {
              <span class="px-2 text-xs font-bold text-gray-700 dark:text-gray-200">{{ inicioBlocoAnos() }} – {{ inicioBlocoAnos() + 11 }}</span>
            }
          </div>

          <button type="button" (click)="navegar(1)" aria-label="Próximo período"
                  class="inline-flex h-8 w-8 items-center justify-center rounded-xl text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white">
            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>
          </button>
        </div>

        <!-- Visão 1: ANOS -->
        @if (visao() === 'anos') {
          <div class="grid grid-cols-3 gap-1.5">
            @for (a of listaAnos(); track a) {
              <button type="button" (click)="escolherAno(a)"
                      class="rounded-xl py-2 text-xs font-bold transition-colors"
                      [class]="a === anoSelecionado()
                        ? 'bg-emerald-500 text-white shadow-sm'
                        : a === anoAtual
                          ? 'border border-emerald-300 bg-emerald-50/70 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
                          : 'text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800'">
                {{ a }}
              </button>
            }
          </div>
        }

        <!-- Visão 2: MESES -->
        @if (visao() === 'meses') {
          <div class="grid grid-cols-3 gap-1.5">
            @for (m of mesesCurtos; track m; let idx = $index) {
              <button type="button" (click)="escolherMes(idx)"
                      class="rounded-xl py-2 text-xs font-bold transition-colors"
                      [class]="idx === mesSelecionado() && anoVisivel() === anoSelecionado()
                        ? 'bg-emerald-500 text-white shadow-sm'
                        : idx === mesAtual && anoVisivel() === anoAtual
                          ? 'border border-emerald-300 bg-emerald-50/70 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
                          : 'text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800'">
                {{ m }}
              </button>
            }
          </div>
        }

        <!-- Visão 3: DIAS -->
        @if (visao() === 'dias') {
          <div class="mb-1 grid grid-cols-7 text-center">
            @for (d of diasSemana; track d) {
              <span class="py-1 text-[10px] font-extrabold uppercase text-gray-400">{{ d }}</span>
            }
          </div>
          <div class="grid grid-cols-7 gap-0.5 text-center">
            @for (cel of gradeDias(); track cel.iso) {
              <button type="button"
                      [disabled]="cel.desabilitado"
                      (click)="escolherDia(cel.iso)"
                      class="flex h-8 w-full items-center justify-center rounded-xl text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-30"
                      [class]="cel.iso === valor()
                        ? 'bg-emerald-500 font-black text-white shadow-sm'
                        : cel.ehHoje
                          ? 'border border-emerald-400 font-bold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-900/30'
                          : cel.mesAtual
                            ? 'font-medium text-gray-700 hover:bg-emerald-50 hover:text-emerald-700 dark:text-gray-200 dark:hover:bg-emerald-900/30'
                            : 'text-gray-300 hover:bg-gray-50 dark:text-gray-600 dark:hover:bg-gray-800'">
                {{ cel.dia }}
              </button>
            }
          </div>
        }

        <!-- Rodapé rápido -->
        <div class="mt-3 flex items-center justify-between border-t border-gray-100 pt-2.5 dark:border-gray-800">
          <button type="button" (click)="selecionarHoje()"
                  class="rounded-lg px-2.5 py-1 text-[11px] font-bold text-emerald-600 transition-colors hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-900/30">
            Hoje
          </button>
          <div class="flex items-center gap-1">
            @if (visao() !== 'dias') {
              <button type="button" (click)="visao.set('dias')"
                      class="rounded-lg px-2 py-1 text-[11px] font-semibold text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800">
                Voltar aos dias
              </button>
            }
            @if (valor()) {
              <button type="button" (click)="limpar($event)"
                      class="rounded-lg px-2 py-1 text-[11px] font-bold text-gray-400 transition-colors hover:text-red-500">
                Limpar
              </button>
            }
          </div>
        </div>
      </div>
    }`,
})
export class DatePickerPtBr {
  private hostEl = inject(ElementRef<HTMLElement>);

  valor = input<string>('');
  placeholder = input('Selecionar data');
  inputId = input('');
  min = input('');
  max = input('');
  valorChange = output<string>();

  mesesCurtos = MESES_CURTOS;
  diasSemana = DIAS_SEMANA;

  private readonly hoje = new Date();
  readonly anoAtual = this.hoje.getFullYear();
  readonly mesAtual = this.hoje.getMonth();
  readonly hojeIso = paraIso(this.anoAtual, this.mesAtual, this.hoje.getDate());

  aberto = signal(false);
  visao = signal<'dias' | 'meses' | 'anos'>('dias');
  anoVisivel = signal(this.anoAtual);
  mesVisivel = signal(this.mesAtual);
  inicioBlocoAnos = signal(this.anoAtual - 5);

  nomeMesVisivel = computed(() => MESES_COMPLETOS[this.mesVisivel()]);
  anoSelecionado = computed(() => parseIso(this.valor())?.ano ?? null);
  mesSelecionado = computed(() => parseIso(this.valor())?.mes ?? null);

  valorFormatado = computed(() => {
    const p = parseIso(this.valor());
    return p ? `${pad2(p.dia)}/${pad2(p.mes + 1)}/${p.ano}` : '';
  });

  listaAnos = computed(() => Array.from({ length: 12 }, (_, i) => this.inicioBlocoAnos() + i));

  gradeDias = computed(() => {
    const ano = this.anoVisivel();
    const mes = this.mesVisivel();
    const primeiroDiaSemana = new Date(ano, mes, 1).getDay();
    const diasNoMes = new Date(ano, mes + 1, 0).getDate();
    const diasMesAnterior = new Date(ano, mes, 0).getDate();
    const minIso = this.min();
    const maxIso = this.max();

    const celulas: { dia: number; iso: string; mesAtual: boolean; ehHoje: boolean; desabilitado: boolean }[] = [];

    // Dias finais do mês anterior
    const anoAnt = mes === 0 ? ano - 1 : ano;
    const mesAnt = mes === 0 ? 11 : mes - 1;
    for (let i = primeiroDiaSemana - 1; i >= 0; i--) {
      const dia = diasMesAnterior - i;
      const iso = paraIso(anoAnt, mesAnt, dia);
      celulas.push({
        dia, iso, mesAtual: false, ehHoje: iso === this.hojeIso,
        desabilitado: Boolean((minIso && iso < minIso) || (maxIso && iso > maxIso)),
      });
    }

    // Dias do mês atual
    for (let dia = 1; dia <= diasNoMes; dia++) {
      const iso = paraIso(ano, mes, dia);
      celulas.push({
        dia, iso, mesAtual: true, ehHoje: iso === this.hojeIso,
        desabilitado: Boolean((minIso && iso < minIso) || (maxIso && iso > maxIso)),
      });
    }

    // Dias iniciais do próximo mês (completa 42 células)
    const anoProx = mes === 11 ? ano + 1 : ano;
    const mesProx = mes === 11 ? 0 : mes + 1;
    let diaProx = 1;
    while (celulas.length < 42) {
      const iso = paraIso(anoProx, mesProx, diaProx);
      celulas.push({
        dia: diaProx, iso, mesAtual: false, ehHoje: iso === this.hojeIso,
        desabilitado: Boolean((minIso && iso < minIso) || (maxIso && iso > maxIso)),
      });
      diaProx++;
    }

    return celulas;
  });

  alternar() {
    if (this.aberto()) {
      this.fechar();
      return;
    }
    const p = parseIso(this.valor());
    this.anoVisivel.set(p?.ano ?? this.anoAtual);
    this.mesVisivel.set(p?.mes ?? this.mesAtual);
    this.inicioBlocoAnos.set((p?.ano ?? this.anoAtual) - 5);
    this.visao.set('dias');
    this.aberto.set(true);
  }

  fechar() {
    this.aberto.set(false);
  }

  aoClicarFora(ev: MouseEvent) {
    if (this.aberto() && !this.hostEl.nativeElement.contains(ev.target as Node)) {
      this.aberto.set(false);
    }
  }

  abrirAnos() {
    this.inicioBlocoAnos.set(this.anoVisivel() - 5);
    this.visao.set('anos');
  }

  navegar(delta: number) {
    if (this.visao() === 'anos') {
      this.inicioBlocoAnos.update((v) => v + delta * 12);
    } else if (this.visao() === 'meses') {
      this.anoVisivel.update((a) => a + delta);
    } else {
      let m = this.mesVisivel() + delta;
      let a = this.anoVisivel();
      if (m < 0) { m = 11; a--; }
      if (m > 11) { m = 0; a++; }
      this.mesVisivel.set(m);
      this.anoVisivel.set(a);
    }
  }

  escolherAno(ano: number) {
    this.anoVisivel.set(ano);
    this.visao.set('meses');
  }

  escolherMes(mes: number) {
    this.mesVisivel.set(mes);
    this.visao.set('dias');
  }

  escolherDia(iso: string) {
    this.valorChange.emit(iso);
    this.aberto.set(false);
  }

  selecionarHoje() {
    const minIso = this.min();
    const maxIso = this.max();
    if ((minIso && this.hojeIso < minIso) || (maxIso && this.hojeIso > maxIso)) return;
    this.anoVisivel.set(this.anoAtual);
    this.mesVisivel.set(this.mesAtual);
    this.valorChange.emit(this.hojeIso);
    this.aberto.set(false);
  }

  limpar(ev: Event) {
    ev.stopPropagation();
    this.valorChange.emit('');
    this.aberto.set(false);
  }
}

@Component({
  selector: 'app-modal',
  template: `
    <dialog #dlg
            closedby="any"
            [attr.aria-labelledby]="titleId"
            (cancel)="onCancel($event)"
            (pointerdown)="onPointerDown($event)"
            (pointerup)="onPointerUp($event)"
            class="m-auto max-h-[90vh] w-[calc(100%-2rem)] overflow-y-auto rounded-[32px] border border-gray-100 bg-white p-6 text-gray-800 shadow-2xl sm:p-8 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-100"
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
