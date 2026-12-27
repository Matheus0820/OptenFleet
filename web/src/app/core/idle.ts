import { Injectable, OnDestroy, inject, signal } from '@angular/core';
import { Auth } from './auth';

const CHAVE_ATIVIDADE = 'opten.ultimaAtividade';
const EVENTOS = ['pointerdown', 'keydown', 'scroll', 'touchstart', 'click'] as const;

/**
 * Monitora o tempo de INATIVIDADE do usuário autenticado (sem interação).
 * - Sincroniza atividade entre abas via BroadcastChannel / localStorage.
 * - Exibe aviso (modal) 1 minuto antes (ou conforme avisoInatividadeSeg configurado no Painel Opten).
 * - Encerra a sessão automaticamente ao zerar o contador.
 */
@Injectable({ providedIn: 'root' })
export class IdleMonitor implements OnDestroy {
  private auth = inject(Auth);
  private ultimaAtividade = Date.now();
  private ultimoBroadcast = 0;
  private ticker: ReturnType<typeof setInterval> | null = null;
  private canal: BroadcastChannel | null = null;
  private iniciado = false;

  readonly avisoAberto = signal(false);
  readonly segundosRestantes = signal(60);
  readonly confirmando = signal(false);

  private readonly aoInteragir = () => {
    // Enquanto o modal de aviso estiver aberto, exige clique explícito no botão "Continuar conectado".
    if (this.avisoAberto() || !this.auth.logado()) return;
    this.registrarAtividade(true);
  };

  private readonly aoStorage = (ev: StorageEvent) => {
    if (ev.key === CHAVE_ATIVIDADE && ev.newValue) {
      const ts = Number(ev.newValue);
      if (Number.isFinite(ts) && ts > this.ultimaAtividade) {
        this.ultimaAtividade = ts;
        if (this.avisoAberto()) this.avisoAberto.set(false);
      }
    }
  };

  iniciar() {
    if (this.iniciado) return;
    this.iniciado = true;
    this.ultimaAtividade = Date.now();
    this.avisoAberto.set(false);

    for (const ev of EVENTOS) {
      window.addEventListener(ev, this.aoInteragir, { passive: true });
    }
    window.addEventListener('storage', this.aoStorage);

    if (typeof BroadcastChannel !== 'undefined') {
      this.canal = new BroadcastChannel('opten-atividade');
      this.canal.onmessage = (e) => {
        if (e.data?.tipo === 'ATIVIDADE' && typeof e.data.ts === 'number' && e.data.ts > this.ultimaAtividade) {
          this.ultimaAtividade = e.data.ts;
          if (this.avisoAberto()) this.avisoAberto.set(false);
        } else if (e.data?.tipo === 'LOGOUT_INATIVIDADE') {
          this.parar();
          this.auth.limparSessaoLocal('inatividade');
        }
      };
    }

    this.ticker = setInterval(() => this.verificar(), 1000);
  }

  parar() {
    if (!this.iniciado) return;
    this.iniciado = false;
    this.avisoAberto.set(false);
    if (this.ticker) { clearInterval(this.ticker); this.ticker = null; }
    for (const ev of EVENTOS) {
      window.removeEventListener(ev, this.aoInteragir);
    }
    window.removeEventListener('storage', this.aoStorage);
    if (this.canal) { this.canal.close(); this.canal = null; }
  }

  registrarAtividade(propagar = true) {
    const agora = Date.now();
    this.ultimaAtividade = agora;
    if (propagar && agora - this.ultimoBroadcast > 3000) {
      this.ultimoBroadcast = agora;
      this.canal?.postMessage({ tipo: 'ATIVIDADE', ts: agora });
      try { localStorage.setItem(CHAVE_ATIVIDADE, String(agora)); } catch { /* ignore */ }
    }
  }

  continuarConectado() {
    this.confirmando.set(true);
    this.auth.pingAtividade().subscribe({
      next: () => {
        this.confirmando.set(false);
        this.avisoAberto.set(false);
        this.registrarAtividade(true);
      },
      error: () => {
        this.confirmando.set(false);
        this.avisoAberto.set(false);
      },
    });
  }

  sairAgora() {
    this.parar();
    this.auth.logout();
  }

  private verificar() {
    if (!this.auth.logado()) {
      this.parar();
      return;
    }
    const cfg = this.auth.configuracaoSessao();
    const timeoutMs = Math.max(1, cfg.timeoutInatividadeMin) * 60 * 1000;
    const avisoMs = Math.min(timeoutMs - 5000, Math.max(15, cfg.avisoInatividadeSeg) * 1000);
    const restanteMs = timeoutMs - (Date.now() - this.ultimaAtividade);

    if (restanteMs <= 0) {
      this.canal?.postMessage({ tipo: 'LOGOUT_INATIVIDADE' });
      this.parar();
      this.auth.logout('INATIVIDADE');
      return;
    }

    if (restanteMs <= avisoMs) {
      this.segundosRestantes.set(Math.ceil(restanteMs / 1000));
      if (!this.avisoAberto()) this.avisoAberto.set(true);
    } else if (this.avisoAberto()) {
      this.avisoAberto.set(false);
    }
  }

  ngOnDestroy() {
    this.parar();
  }
}
