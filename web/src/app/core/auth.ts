import { HttpClient, HttpInterceptorFn } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, switchMap, tap, throwError } from 'rxjs';
import { ConfiguracaoSessao, EmpresaResumo, Usuario } from './models';

const CHAVE = 'opten.sessao';
const CONFIG_PADRAO: ConfiguracaoSessao = { timeoutInatividadeMin: 30, avisoInatividadeSeg: 60 };

type SessaoLocal = {
  token: string;
  usuario: Usuario;
  empresa: EmpresaResumo | null;
  impersonando?: boolean;
  configuracaoSessao: ConfiguracaoSessao;
};

type RespostaAuth = {
  token_user: string;
  usuario: Usuario;
  empresa?: EmpresaResumo | null;
  impersonando?: boolean;
  configuracaoSessao?: ConfiguracaoSessao;
};

const expirado = (token: string) => {
  try {
    const { exp } = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return !exp || exp * 1000 < Date.now();
  } catch { return true; }
};

@Injectable({ providedIn: 'root' })
export class Auth {
  private http = inject(HttpClient);
  private router = inject(Router);
  private sessao = signal<SessaoLocal | null>(this.ler());

  readonly usuario = computed(() => this.sessao()?.usuario ?? null);
  readonly empresa = computed(() => this.sessao()?.empresa ?? null);
  readonly token = computed(() => this.sessao()?.token ?? null);
  readonly logado = computed(() => !!this.sessao());
  readonly ehOptenAdmin = computed(() => this.usuario()?.escopo === 'OPTEN_ADMIN' && !this.estaImpersonando());
  readonly estaImpersonando = computed(() => Boolean(this.sessao()?.impersonando));
  readonly ehGestor = computed(() => this.usuario()?.nivelAcesso === 'Gestor' || this.ehOptenAdmin());
  readonly configuracaoSessao = computed(() => this.sessao()?.configuracaoSessao ?? CONFIG_PADRAO);

  temPermissao(perm: string): boolean {
    const u = this.usuario();
    if (!u) return false;
    if (u.escopo === 'OPTEN_ADMIN' || u.permissoes?.includes('*')) return true;
    return Boolean(u.permissoes?.includes(perm));
  }

  private ler(): SessaoLocal | null {
    try {
      const s: SessaoLocal | null = JSON.parse(localStorage.getItem(CHAVE) ?? 'null');
      return s && !expirado(s.token) ? s : null;
    } catch { return null; }
  }

  private salvar(r: RespostaAuth) {
    const s: SessaoLocal = {
      token: r.token_user,
      usuario: r.usuario,
      empresa: r.empresa ?? null,
      impersonando: Boolean(r.impersonando),
      configuracaoSessao: r.configuracaoSessao ?? CONFIG_PADRAO,
    };
    this.sessao.set(s);
    try { localStorage.setItem(CHAVE, JSON.stringify(s)); } catch { /* ignore */ }
  }

  atualizarConfiguracaoSessao(cfg: ConfiguracaoSessao) {
    const atual = this.sessao();
    if (!atual) return;
    const prox = { ...atual, configuracaoSessao: cfg };
    this.sessao.set(prox);
    try { localStorage.setItem(CHAVE, JSON.stringify(prox)); } catch { /* ignore */ }
  }

  atualizarEmpresa(empresa: EmpresaResumo) {
    const atual = this.sessao();
    if (!atual) return;
    const prox = { ...atual, empresa };
    this.sessao.set(prox);
    try { localStorage.setItem(CHAVE, JSON.stringify(prox)); } catch { /* ignore */ }
  }

  atualizarUsuario(usuario: Usuario) {
    const atual = this.sessao();
    if (!atual) return;
    const prox = { ...atual, usuario: { ...atual.usuario, ...usuario } };
    this.sessao.set(prox);
    try { localStorage.setItem(CHAVE, JSON.stringify(prox)); } catch { /* ignore */ }
  }

  login(email: string, senha: string, captchaToken?: string) {
    return this.http.post<RespostaAuth>('/api/login', { email, senha, ...(captchaToken && { captchaToken }) }).pipe(
      tap((r) => this.salvar(r)),
    );
  }

  onboardingEmpresa(dados: {
    nomeFantasia: string; razaoSocial?: string; cnpj?: string;
    nomeAdmin: string; email: string; senha: string; aceiteTermos: boolean; captchaToken?: string;
  }) {
    return this.http.post<RespostaAuth>('/api/onboarding/empresa', dados).pipe(
      tap((r) => this.salvar(r)),
    );
  }

  aceitarConvite(dados: { token: string; senha: string; aceiteTermos: boolean; captchaToken?: string }) {
    return this.http.post('/api/auth/aceitar-convite', dados);
  }

