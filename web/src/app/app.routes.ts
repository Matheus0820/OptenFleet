import { Routes } from '@angular/router';
import { authGuard, empresaGuard, optenAdminGuard, permissaoGuard } from './core/auth';

export const routes: Routes = [
  { path: '', pathMatch: 'full', loadComponent: () => import('./pages/landing').then((m) => m.Landing) },
  { path: 'login', loadComponent: () => import('./pages/login').then((m) => m.Login) },
  { path: 'cadastro', loadComponent: () => import('./pages/cadastro').then((m) => m.CadastroPage) },
  { path: 'esqueci-senha', loadComponent: () => import('./pages/esqueci-senha').then((m) => m.EsqueciSenhaPage) },
  { path: 'definir-senha/:token', loadComponent: () => import('./pages/definir-senha').then((m) => m.DefinirSenhaPage) },
  { path: 'redefinir-senha/:token', loadComponent: () => import('./pages/definir-senha').then((m) => m.DefinirSenhaPage) },
  { path: 'validar', loadComponent: () => import('./pages/validar').then((m) => m.ValidarRelatorio) },
  { path: 'validar/:codigo', loadComponent: () => import('./pages/validar').then((m) => m.ValidarRelatorio) },
  { path: 'legal', loadComponent: () => import('./pages/legal').then((m) => m.LegalPage) },
  { path: 'legal/:doc', loadComponent: () => import('./pages/legal').then((m) => m.LegalPage) },
  { path: 'campo/:token', loadComponent: () => import('./pages/campo').then((m) => m.CampoPage) },
  { path: 'acompanhar/:token', loadComponent: () => import('./pages/acompanhar').then((m) => m.AcompanharPage) },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./shared/shell').then((m) => m.Shell),
    children: [
      { path: 'admin', pathMatch: 'full', redirectTo: 'admin/resumo' },
      { path: 'admin/:secao', canActivate: [optenAdminGuard], loadComponent: () => import('./pages/admin-opten').then((m) => m.AdminOpten) },
      { path: 'dashboard', canActivate: [empresaGuard], loadComponent: () => import('./pages/dashboard').then((m) => m.Dashboard) },
      { path: 'veiculos', canActivate: [permissaoGuard('frota:ver')], loadComponent: () => import('./pages/veiculos').then((m) => m.Veiculos) },
      { path: 'colaboradores', canActivate: [permissaoGuard('colaboradores:ver')], loadComponent: () => import('./pages/colaboradores').then((m) => m.Colaboradores) },
      { path: 'clientes', canActivate: [permissaoGuard('clientes:ver')], loadComponent: () => import('./pages/clientes').then((m) => m.Clientes) },
      { path: 'servicos', canActivate: [permissaoGuard('clientes:ver')], loadComponent: () => import('./pages/servicos').then((m) => m.Servicos) },
      { path: 'rotas', canActivate: [permissaoGuard('rotas:ver')], loadComponent: () => import('./pages/rotas').then((m) => m.Rotas) },
      { path: 'relatorios', canActivate: [permissaoGuard('relatorios:ver')], loadComponent: () => import('./pages/relatorios').then((m) => m.Relatorios) },
      { path: 'usuarios', canActivate: [permissaoGuard('usuarios:ver')], loadComponent: () => import('./pages/usuarios').then((m) => m.Usuarios) },
      { path: 'suporte', canActivate: [permissaoGuard('suporte:ver')], loadComponent: () => import('./pages/suporte').then((m) => m.Suporte) },
      { path: 'assinatura', canActivate: [permissaoGuard('empresa:personalizar')], loadComponent: () => import('./pages/assinatura').then((m) => m.AssinaturaPage) },
      { path: 'empresa', canActivate: [permissaoGuard('empresa:personalizar')], loadComponent: () => import('./pages/empresa').then((m) => m.EmpresaPage) },
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
    ],
  },
  { path: '**', redirectTo: '' },
];
