import { AfterViewInit, Component, ElementRef, NgZone, OnDestroy, inject, input, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';

/**
 * Fundo animado com rede de partículas conectadas rodando 100% fora do NgZone
 * para que nenhum clique ou digitação no formulário reinicie ou trave a animação.
 */
@Component({
  selector: 'app-auth-backdrop',
  imports: [RouterLink],
  template: `
    <div #wrap class="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-br from-[#f1faf5] via-[#f8fafc] to-[#edf5f1] p-4 sm:p-6 dark:from-[#0b1120] dark:via-[#0b1120] dark:to-[#0f172a]">
      <canvas #canvas class="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true"></canvas>

      <div class="relative z-10 w-full rounded-2xl border border-slate-200/90 bg-white/95 p-7 shadow-xl shadow-slate-900/5 backdrop-blur-md dark:border-slate-700/80 dark:bg-slate-900/95 dark:shadow-2xl sm:p-9"
           [class.max-w-md]="largura() === 'padrao'"
           [class.max-w-lg]="largura() === 'largo'">
        <div class="mb-6 flex items-center justify-between gap-3">
          <a routerLink="/" class="flex items-center gap-2.5">
            <img src="logo.png" alt="Opt.en Solution" class="h-10 w-10 rounded-xl border border-slate-200/80 bg-slate-50 object-contain p-1 dark:border-slate-700 dark:bg-slate-800" />
            <div>
              <span class="block text-base font-extrabold leading-none text-slate-900 dark:text-white">
                Opt.en <span class="font-medium text-emerald-600 dark:text-emerald-400">Fleet</span>
              </span>
              <span class="mt-0.5 block text-[10px] font-semibold text-slate-400">Opt.en Solution</span>
            </div>
          </a>
          <a routerLink="/" class="text-xs font-semibold text-slate-400 transition-colors hover:text-slate-700 dark:hover:text-slate-200">
            Voltar ao site
          </a>
        </div>

        <ng-content />
      </div>
    </div>
  `,
})
export class AuthBackdrop implements AfterViewInit, OnDestroy {
  private zone = inject(NgZone);
  largura = input<'padrao' | 'largo'>('padrao');

  private wrap = viewChild<ElementRef<HTMLDivElement>>('wrap');
  private canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('canvas');

  private rafId: number | null = null;
  private resizeObs?: ResizeObserver;
  private cleanupListeners: (() => void)[] = [];

  ngAfterViewInit() {
    if (typeof window === 'undefined') return;
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const canvas = this.canvasRef()?.nativeElement;
    const wrap = this.wrap()?.nativeElement;
    if (!canvas || !wrap) return;

    this.zone.runOutsideAngular(() => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      let w = wrap.clientWidth || window.innerWidth;
      let h = wrap.clientHeight || window.innerHeight;
      canvas.width = w;
      canvas.height = h;

      const qtd = Math.min(64, Math.max(28, Math.floor((w * h) / 18000)));
      const nos = Array.from({ length: qtd }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.48,
        vy: (Math.random() - 0.5) * 0.48,
        r: Math.random() * 1.8 + 1.3,
      }));

      const mouse = { x: -9999, y: -9999 };
      const onMove = (e: MouseEvent) => {
        const rect = canvas.getBoundingClientRect();
        mouse.x = e.clientX - rect.left;
        mouse.y = e.clientY - rect.top;
      };
      const onLeave = () => { mouse.x = -9999; mouse.y = -9999; };

      wrap.addEventListener('mousemove', onMove, { passive: true });
      wrap.addEventListener('mouseleave', onLeave, { passive: true });
      this.cleanupListeners.push(
        () => wrap.removeEventListener('mousemove', onMove),
        () => wrap.removeEventListener('mouseleave', onLeave),
      );

      this.resizeObs = new ResizeObserver(() => {
        const nw = wrap.clientWidth || window.innerWidth;
        const nh = wrap.clientHeight || window.innerHeight;
        if (Math.abs(nw - w) > 2 || Math.abs(nh - h) > 2) {
          w = nw; h = nh;
          canvas.width = w;
          canvas.height = h;
          for (const n of nos) {
            if (n.x > w) n.x = Math.random() * w;
            if (n.y > h) n.y = Math.random() * h;
          }
        }
      });
      this.resizeObs.observe(wrap);

      const desenharFrame = (mover: boolean) => {
        const dark = document.documentElement.classList.contains('dark');
        ctx.clearRect(0, 0, w, h);
        for (let i = 0; i < nos.length; i++) {
          const a = nos[i];
          if (mover) {
            a.x += a.vx;
            a.y += a.vy;
            if (a.x < 0 || a.x > w) a.vx *= -1;
            if (a.y < 0 || a.y > h) a.vy *= -1;
          }

          for (let j = i + 1; j < nos.length; j++) {
            const b = nos[j];
            const dist = Math.hypot(a.x - b.x, a.y - b.y);
            if (dist < 135) {
              ctx.strokeStyle = dark
                ? `rgba(16, 185, 129, ${(1 - dist / 135) * 0.34})`
                : `rgba(5, 150, 105, ${(1 - dist / 135) * 0.22})`;
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              ctx.stroke();
            }
          }

          const dm = Math.hypot(a.x - mouse.x, a.y - mouse.y);
          if (dm < 150) {
            ctx.strokeStyle = dark
              ? `rgba(52, 211, 153, ${(1 - dm / 150) * 0.65})`
              : `rgba(5, 150, 105, ${(1 - dm / 150) * 0.48})`;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(mouse.x, mouse.y);
            ctx.stroke();
          }

          ctx.fillStyle = dark ? 'rgba(52, 211, 153, 0.82)' : 'rgba(5, 150, 105, 0.58)';
          ctx.beginPath();
          ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
          ctx.fill();
        }
      };

      if (prefersReduced) {
        desenharFrame(false);
        return;
      }

      const loop = () => {
        desenharFrame(true);
        this.rafId = requestAnimationFrame(loop);
      };
      this.rafId = requestAnimationFrame(loop);
    });
  }

  ngOnDestroy() {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.resizeObs?.disconnect();
    this.cleanupListeners.forEach((fn) => fn());
  }
}