  refresh() {
    return this.http.post<RespostaAuth>('/api/auth/refresh', {}).pipe(
      tap((r) => this.salvar(r)),
    );
  }

  pingAtividade() {
    return this.http.post<{ configuracaoSessao: ConfiguracaoSessao }>('/api/auth/ping', {}).pipe(
      tap((r) => { if (r.configuracaoSessao) this.atualizarConfiguracaoSessao(r.configuracaoSessao); }),
    );
  }

  sincronizarPerfil() {
    return this.http.get<{ usuario: Usuario; empresa: EmpresaResumo | null; impersonando?: boolean; configuracaoSessao: ConfiguracaoSessao }>('/api/auth/me').pipe(
      tap((r) => {
        const atual = this.sessao();
        if (!atual) return;
        const prox: SessaoLocal = {
          ...atual,
          usuario: r.usuario,
          empresa: r.empresa,
          impersonando: Boolean(r.impersonando),
          configuracaoSessao: r.configuracaoSessao ?? atual.configuracaoSessao,
        };
        this.sessao.set(prox);
        try { localStorage.setItem(CHAVE, JSON.stringify(prox)); } catch { /* ignore */ }
      }),
    );
  }

  iniciarAcessoAssistido(empresaId: string, motivo = 'Suporte técnico') {
    return this.http.post<RespostaAuth>(`/api/admin/empresas/${empresaId}/acesso-assistido`, { motivo }).pipe(
      tap((r) => {
        this.salvar({ ...r, impersonando: true });
        this.router.navigateByUrl('/dashboard');
      }),
    );
  }

  encerrarAcessoAssistido() {
    return this.http.post<RespostaAuth>('/api/auth/encerrar-acesso-assistido', {}).pipe(
      tap((r) => {
        this.salvar({ ...r, impersonando: false });
        this.router.navigateByUrl('/admin');
      }),
    );
  }

  limparSessaoLocal(motivo?: 'inatividade') {
    this.sessao.set(null);
    try { localStorage.removeItem(CHAVE); } catch { /* ignore */ }
    this.router.navigate(['/login'], motivo ? { queryParams: { motivo } } : {});
  }

  logout(motivo?: 'INATIVIDADE') {
    const tokenAtual = this.token();
    const redirecionar = () => this.limparSessaoLocal(motivo === 'INATIVIDADE' ? 'inatividade' : undefined);
    if (!tokenAtual) {
      redirecionar();
      return;
    }
    this.http.post('/api/auth/logout', { motivo: motivo ?? 'LOGOUT' }).subscribe({
      next: redirecionar,
      error: redirecionar,
    });
  }
}

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(Auth);
  const token = auth.token();
  const ehAuthPublico = req.url.endsWith('/login') || req.url.endsWith('/auth/refresh') || req.url.endsWith('/onboarding/empresa');
  const autenticada = Boolean(token && req.url.startsWith('/api/') && !ehAuthPublico);
  const chamada = autenticada ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;

  return next(chamada).pipe(
    catchError((e) => {
      if (e.status === 401 && autenticada) {
        if (e.error?.code === 'SESSION_IDLE_EXPIRED') {
          auth.limparSessaoLocal('inatividade');
          return throwError(() => e);
        }
        if (!req.url.endsWith('/auth/logout')) {
          return auth.refresh().pipe(
            switchMap((r) => next(req.clone({ setHeaders: { Authorization: `Bearer ${r.token_user}` } }))),
            catchError((errRefresh) => {
              const motivo = errRefresh?.error?.code === 'SESSION_IDLE_EXPIRED' ? 'inatividade' : undefined;
              auth.limparSessaoLocal(motivo);
              return throwError(() => errRefresh);
            }),
          );
        }
        auth.limparSessaoLocal();
      }
      return throwError(() => e);
    }),
  );
};

export const authGuard: CanActivateFn = () =>
  inject(Auth).logado() || inject(Router).createUrlTree(['/login']);

export const optenAdminGuard: CanActivateFn = () =>
  inject(Auth).ehOptenAdmin() || inject(Router).createUrlTree(['/dashboard']);

export const empresaGuard: CanActivateFn = () => {
  const auth = inject(Auth);
  if (auth.ehOptenAdmin()) return inject(Router).createUrlTree(['/admin']);
  return Boolean(auth.usuario()?.empresaId) || inject(Router).createUrlTree(['/login']);
};

export const gestorGuard: CanActivateFn = () =>
  inject(Auth).ehGestor() || inject(Router).createUrlTree(['/dashboard']);

export const permissaoGuard = (perm: string): CanActivateFn => () => {
  const auth = inject(Auth);
  if (auth.ehOptenAdmin()) return inject(Router).createUrlTree(['/admin']);
  return auth.temPermissao(perm) || inject(Router).createUrlTree(['/dashboard']);
};
