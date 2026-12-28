import { AfterViewInit, Component, ElementRef, OnDestroy, ViewChild, effect, input, output } from '@angular/core';

declare global {
  interface Window {
    turnstile?: {
      render: (container: HTMLElement, opts: Record<string, unknown>) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
  }
}

let scriptPromise: Promise<void> | null = null;

function carregarScriptTurnstile(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.turnstile) return Promise.resolve();
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve, reject) => {
    const existente = document.querySelector<HTMLScriptElement>('script[data-turnstile-script="1"]');
    if (existente) {
      existente.addEventListener('load', () => resolve(), { once: true });
      existente.addEventListener('error', () => reject(new Error('Falha ao carregar Turnstile')), { once: true });
      return;
    }
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.defer = true;
    s.dataset['turnstileScript'] = '1';
    s.onload = () => resolve();
    s.onerror = () => {
      scriptPromise = null;
      reject(new Error('Falha ao carregar Cloudflare Turnstile'));
    };
    document.head.appendChild(s);
  });

  return scriptPromise;
}

@Component({
  selector: 'app-turnstile',
  template: `<div #container class="flex min-h-[65px] items-center justify-center"></div>`,
})
export class TurnstileWidget implements AfterViewInit, OnDestroy {
  siteKey = input.required<string>();
  tokenChange = output<string>();

  @ViewChild('container', { static: true }) containerRef!: ElementRef<HTMLDivElement>;

  private widgetId: string | null = null;
  private destruido = false;
  private viewPronta = false;

  constructor() {
    effect(() => {
      const key = this.siteKey();
      if (this.viewPronta && key) {
        this.montar(key);
      }
    });
  }

  ngAfterViewInit() {
    this.viewPronta = true;
    const key = this.siteKey();
    if (key) {
      this.montar(key);
    }
  }

  private async montar(siteKey: string) {
    try {
      await carregarScriptTurnstile();
      if (this.destruido || !window.turnstile || !this.containerRef?.nativeElement) return;
      this.desmontar();
      const escuro = document.documentElement.classList.contains('dark');
      this.widgetId = window.turnstile.render(this.containerRef.nativeElement, {
        sitekey: siteKey,
        theme: escuro ? 'dark' : 'light',
        callback: (token: string) => this.tokenChange.emit(token),
        'expired-callback': () => this.tokenChange.emit(''),
        'error-callback': () => this.tokenChange.emit(''),
      });
    } catch {
      this.tokenChange.emit('');
    }
  }

  reset() {
    this.tokenChange.emit('');
    if (this.widgetId && window.turnstile) {
      try {
        window.turnstile.reset(this.widgetId);
      } catch { /* ignora erro de reset */ }
    }
  }

  private desmontar() {
    if (this.widgetId && window.turnstile) {
      try {
        window.turnstile.remove(this.widgetId);
      } catch { /* ignora erro de remoção */ }
      this.widgetId = null;
    }
  }

  ngOnDestroy() {
    this.destruido = true;
    this.desmontar();
  }
}
