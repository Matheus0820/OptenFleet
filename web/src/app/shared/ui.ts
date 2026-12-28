import { AfterViewInit, Component, ElementRef, OnDestroy, computed, effect, inject, input, model, output, signal, viewChild } from '@angular/core';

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
const formatarBr = (iso?: string | null) => {
  const p = parseIso(iso);
  return p ? `${pad2(p.dia)}/${pad2(p.mes + 1)}/${p.ano}` : '';
};
const parseIsoMes = (ym?: string | null): { ano: number; mes: number } | null => {
  if (!ym || !/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) return null;
  const [a, m] = ym.split('-').map(Number);
  return { ano: a, mes: m - 1 };
};
const formatarMesBr = (ym?: string | null) => {
  const p = parseIsoMes(ym);
  return p ? `${pad2(p.mes + 1)}/${p.ano}` : '';
};
const parseMesBrParaIso = (texto: string): string | null => {
  const m = texto.match(/^(0[1-9]|1[0-2])\/(\d{4})$/);
  if (!m) return null;
  const mes = Number(m[1]);
  const ano = Number(m[2]);
  if (ano < 1900 || ano > 2100) return null;
  return `${ano}-${pad2(mes)}`;
};
const parseBrParaIso = (texto: string): string | null => {
  const m = texto.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const dia = Number(m[1]);
  const mes = Number(m[2]) - 1;
  const ano = Number(m[3]);
  if (ano < 1900 || ano > 2100 || mes < 0 || mes > 11 || dia < 1 || dia > 31) return null;
  const dt = new Date(ano, mes, dia);
  if (dt.getFullYear() !== ano || dt.getMonth() !== mes || dt.getDate() !== dia) return null;
  return paraIso(ano, mes, dia);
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
    <div class="input flex w-full items-center gap-1.5 py-2! pl-2.5! pr-2! text-xs"
         [class]="dataInvalida() ? 'border-red-400! focus-within:ring-red-200!' : 'focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-200'">
      <button type="button"
              (click)="alternar()"
              [attr.aria-expanded]="aberto()"
              aria-haspopup="dialog"
              aria-label="Abrir calendário"
              title="Abrir calendário"
              class="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-emerald-600 transition-colors hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-900/40">
        <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>
        </svg>
      </button>

      <input type="text"
             inputmode="numeric"
             autocomplete="off"
             [attr.maxlength]="modo() === 'mes' ? 7 : 10"
             [id]="inputId()"
             [value]="textoInput()"
             [placeholder]="placeholderEfetivo()"
             (focus)="abrirCalendario()"
             (input)="aoDigitar($event)"
             (blur)="aoSairDoCampo()"
             (keydown)="aoTeclar($event)"
             class="w-full min-w-0 bg-transparent text-xs font-semibold text-gray-800 outline-none placeholder:font-normal placeholder:text-gray-400 dark:text-white" />

      @if (permiteLimpar() && (textoInput() || valor())) {
        <button type="button"
                aria-label="Limpar data"
                (mousedown)="$event.preventDefault(); limpar($event)"
                class="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-gray-400 transition-colors hover:bg-gray-100 hover:text-red-500 dark:hover:bg-gray-800">
          <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
      }
    </div>

    @if (aberto()) {
      <div role="dialog" aria-label="Selecionar data"
           (mousedown)="$event.preventDefault()"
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
            {{ modo() === 'mes' ? 'Mês atual' : 'Hoje' }}
          </button>
          <div class="flex items-center gap-1">
            @if (modo() === 'data' && visao() !== 'dias') {
              <button type="button" (click)="visao.set('dias')"
                      class="rounded-lg px-2 py-1 text-[11px] font-semibold text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800">
                Voltar aos dias
              </button>
            } @else if (modo() === 'mes' && visao() === 'anos') {
              <button type="button" (click)="visao.set('meses')"
                      class="rounded-lg px-2 py-1 text-[11px] font-semibold text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800">
                Voltar aos meses
              </button>
            }
            @if (permiteLimpar() && (valor() || textoInput())) {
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
  modo = input<'data' | 'mes'>('data');
  permiteLimpar = input(true);
  placeholder = input('');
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
  readonly mesAtualIso = `${this.anoAtual}-${pad2(this.mesAtual + 1)}`;

  aberto = signal(false);
  visao = signal<'dias' | 'meses' | 'anos'>('dias');
  anoVisivel = signal(this.anoAtual);
  mesVisivel = signal(this.mesAtual);
  inicioBlocoAnos = signal(this.anoAtual - 5);
  textoInput = signal('');
  dataInvalida = signal(false);

  placeholderEfetivo = computed(() => this.placeholder() || (this.modo() === 'mes' ? 'mm/aaaa' : 'dd/mm/aaaa'));
  nomeMesVisivel = computed(() => MESES_COMPLETOS[this.mesVisivel()]);
  anoSelecionado = computed(() => (this.modo() === 'mes' ? parseIsoMes(this.valor())?.ano : parseIso(this.valor())?.ano) ?? null);
  mesSelecionado = computed(() => (this.modo() === 'mes' ? parseIsoMes(this.valor())?.mes : parseIso(this.valor())?.mes) ?? null);

  listaAnos = computed(() => Array.from({ length: 12 }, (_, i) => this.inicioBlocoAnos() + i));

  constructor() {
    effect(() => {
      const iso = this.valor();
      this.textoInput.set(this.modo() === 'mes' ? formatarMesBr(iso) : formatarBr(iso));
      this.dataInvalida.set(false);
    });
  }

  gradeDias = computed(() => {
    const ano = this.anoVisivel();
    const mes = this.mesVisivel();
    const primeiroDiaSemana = new Date(ano, mes, 1).getDay();
    const diasNoMes = new Date(ano, mes + 1, 0).getDate();
    const diasMesAnterior = new Date(ano, mes, 0).getDate();
    const minIso = this.min();
    const maxIso = this.max();

    const celulas: { dia: number; iso: string; mesAtual: boolean; ehHoje: boolean; desabilitado: boolean }[] = [];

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

    for (let dia = 1; dia <= diasNoMes; dia++) {
      const iso = paraIso(ano, mes, dia);
      celulas.push({
        dia, iso, mesAtual: true, ehHoje: iso === this.hojeIso,
        desabilitado: Boolean((minIso && iso < minIso) || (maxIso && iso > maxIso)),
      });
    }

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

  abrirCalendario() {
    if (this.aberto()) return;
    const p = this.modo() === 'mes' ? parseIsoMes(this.valor()) : parseIso(this.valor());
    this.anoVisivel.set(p?.ano ?? this.anoAtual);
    this.mesVisivel.set(p?.mes ?? this.mesAtual);
    this.inicioBlocoAnos.set((p?.ano ?? this.anoAtual) - 5);
    this.visao.set(this.modo() === 'mes' ? 'meses' : 'dias');
    this.aberto.set(true);
  }

  alternar() {
    if (this.aberto()) {
      this.fechar();
    } else {
      this.abrirCalendario();
    }
  }

  fechar() {
    this.aberto.set(false);
  }

  aoClicarFora(ev: MouseEvent) {
    if (this.aberto() && !this.hostEl.nativeElement.contains(ev.target as Node)) {
      this.aberto.set(false);
    }
  }

  aoDigitar(ev: Event) {
    const inputEl = ev.target as HTMLInputElement;
    if (this.modo() === 'mes') {
      const digitos = inputEl.value.replace(/\D/g, '').slice(0, 6);
      const mascarado = digitos.length > 2 ? `${digitos.slice(0, 2)}/${digitos.slice(2)}` : digitos;
      this.textoInput.set(mascarado);
      inputEl.value = mascarado;

      if (!digitos.length) {
        this.dataInvalida.set(false);
        if (this.permiteLimpar() && this.valor()) this.valorChange.emit('');
        return;
      }
      if (digitos.length === 6) {
        const ym = parseMesBrParaIso(mascarado);
        if (ym) {
          this.dataInvalida.set(false);
          const p = parseIsoMes(ym)!;
          this.anoVisivel.set(p.ano);
          this.mesVisivel.set(p.mes);
          this.visao.set('meses');
          if (ym !== this.valor()) this.valorChange.emit(ym);
        } else {
          this.dataInvalida.set(true);
        }
      } else {
        this.dataInvalida.set(false);
      }
      return;
    }

    const digitos = inputEl.value.replace(/\D/g, '').slice(0, 8);
    let mascarado = digitos;
    if (digitos.length > 4) {
      mascarado = `${digitos.slice(0, 2)}/${digitos.slice(2, 4)}/${digitos.slice(4)}`;
    } else if (digitos.length > 2) {
      mascarado = `${digitos.slice(0, 2)}/${digitos.slice(2)}`;
    }
    this.textoInput.set(mascarado);
    inputEl.value = mascarado;

    if (!digitos.length) {
      this.dataInvalida.set(false);
      if (this.valor()) this.valorChange.emit('');
      return;
    }

    if (digitos.length === 8) {
      const iso = parseBrParaIso(mascarado);
      const minIso = this.min();
      const maxIso = this.max();
      const foraDoIntervalo = Boolean(iso && ((minIso && iso < minIso) || (maxIso && iso > maxIso)));
      if (iso && !foraDoIntervalo) {
        this.dataInvalida.set(false);
        const p = parseIso(iso)!;
        this.anoVisivel.set(p.ano);
        this.mesVisivel.set(p.mes);
        this.visao.set('dias');
        if (iso !== this.valor()) this.valorChange.emit(iso);
      } else {
        this.dataInvalida.set(true);
      }
    } else {
      this.dataInvalida.set(false);
    }
  }

  aoSairDoCampo() {
    const texto = this.textoInput().trim();
    if (this.modo() === 'mes') {
      if (!texto) {
        this.dataInvalida.set(false);
        if (this.permiteLimpar() && this.valor()) this.valorChange.emit('');
        else this.textoInput.set(formatarMesBr(this.valor()));
        return;
      }
      const ym = parseMesBrParaIso(texto);
      if (!ym) {
        this.textoInput.set(formatarMesBr(this.valor()));
        this.dataInvalida.set(false);
      }
      return;
    }

    if (!texto) {
      this.dataInvalida.set(false);
      if (this.valor()) this.valorChange.emit('');
      return;
    }
    const iso = parseBrParaIso(texto);
    const minIso = this.min();
    const maxIso = this.max();
    const valido = Boolean(iso && (!minIso || iso >= minIso) && (!maxIso || iso <= maxIso));
    if (!valido) {
      this.textoInput.set(formatarBr(this.valor()));
      this.dataInvalida.set(false);
    }
  }

  aoTeclar(ev: KeyboardEvent) {
    if (ev.key === 'ArrowDown' && !this.aberto()) {
      ev.preventDefault();
      this.abrirCalendario();
    } else if (ev.key === 'Enter') {
      this.aoSairDoCampo();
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
    if (this.modo() === 'mes') {
      const ym = `${this.anoVisivel()}-${pad2(mes + 1)}`;
      this.textoInput.set(formatarMesBr(ym));
      this.dataInvalida.set(false);
      this.valorChange.emit(ym);
      this.aberto.set(false);
      return;
    }
    this.visao.set('dias');
  }

  escolherDia(iso: string) {
    this.textoInput.set(formatarBr(iso));
    this.dataInvalida.set(false);
    this.valorChange.emit(iso);
    this.aberto.set(false);
  }

  selecionarHoje() {
    if (this.modo() === 'mes') {
      this.anoVisivel.set(this.anoAtual);
      this.mesVisivel.set(this.mesAtual);
      this.textoInput.set(formatarMesBr(this.mesAtualIso));
      this.dataInvalida.set(false);
      this.valorChange.emit(this.mesAtualIso);
      this.aberto.set(false);
      return;
    }
    const minIso = this.min();
    const maxIso = this.max();
    if ((minIso && this.hojeIso < minIso) || (maxIso && this.hojeIso > maxIso)) return;
    this.anoVisivel.set(this.anoAtual);
    this.mesVisivel.set(this.mesAtual);
    this.textoInput.set(formatarBr(this.hojeIso));
    this.dataInvalida.set(false);
    this.valorChange.emit(this.hojeIso);
    this.aberto.set(false);
  }

  limpar(ev: Event) {
    ev.stopPropagation();
    this.textoInput.set('');
    this.dataInvalida.set(false);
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
  selector: 'app-password-input',
  host: { class: 'relative block' },
  template: `
    <input [id]="inputId()"
           class="input pr-11!"
           [type]="visivel() ? 'text' : 'password'"
           [name]="name()"
           [value]="valor()"
           (input)="aoDigitar($event)"
           [required]="required()"
           [attr.minlength]="minlength()"
           [attr.autocomplete]="autocomplete() || null"
           [placeholder]="placeholder()" />
    <button type="button"
            (mousedown)="$event.preventDefault()"
            (click)="visivel.set(!visivel())"
            [attr.aria-label]="visivel() ? 'Ocultar senha' : 'Mostrar senha'"
            [attr.aria-pressed]="visivel()"
            [title]="visivel() ? 'Ocultar senha' : 'Mostrar senha'"
            class="absolute right-2.5 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-gray-400 transition-colors hover:bg-gray-100 hover:text-emerald-600 dark:hover:bg-gray-700 dark:hover:text-emerald-400">
      @if (visivel()) {
        <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M17.94 17.94A10.94 10.94 0 0 1 12 20C7 20 2.73 16.89 1 12a11.05 11.05 0 0 1 5.06-5.94"/>
          <path d="M9.9 4.24A10.94 10.94 0 0 1 12 4c5 0 9.27 3.11 11 8a11.05 11.05 0 0 1-2.16 3.19"/>
          <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/>
          <path d="m1 1 22 22"/>
        </svg>
      } @else {
        <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12Z"/>
          <circle cx="12" cy="12" r="3"/>
        </svg>
      }
    </button>`,
})
export class PasswordInput {
  valor = model('');
  inputId = input('');
  name = input('');
  placeholder = input('');
  autocomplete = input('');
  required = input(false);
  minlength = input<number | null>(null);
  visivel = signal(false);

  aoDigitar(ev: Event) {
    this.valor.set((ev.target as HTMLInputElement).value);
  }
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

const CORES_RAPIDAS: { hex: string; nome: string }[] = [
  { hex: '#10b981', nome: 'Esmeralda' },
  { hex: '#059669', nome: 'Floresta' },
  { hex: '#0d9488', nome: 'Petróleo' },
  { hex: '#0284c7', nome: 'Azul Céu' },
  { hex: '#2563eb', nome: 'Azul Solar' },
  { hex: '#4f46e5', nome: 'Índigo' },
  { hex: '#7c3aed', nome: 'Violeta' },
  { hex: '#db2777', nome: 'Magenta' },
  { hex: '#e11d48', nome: 'Rubi' },
  { hex: '#ea580c', nome: 'Terracota' },
  { hex: '#d97706', nome: 'Âmbar' },
  { hex: '#0f172a', nome: 'Ardósia' },
];

function hexParaRgb(hex: string): [number, number, number] {
  const limpo = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.slice(1) : '10b981';
  return [
    parseInt(limpo.slice(0, 2), 16),
    parseInt(limpo.slice(2, 4), 16),
    parseInt(limpo.slice(4, 6), 16),
  ];
}

function rgbParaHex(r: number, g: number, b: number): string {
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

function hexParaHsv(hex: string): { h: number; s: number; v: number } {
  const [r8, g8, b8] = hexParaRgb(hex);
  const r = r8 / 255; const g = g8 / 255; const b = b8 / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  if (h < 0) h += 360;
  return { h, s: max === 0 ? 0 : d / max, v: max };
}

function hsvParaHex(h: number, s: number, v: number): string {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0; let g = 0; let b = 0;
  if (h < 60) { r = c; g = x; }
  else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; }
  else { r = c; b = x; }
  return rgbParaHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

function contrasteComBranco(hex: string): number {
  const [r, g, b] = hexParaRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (lum + 0.05);
}

@Component({
  selector: 'app-color-picker',
  styles: [`
    .opten-swatch { forced-color-adjust: none; }
    .opten-hue-range {
      -webkit-appearance: none;
      appearance: none;
      width: 100%;
      height: 14px;
      border-radius: 9999px;
      background: linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%);
      border: 1px solid rgba(0, 0, 0, 0.12);
      cursor: pointer;
      forced-color-adjust: none;
    }
    .opten-hue-range:focus-visible {
      outline: 2px solid #10b981;
      outline-offset: 3px;
    }
    .opten-hue-range::-webkit-slider-thumb {
      -webkit-appearance: none;
      appearance: none;
      width: 16px;
      height: 16px;
      border-radius: 9999px;
      background: var(--hue-thumb, #10b981);
      border: 2px solid #ffffff;
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
      cursor: pointer;
    }
    .opten-hue-range::-moz-range-thumb {
      width: 16px;
      height: 16px;
      border-radius: 9999px;
      background: var(--hue-thumb, #10b981);
      border: 2px solid #ffffff;
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
      cursor: pointer;
    }
  `],
  host: {
    class: 'relative block',
    '[class.z-50]': 'aberto()',
    '(document:mousedown)': 'aoClicarFora($event)',
    '(document:keydown.escape)': 'aberto.set(false)',
  },
  template: `
    <div #triggerWrap class="input flex w-full items-center gap-2 py-1.5! pl-2! pr-2.5! text-xs focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-200">
      <button type="button"
              (click)="alternar(triggerWrap)"
              [attr.aria-expanded]="aberto()"
              aria-haspopup="dialog"
              [attr.aria-label]="'Abrir seletor de ' + rotulo()"
              class="opten-swatch h-7 w-8 shrink-0 rounded-lg border border-black/15 shadow-inner transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500"
              [style.background-color]="corSegura()"></button>

      <input type="text"
             [id]="inputId()"
             maxlength="7"
             autocomplete="off"
             [value]="textoHex()"
             (focus)="abrir(triggerWrap)"
             (input)="aoDigitarHex($event)"
             (blur)="aoSairHex()"
             placeholder="#10b981"
             class="w-full min-w-0 bg-transparent font-mono text-xs font-bold uppercase text-gray-800 outline-none dark:text-white" />

      <button type="button" (click)="alternar(triggerWrap)"
              [attr.aria-label]="'Alternar paleta de ' + rotulo()"
              class="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200">
        <svg class="h-3.5 w-3.5 transition-transform" [class.rotate-180]="aberto()" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
      </button>
    </div>

    @if (aberto()) {
      <div role="dialog" [attr.aria-label]="'Seletor de ' + rotulo()"
           (mousedown)="$event.preventDefault()"
           [class]="abrirAcima() ? 'bottom-full mb-1.5' : 'top-full mt-1.5'"
           class="absolute left-0 z-50 w-72 max-w-[calc(100vw-2rem)] space-y-3 rounded-2xl border border-gray-200 bg-white p-3.5 shadow-2xl dark:border-gray-700 dark:bg-gray-900">
        <!-- Área 2D Saturação × Brilho (com suporte completo a teclado + ARIA) -->
        <div #svArea
             role="slider"
             tabindex="0"
             [attr.aria-label]="'Saturação e brilho de ' + rotulo()"
             aria-valuemin="0"
             aria-valuemax="100"
             [attr.aria-valuenow]="satPct()"
             [attr.aria-valuetext]="'Saturação ' + satPct() + '%, brilho ' + valPct() + '%'"
             (pointerdown)="iniciarArrastoSv($event, svArea)"
             (keydown)="aoTeclarSv($event)"
             class="opten-swatch relative h-36 w-full cursor-crosshair touch-none overflow-hidden rounded-xl border border-black/15 select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500"
             [style.background-color]="corMatizPura()">
          <div class="pointer-events-none absolute inset-0" style="background: linear-gradient(to right, #ffffff, rgba(255,255,255,0))"></div>
          <div class="pointer-events-none absolute inset-0" style="background: linear-gradient(to top, #000000, rgba(0,0,0,0))"></div>
          <div class="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-md ring-1 ring-black/40"
               [style.left.%]="sat() * 100"
               [style.top.%]="(1 - val()) * 100"
               [style.background-color]="corSegura()"></div>
        </div>

        <!-- Barra de Matiz nativa (<input type="range">) -->
        <div class="space-y-1">
          <div class="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-gray-400">
            <label [for]="hueId">Matiz</label>
            <span class="font-mono text-gray-500 dark:text-gray-300">{{ hueGraus() }}°</span>
          </div>
          <input [id]="hueId"
                 type="range"
                 min="0"
                 max="359"
                 step="1"
                 [value]="hueGraus()"
                 [attr.aria-label]="'Matiz de ' + rotulo()"
                 [attr.aria-valuetext]="hueGraus() + ' graus'"
                 [style.--hue-thumb]="corMatizPura()"
                 (mousedown)="$event.stopPropagation()"
                 (input)="aoMudarHue($event)"
                 class="opten-hue-range" />
        </div>

        <!-- Preview + Razão de Contraste WCAG + Conta-gotas -->
        <div class="flex items-center justify-between gap-2 rounded-xl bg-gray-50 px-2.5 py-2 dark:bg-gray-800/70">
          <div class="flex items-center gap-2">
            <span class="opten-swatch h-6 w-6 rounded-lg border border-black/15" [style.background-color]="corSegura()"></span>
            <span class="font-mono text-xs font-extrabold uppercase text-gray-800 dark:text-white">{{ corSegura() }}</span>
          </div>
          <div class="flex items-center gap-1.5">
            <span class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold"
                  [title]="'Contraste com texto branco: ' + contrasteFormatado() + ':1'"
                  [class]="contraste() >= 4.5
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : contraste() >= 3
                      ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                      : 'bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-200'">
              @if (contraste() >= 4.5) {
                <svg class="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>
                {{ contrasteFormatado() }}:1 · AA
              } @else if (contraste() >= 3) {
                <svg class="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v4m0 4h.01"/></svg>
                {{ contrasteFormatado() }}:1 · Médio
              } @else {
                <svg class="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="m12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/></svg>
                {{ contrasteFormatado() }}:1 · Baixo
              }
            </span>
            @if (suportaContaGotas) {
              <button type="button" (click)="usarContaGotas()"
                      title="Capturar cor da tela (Conta-gotas)"
                      aria-label="Capturar cor da tela com conta-gotas"
                      class="inline-flex h-6 w-6 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 transition-colors hover:border-emerald-400 hover:text-emerald-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300">
                <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="m2 22 1-1h3l9-9"/><path d="M3 21v-3l9-9"/><path d="m15 6 3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4Z"/>
                </svg>
              </button>
            }
          </div>
        </div>

        <!-- Swatches rápidos com rótulos acessíveis -->
        <div class="grid grid-cols-6 gap-1.5">
          @for (c of coresRapidas; track c.hex) {
            <button type="button"
                    (click)="escolherCorRapida(c.hex)"
                    [title]="c.nome + ' (' + c.hex.toUpperCase() + ')'"
                    [attr.aria-label]="c.nome + ' ' + c.hex"
                    class="opten-swatch h-6 w-full rounded-lg border transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-500"
                    [class]="corSegura().toLowerCase() === c.hex ? 'border-gray-900 ring-2 ring-emerald-400 dark:border-white' : 'border-black/15'"
                    [style.background-color]="c.hex"></button>
          }
        </div>
      </div>
    }`,
})
export class ColorPickerOpten {
  private hostEl = inject(ElementRef<HTMLElement>);

  valor = input<string>('#10b981');
  inputId = input('');
  rotulo = input('cor');
  valorChange = output<string>();

  readonly hueId = `opten-hue-${++modalIdSeq}`;
  readonly suportaContaGotas = typeof window !== 'undefined' && 'EyeDropper' in window;
  coresRapidas = CORES_RAPIDAS;
  aberto = signal(false);
  abrirAcima = signal(false);
  hue = signal(160);
  sat = signal(0.91);
  val = signal(0.73);
  textoHex = signal('#10b981');

  corSegura = computed(() => (/^#[0-9a-fA-F]{6}$/.test(this.valor()) ? this.valor() : '#10b981'));
  hueGraus = computed(() => Math.round(this.hue()));
  satPct = computed(() => Math.round(this.sat() * 100));
  valPct = computed(() => Math.round(this.val() * 100));
  corMatizPura = computed(() => hsvParaHex(this.hue(), 1, 1));
  contraste = computed(() => contrasteComBranco(this.corSegura()));
  contrasteFormatado = computed(() => this.contraste().toFixed(1));

  constructor() {
    effect(() => {
      const hex = this.corSegura();
      this.textoHex.set(hex.toUpperCase());
      const hsv = hexParaHsv(hex);
      if (hsv.s > 0.01 && hsv.v > 0.01) this.hue.set(hsv.h);
      this.sat.set(hsv.s);
      this.val.set(hsv.v);
    });
  }

  private calcularDirecao(el: HTMLElement) {
    const r = el.getBoundingClientRect();
    const espacoAbaixo = window.innerHeight - r.bottom;
    const espacoAcima = r.top;
    this.abrirAcima.set(espacoAbaixo < 360 && espacoAcima > espacoAbaixo);
  }

  abrir(el: HTMLElement) {
    this.calcularDirecao(el);
    this.aberto.set(true);
  }

  alternar(el: HTMLElement) {
    if (this.aberto()) {
      this.aberto.set(false);
    } else {
      this.abrir(el);
    }
  }

  aoClicarFora(ev: MouseEvent) {
    if (this.aberto() && !this.hostEl.nativeElement.contains(ev.target as Node)) {
      this.aberto.set(false);
    }
  }

  private emitirAtual() {
    const hex = hsvParaHex(this.hue(), this.sat(), this.val());
    this.textoHex.set(hex.toUpperCase());
    this.valorChange.emit(hex);
  }

  iniciarArrastoSv(ev: PointerEvent, el: HTMLElement) {
    ev.preventDefault();
    el.focus();
    const atualizar = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const s = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      const v = Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height));
      this.sat.set(s);
      this.val.set(v);
      this.emitirAtual();
    };
    atualizar(ev);
    const mover = (e: PointerEvent) => atualizar(e);
    const soltar = () => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', soltar);
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
  }

  aoTeclarSv(ev: KeyboardEvent) {
    const passo = ev.shiftKey ? 0.1 : 0.02;
    if (ev.key === 'ArrowRight') { ev.preventDefault(); this.sat.set(Math.min(1, this.sat() + passo)); this.emitirAtual(); }
    else if (ev.key === 'ArrowLeft') { ev.preventDefault(); this.sat.set(Math.max(0, this.sat() - passo)); this.emitirAtual(); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); this.val.set(Math.min(1, this.val() + passo)); this.emitirAtual(); }
    else if (ev.key === 'ArrowDown') { ev.preventDefault(); this.val.set(Math.max(0, this.val() - passo)); this.emitirAtual(); }
  }

  aoMudarHue(ev: Event) {
    const h = Number((ev.target as HTMLInputElement).value);
    if (!Number.isNaN(h)) {
      this.hue.set(Math.max(0, Math.min(359, h)));
      this.emitirAtual();
    }
  }

  async usarContaGotas() {
    if (!this.suportaContaGotas) return;
    try {
      const EyeDropperCtor = (window as unknown as { EyeDropper: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper;
      const res = await new EyeDropperCtor().open();
      if (res?.sRGBHex && /^#[0-9a-fA-F]{6}$/.test(res.sRGBHex)) {
        this.escolherCorRapida(res.sRGBHex.toLowerCase());
      }
    } catch {
      // Usuário cancelou o conta-gotas
    }
  }

  escolherCorRapida(hex: string) {
    const hsv = hexParaHsv(hex);
    this.hue.set(hsv.h);
    this.sat.set(hsv.s);
    this.val.set(hsv.v);
    this.textoHex.set(hex.toUpperCase());
    this.valorChange.emit(hex);
  }

  aoDigitarHex(ev: Event) {
    const raw = (ev.target as HTMLInputElement).value.trim();
    const norm = raw.startsWith('#') ? raw : `#${raw}`;
    this.textoHex.set(norm.toUpperCase());
    if (/^#[0-9a-fA-F]{6}$/.test(norm)) {
      const hsv = hexParaHsv(norm);
      if (hsv.s > 0.01 && hsv.v > 0.01) this.hue.set(hsv.h);
      this.sat.set(hsv.s);
      this.val.set(hsv.v);
      this.valorChange.emit(norm.toLowerCase());
    }
  }

  aoSairHex() {
    if (!/^#[0-9a-fA-F]{6}$/.test(this.textoHex())) {
      this.textoHex.set(this.corSegura().toUpperCase());
    }
  }
}
