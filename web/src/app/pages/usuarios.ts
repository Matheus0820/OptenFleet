import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, mensagemErro } from '../core/api';
import { Auth } from '../core/auth';
import { Colaborador, ConviteUsuario, Usuario } from '../core/models';
import { Alerta, ConfirmModal, Modal, PasswordInput } from '../shared/ui';

const PERFIS = [
  { id: 'ADMIN_EMPRESA', rotulo: 'Admin da Empresa' },
  { id: 'GESTOR_OPERACOES', rotulo: 'Gestor de Operações' },
  { id: 'FINANCEIRO_ESG', rotulo: 'Financeiro / ESG' },
  { id: 'TECNICO_CAMPO', rotulo: 'Técnico de Campo' },
];
const FUNCOES = ['Ajudante', 'Técnico', 'Engenheiro', 'Estagiário'];

type ModoCampo = 'nenhum' | 'existente' | 'criar';
type PermItem = { id: string; modulo: string; titulo: string };

const METADADOS_PERMISSOES: Record<string, { modulo: string; titulo: string }> = {
  'dashboard:ver': { modulo: 'Painel', titulo: 'Ver Visão Geral' },
  'rotas:ver': { modulo: 'Rotas', titulo: 'Visualizar rotas' },
  'rotas:gerar': { modulo: 'Rotas', titulo: 'Gerar rotas otimizadas' },
  'rotas:excluir': { modulo: 'Rotas', titulo: 'Excluir rotas' },
  'clientes:ver': { modulo: 'Clientes', titulo: 'Visualizar clientes' },
  'clientes:gerenciar': { modulo: 'Clientes', titulo: 'Criar/editar clientes' },
  'frota:ver': { modulo: 'Frota', titulo: 'Visualizar veículos' },
  'frota:gerenciar': { modulo: 'Frota', titulo: 'Gerenciar veículos' },
  'colaboradores:ver': { modulo: 'Equipe', titulo: 'Visualizar colaboradores' },
  'colaboradores:gerenciar': { modulo: 'Equipe', titulo: 'Gerenciar colaboradores' },
  'usuarios:ver': { modulo: 'Usuários & Empresa', titulo: 'Visualizar usuários' },
  'usuarios:gerenciar': { modulo: 'Usuários & Empresa', titulo: 'Gerenciar usuários/permissões' },
  'empresa:personalizar': { modulo: 'Usuários & Empresa', titulo: 'Configurar empresa' },
  'relatorios:ver': { modulo: 'Relatórios & Suporte', titulo: 'Visualizar relatórios' },
  'relatorios:exportar': { modulo: 'Relatórios & Suporte', titulo: 'Exportar relatórios' },
  'suporte:ver': { modulo: 'Relatórios & Suporte', titulo: 'Ver chamados' },
  'suporte:abrir': { modulo: 'Relatórios & Suporte', titulo: 'Abrir/responder chamados' },
};

const agrupar = (lista: PermItem[]) => {
  const mapa = new Map<string, PermItem[]>();
  for (const item of lista) {
    const arr = mapa.get(item.modulo) ?? [];
    arr.push(item);
    mapa.set(item.modulo, arr);
  }
  return [...mapa.entries()].map(([modulo, itens]) => ({ modulo, itens }));
};

@Component({
  selector: 'app-usuarios',
  imports: [FormsModule, DatePipe, Alerta, Modal, ConfirmModal, PasswordInput],
  template: `
    <div class="mb-6 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="text-lg font-bold text-gray-800 dark:text-white">Usuários & Permissões</h2>
        <p class="text-xs text-gray-400">Gerencie acessos, perfis, permissões granulares e vínculo com colaboradores de campo.</p>
      </div>
      @if (auth.temPermissao('usuarios:gerenciar')) {
        <div class="flex gap-2">
          <button class="btn-dark" type="button" (click)="abrirConvite()">+ Convidar por Link</button>
          <button class="btn-primary" type="button" (click)="abrirNovo()">+ Novo Usuário</button>
        </div>
      }
    </div>

    <app-alerta [texto]="erro()" />
    <app-alerta [texto]="aviso()" tipo="aviso" />

    <div class="card mt-4 overflow-x-auto">
      <table class="w-full min-w-[760px] text-left text-sm">
        <thead class="bg-gray-50 text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:bg-gray-800">
          <tr><th class="th">Usuário</th><th class="th">Perfil</th><th class="th">Campo</th><th class="th">Permissões</th><th class="th">Status</th><th class="th text-center">Ações</th></tr>
        </thead>
        <tbody class="divide-y divide-gray-50 dark:divide-gray-800">
          @for (u of usuarios(); track u.id) {
            <tr class="hover:bg-gray-50/50 dark:hover:bg-gray-800/50">
              <td class="px-6 py-4 font-bold dark:text-white">{{ u.nome }}<span class="block text-[11px] font-normal text-gray-400">{{ u.email }}</span></td>
              <td class="px-6 py-4"><span class="badge">{{ rotuloPerfil(u.perfil) }}</span></td>
              <td class="px-6 py-4 text-xs">
                @if (u.colaborador; as col) {
                  <span class="inline-flex whitespace-nowrap rounded-full bg-blue-50 px-2.5 py-1 text-[10px] font-bold text-blue-600 dark:bg-blue-900/30 dark:text-blue-300">
                    {{ col.funcao }} · {{ col.horaInicioExpediente }}h–{{ col.horaFimExpediente }}h
                  </span>
                } @else {
                  <span class="whitespace-nowrap text-gray-400">Apenas escritório</span>
                }
              </td>
              <td class="px-6 py-4 text-xs text-gray-500 dark:text-gray-400">{{ u.permissoes.length }} permissões</td>
              <td class="px-6 py-4">
                <span class="inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-bold"
                      [class]="u.ativo !== false ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300' : 'bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-300'">
                  {{ u.ativo !== false ? 'Ativo' : 'Desativado' }}
                </span>
              </td>
              <td class="px-6 py-4 text-center">
                @if (auth.temPermissao('usuarios:gerenciar')) {
                  <div class="inline-flex items-center gap-1">
                    <button class="p-2 text-gray-400 hover:text-emerald-600 dark:hover:text-emerald-400" type="button" [attr.aria-label]="'Enviar link de senha para ' + u.nome" title="Enviar link de definição de senha por e-mail" (click)="reenviarLinkSenha(u)">
                      <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>
                    </button>
                    <button class="p-2 text-gray-400 hover:text-emerald-600 dark:hover:text-emerald-400" type="button" [attr.aria-label]="'Editar ' + u.nome" (click)="editar(u)">
                      <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>
                    </button>
                    @if (u.id !== auth.usuario()?.id) {
                      <button class="p-2 text-red-300 hover:text-red-500" type="button" [attr.aria-label]="'Remover ' + u.nome" (click)="alvoRemocao.set(u)">
                        <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6"/></svg>
                      </button>
                    }
                  </div>
                }
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>

    @if (convites().length) {
      <div class="card mt-6 p-6">
        <h3 class="mb-3 text-sm font-bold text-gray-800 dark:text-white">Convites pendentes ({{ convites().length }})</h3>
        <div class="divide-y divide-gray-50 text-xs dark:divide-gray-800">
          @for (c of convites(); track c.id) {
            <div class="flex items-center justify-between py-3">
              <div>
                <p class="font-bold dark:text-white">{{ c.nome }} <span class="font-normal text-gray-400">({{ c.email }})</span></p>
                <p class="text-[11px] text-gray-400">{{ rotuloPerfil(c.perfil) }} · expira em {{ c.expiraEm | date: 'dd/MM HH:mm' }}</p>
              </div>
              @if (auth.temPermissao('usuarios:gerenciar')) {
                <button type="button" class="text-xs font-bold text-red-500 hover:underline" (click)="cancelarConvite(c.id)">Cancelar</button>
              }
            </div>
          }
        </div>
      </div>
    }

    <!-- MODAL CRIAR / EDITAR USUÁRIO COM VÍNCULO DE CAMPO + SELETOR DUPLO (OPÇÃO B) -->
    @if (aberto()) {
      <app-modal [titulo]="editandoId() ? 'Editar Usuário & Permissões' : 'Novo Usuário & Permissões'"
                 subtitulo="Crie um acesso novo, puxe dados de um colaborador existente ou cadastre ambos juntos."
                 largura="largo"
                 (fechar)="aberto.set(false)">
        <form class="space-y-4" (ngSubmit)="salvar()">
          <!-- Vínculo com Colaborador de Campo -->
          @if (!editandoColaboradorExistente()) {
            <div class="rounded-2xl border border-gray-100 bg-gray-50/70 p-3.5 dark:border-gray-800 dark:bg-gray-800/40">
              <p class="label mb-2">Vínculo com Equipe de Campo</p>
              <div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <button type="button" (click)="mudarModoCampo('nenhum')"
                        class="rounded-xl border px-3 py-2 text-xs font-bold transition-colors"
                        [class]="modoCampo() === 'nenhum' ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' : 'border-gray-200 bg-white text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300'">
                  Apenas acesso (escritório)
                </button>
                <button type="button" (click)="mudarModoCampo('existente')"
                        [disabled]="!colaboradoresSemLogin().length"
                        class="rounded-xl border px-3 py-2 text-xs font-bold transition-colors disabled:opacity-45"
                        [class]="modoCampo() === 'existente' ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' : 'border-gray-200 bg-white text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300'">
                  Colaborador existente ({{ colaboradoresSemLogin().length }})
                </button>
                <button type="button" (click)="mudarModoCampo('criar')"
                        class="rounded-xl border px-3 py-2 text-xs font-bold transition-colors"
                        [class]="modoCampo() === 'criar' ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' : 'border-gray-200 bg-white text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300'">
                  + Cadastrar também em campo
                </button>
              </div>

              @if (modoCampo() === 'existente') {
                <div class="mt-3">
                  <label class="label" for="colBusca">Pesquisar colaborador sem acesso (puxa o nome automaticamente)</label>
                  @if (colabSelecionado(); as sel) {
                    <div class="flex items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50/70 px-3.5 py-2.5 dark:border-emerald-800 dark:bg-emerald-950/40">
                      <div class="flex min-w-0 items-center gap-2.5">
                        <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-xs font-black text-white">
                          {{ (sel.nome || '?').charAt(0).toUpperCase() }}
                        </div>
                        <div class="min-w-0">
                          <p class="truncate text-xs font-bold text-gray-800 dark:text-white">{{ sel.nome }}</p>
                          <p class="text-[11px] text-emerald-700 dark:text-emerald-300">{{ sel.funcao }} · {{ sel.horaInicioExpediente }}h–{{ sel.horaFimExpediente }}h · Sem acesso</p>
                        </div>
                      </div>
                      <button type="button"
                              (click)="limparColaboradorSelecionado()"
                              class="shrink-0 rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-bold text-gray-600 transition-colors hover:border-red-300 hover:text-red-500 dark:border-emerald-800 dark:bg-gray-900 dark:text-gray-300">
                        Trocar
                      </button>
                    </div>
                  } @else {
                    <div class="relative">
                      <svg class="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>
                      <input id="colBusca"
                             type="text"
                             autocomplete="off"
                             class="input pl-10!"
                             name="colBusca"
                             role="combobox"
                             [attr.aria-expanded]="dropdownColabAberto()"
                             aria-controls="colBuscaLista"
                             aria-autocomplete="list"
                             [ngModel]="buscaColab()"
                             (ngModelChange)="aoDigitarBuscaColab($event)"
                             (focus)="abrirDropdownColab()"
                             (blur)="fecharDropdownColab()"
                             (keydown)="aoTeclarBuscaColab($event)"
                             placeholder="Digite o nome do colaborador sem acesso…" />
                      @if (buscaColab()) {
                        <button type="button"
                                (mousedown)="$event.preventDefault(); aoDigitarBuscaColab('')"
                                aria-label="Limpar busca"
                                class="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
                          <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
                        </button>
                      }
                      @if (dropdownColabAberto()) {
                        <ul id="colBuscaLista" role="listbox"
                            class="absolute left-0 right-0 z-30 mt-1.5 max-h-48 overflow-y-auto rounded-2xl border border-gray-200 bg-white p-1.5 shadow-xl dark:border-gray-700 dark:bg-gray-900">
                          @for (c of colaboradoresSemLoginFiltrados(); track c.id; let idx = $index) {
                            <li role="option" [attr.aria-selected]="indiceColabAtivo() === idx">
                              <button type="button"
                                      (mousedown)="$event.preventDefault(); selecionarColaborador(c)"
                                      (mouseenter)="indiceColabAtivo.set(idx)"
                                      class="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors"
                                      [class]="indiceColabAtivo() === idx ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200' : 'text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800'">
                                <div class="flex min-w-0 items-center gap-2.5">
                                  <span class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-[11px] font-black text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                                    {{ (c.nome || '?').charAt(0).toUpperCase() }}
                                  </span>
                                  <div class="min-w-0">
                                    <p class="truncate text-xs font-bold">{{ c.nome }}</p>
                                    <p class="text-[10px] text-gray-400">{{ c.funcao }} · {{ c.horaInicioExpediente }}h–{{ c.horaFimExpediente }}h</p>
                                  </div>
                                </div>
                                <span class="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-bold text-gray-500 dark:bg-gray-800 dark:text-gray-400">Sem acesso</span>
                              </button>
                            </li>
                          } @empty {
                            <li class="px-3 py-4 text-center text-xs text-gray-400">
                              Nenhum colaborador sem acesso encontrado para "{{ buscaColab() }}".
                            </li>
                          }
                        </ul>
                      }
                    </div>
                  }
                </div>
              }

              @if (modoCampo() === 'criar') {
                <div class="mt-3 grid grid-cols-2 gap-3">
                  <div>
                    <label class="label" for="cfn">Função em campo</label>
                    <select id="cfn" class="input" name="cfn" [(ngModel)]="f.funcaoCampo">
                      @for (fn of funcoes; track fn) { <option [value]="fn">{{ fn }}</option> }
                    </select>
                  </div>
                  <div>
                    <label class="label" for="chi">Início do expediente (h)</label>
                    <input id="chi" class="input" type="number" min="0" max="23" name="chi" [(ngModel)]="f.horaInicioCampo" required />
                  </div>
                </div>
              }
            </div>
          } @else {
            <p class="rounded-xl bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">
              Vinculado à equipe de campo como <b>{{ editandoColaboradorExistente()!.funcao }}</b> ({{ editandoColaboradorExistente()!.horaInicioExpediente }}h–{{ editandoColaboradorExistente()!.horaFimExpediente }}h).
            </p>
          }

          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div><label class="label" for="un">Nome</label><input id="un" class="input" name="un" [(ngModel)]="f.nome" required placeholder="Ex.: Fernanda Lima" /></div>
            <div><label class="label" for="ue">E-mail</label><input id="ue" class="input" type="email" name="ue" [(ngModel)]="f.email" required placeholder="fernanda@empresa.com.br" /></div>
            <div>
              <label class="label" for="up">Perfil base</label>
              <select id="up" class="input" name="up" [(ngModel)]="f.perfil" (ngModelChange)="aoMudarPerfil($event)">
                @for (p of perfis; track p.id) { <option [value]="p.id">{{ p.rotulo }}</option> }
              </select>
            </div>
            <div>
              @if (!editandoId() && f.enviarLinkSenha) {
                <label class="label">Definição de senha</label>
                <div class="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2.5 text-[11px] font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300">
                  Um link seguro (válido por 48h) será enviado por e-mail para o usuário criar sua senha.
                </div>
              } @else {
                <label class="label" for="us">{{ editandoId() ? 'Nova senha (opcional)' : 'Senha inicial' }}</label>
                <app-password-input inputId="us" name="us" [(valor)]="f.senha" [required]="!editandoId() && !f.enviarLinkSenha" [minlength]="6" autocomplete="new-password" />
              }
            </div>
          </div>

          @if (!editandoId()) {
            <label class="flex items-center gap-2 text-xs font-semibold text-gray-600 dark:text-gray-300">
              <input type="checkbox" name="uelink" [(ngModel)]="f.enviarLinkSenha" class="accent-emerald-600" />
              Enviar link de definição de senha por e-mail (recomendado — evita senha provisória)
            </label>
          }

          @if (editandoId()) {
            <label class="flex items-center gap-2 text-xs font-semibold text-gray-600 dark:text-gray-300">
              <input type="checkbox" name="uat" [(ngModel)]="f.ativo" class="accent-emerald-600" />
              Usuário ativo (desmarque para bloquear acesso sem apagar histórico)
            </label>
          }

          <!-- SELETOR DUPLO AGRUPADO POR MÓDULO + BUSCA (OPÇÃO B) -->
          <div class="border-t border-gray-100 pt-4 dark:border-gray-800">
            <div class="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div class="relative flex-1 sm:max-w-sm">
                <svg class="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>
                <input type="search"
                       class="input py-2! pl-9! text-xs"
                       name="buscaPerm"
                       [ngModel]="buscaPerm()"
                       (ngModelChange)="buscaPerm.set($event)"
                       placeholder="Buscar permissão ou módulo…" />
              </div>
              <div class="flex items-center gap-2">
                <button type="button" (click)="selecionarTodas()"
                        class="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-700 transition-colors hover:bg-emerald-500 hover:text-white dark:border-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300">
                  Selecionar todas
                </button>
                <button type="button" (click)="limparTodas()"
                        class="rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-[11px] font-bold text-gray-500 transition-colors hover:border-red-300 hover:text-red-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300">
                  Limpar todas
                </button>
              </div>
            </div>

            <div class="grid grid-cols-1 gap-3.5 md:grid-cols-2">
              <!-- Esquerda: Não selecionadas -->
              <div class="rounded-2xl border border-gray-200 bg-gray-50/80 p-3 dark:border-gray-800 dark:bg-gray-800/40">
                <div class="mb-2.5 flex items-center justify-between border-b border-gray-200 pb-2 dark:border-gray-700">
                  <span class="text-[10px] font-black uppercase tracking-widest text-gray-500 dark:text-gray-400">Não selecionadas</span>
                  <span class="rounded-full bg-gray-200 px-2 py-0.5 text-[11px] font-extrabold text-gray-700 dark:bg-gray-700 dark:text-gray-200">{{ disponiveisFiltradas().length }}</span>
                </div>
                <div class="max-h-52 space-y-3 overflow-y-auto pr-1">
                  @for (grupo of gruposDisponiveis(); track grupo.modulo) {
                    <div>
                      <div class="mb-1.5 flex items-center justify-between px-1">
                        <span class="text-[10px] font-extrabold uppercase tracking-wider text-gray-400">{{ grupo.modulo }}</span>
                        <button type="button" (click)="adicionarModulo(grupo.modulo)" class="text-[10px] font-bold text-emerald-600 hover:underline dark:text-emerald-400">+ Tudo de {{ grupo.modulo }}</button>
                      </div>
                      <div class="space-y-1.5">
                        @for (item of grupo.itens; track item.id) {
                          <div class="flex items-center justify-between gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-700 transition-colors hover:border-emerald-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200">
                            <span class="truncate">{{ item.titulo }}</span>
                            <button type="button"
                                    (click)="adicionarPermissao(item.id)"
                                    [attr.aria-label]="'Selecionar ' + item.titulo"
                                    title="Mover para selecionadas"
                                    class="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-600 transition-colors hover:bg-emerald-500 hover:text-white dark:bg-emerald-900/50 dark:text-emerald-300 dark:hover:bg-emerald-500 dark:hover:text-white">
                              <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>
                            </button>
                          </div>
                        }
                      </div>
                    </div>
                  } @empty {
                    <p class="py-8 text-center text-xs text-gray-400">Nenhuma permissão disponível.</p>
                  }
                </div>
              </div>

              <!-- Direita: Selecionadas -->
              <div class="rounded-2xl border border-emerald-300 bg-emerald-50/70 p-3 dark:border-emerald-800 dark:bg-emerald-950/30">
                <div class="mb-2.5 flex items-center justify-between border-b border-emerald-200 pb-2 dark:border-emerald-900">
                  <span class="text-[10px] font-black uppercase tracking-widest text-emerald-700 dark:text-emerald-400">Selecionadas para o usuário</span>
                  <span class="rounded-full bg-emerald-500 px-2 py-0.5 text-[11px] font-extrabold text-white">{{ selecionadasFiltradas().length }}</span>
                </div>
                <div class="max-h-52 space-y-3 overflow-y-auto pr-1">
                  @for (grupo of gruposSelecionadas(); track grupo.modulo) {
                    <div>
                      <div class="mb-1.5 flex items-center justify-between px-1">
                        <span class="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">{{ grupo.modulo }}</span>
                        <button type="button" (click)="removerModulo(grupo.modulo)" class="text-[10px] font-bold text-red-500 hover:underline dark:text-red-400">Remover grupo</button>
                      </div>
                      <div class="space-y-1.5">
                        @for (item of grupo.itens; track item.id) {
                          <div class="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs font-semibold text-gray-700 dark:border-emerald-900 dark:bg-gray-900 dark:text-gray-200">
                            <span class="truncate">{{ item.titulo }}</span>
                            <button type="button"
                                    (click)="removerPermissao(item.id)"
                                    [attr.aria-label]="'Remover ' + item.titulo"
                                    title="Devolver para não selecionadas"
                                    class="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-red-100 text-red-600 transition-colors hover:bg-red-500 hover:text-white dark:bg-red-900/40 dark:text-red-300 dark:hover:bg-red-500 dark:hover:text-white">
                              <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5m6 6-6-6 6-6"/></svg>
                            </button>
                          </div>
                        }
                      </div>
                    </div>
                  } @empty {
                    <p class="py-8 text-center text-xs text-gray-400">Nenhuma permissão selecionada.</p>
                  }
                </div>
              </div>
            </div>
          </div>

          <app-alerta [texto]="erroModal()" />

          <div class="flex justify-end gap-3 border-t border-gray-100 pt-4 dark:border-gray-800">
            <button type="button"
                    class="rounded-xl border border-gray-200 px-5 py-2.5 text-xs font-bold text-gray-600 transition-colors hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                    (click)="aberto.set(false)">
              Cancelar
            </button>
            <button class="btn-primary" type="submit" [disabled]="salvando()">
              {{ salvando() ? 'Salvando…' : (editandoId() ? 'Atualizar usuário' : 'Criar usuário') }} ({{ permissoesSel().length }} permissões)
            </button>
          </div>
        </form>
      </app-modal>
    }

    <!-- MODAL CONVITE POR LINK -->
    @if (modalConvite()) {
      <app-modal titulo="Convidar Usuário por Link"
                 subtitulo="Defina o perfil e as permissões antes de gerar o link de convite (válido por 72h)."
                 [largura]="linkGerado() ? 'padrao' : 'largo'"
                 (fechar)="modalConvite.set(false)">
        @if (linkGerado()) {
          <div class="space-y-4">
            <p class="text-sm text-gray-600 dark:text-gray-300">Envie este link para o convidado definir a própria senha (válido por 72h):</p>
            <div class="rounded-xl bg-gray-50 p-3 font-mono text-xs break-all dark:bg-gray-800">{{ linkGerado() }}</div>
            <button type="button" class="btn-primary w-full justify-center" (click)="copiarLink()">Copiar link de convite</button>
          </div>
        } @else {
          <form class="space-y-4" (ngSubmit)="enviarConvite()">
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div><label class="label" for="cn">Nome</label><input id="cn" class="input" name="cn" [(ngModel)]="fc.nome" required /></div>
              <div><label class="label" for="ce">E-mail</label><input id="ce" class="input" type="email" name="ce" [(ngModel)]="fc.email" required /></div>
              <div>
                <label class="label" for="cp">Perfil base</label>
                <select id="cp" class="input" name="cp" [(ngModel)]="fc.perfil" (ngModelChange)="aoMudarPerfil($event)">
                  @for (p of perfis; track p.id) { <option [value]="p.id">{{ p.rotulo }}</option> }
                </select>
              </div>
            </div>

            <div class="border-t border-gray-100 pt-3 dark:border-gray-800">
              <div class="mb-2.5 flex items-center justify-between gap-2">
                <input type="search" class="input max-w-xs py-1.5! text-xs" name="buscaConv" [ngModel]="buscaPerm()" (ngModelChange)="buscaPerm.set($event)" placeholder="Filtrar permissões…" />
                <div class="flex gap-2">
                  <button type="button" (click)="selecionarTodas()" class="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">Todas</button>
                  <button type="button" (click)="limparTodas()" class="rounded-lg border border-gray-200 px-2.5 py-1 text-[11px] font-bold text-gray-500">Limpar</button>
                </div>
              </div>
              <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div class="rounded-2xl border border-gray-200 bg-gray-50/80 p-3 dark:border-gray-800 dark:bg-gray-800/40">
                  <div class="mb-2 flex items-center justify-between border-b border-gray-200 pb-1.5 dark:border-gray-700">
                    <span class="text-[10px] font-black uppercase tracking-widest text-gray-500">Não selecionadas</span>
                    <span class="rounded-full bg-gray-200 px-2 py-0.5 text-[11px] font-bold dark:bg-gray-700">{{ disponiveisFiltradas().length }}</span>
                  </div>
                  <div class="max-h-52 space-y-2.5 overflow-y-auto pr-1">
                    @for (grupo of gruposDisponiveis(); track grupo.modulo) {
                      <div>
                        <div class="mb-1 flex justify-between px-1"><span class="text-[10px] font-bold uppercase text-gray-400">{{ grupo.modulo }}</span><button type="button" (click)="adicionarModulo(grupo.modulo)" class="text-[10px] font-bold text-emerald-600">+ Grupo</button></div>
                        <div class="space-y-1">
                          @for (item of grupo.itens; track item.id) {
                            <div class="flex items-center justify-between gap-2 rounded-xl border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium dark:border-gray-700 dark:bg-gray-900">
                              <span class="truncate">{{ item.titulo }}</span>
                              <button type="button" (click)="adicionarPermissao(item.id)" [attr.aria-label]="'Selecionar ' + item.titulo" class="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-600 hover:bg-emerald-500 hover:text-white">
                                <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>
                              </button>
                            </div>
                          }
                        </div>
                      </div>
                    } @empty { <p class="py-6 text-center text-xs text-gray-400">Todas selecionadas.</p> }
                  </div>
                </div>
                <div class="rounded-2xl border border-emerald-300 bg-emerald-50/70 p-3 dark:border-emerald-800 dark:bg-emerald-950/30">
                  <div class="mb-2 flex items-center justify-between border-b border-emerald-200 pb-1.5 dark:border-emerald-900">
                    <span class="text-[10px] font-black uppercase tracking-widest text-emerald-700 dark:text-emerald-400">Selecionadas</span>
                    <span class="rounded-full bg-emerald-500 px-2 py-0.5 text-[11px] font-bold text-white">{{ selecionadasFiltradas().length }}</span>
                  </div>
                  <div class="max-h-52 space-y-2.5 overflow-y-auto pr-1">
                    @for (grupo of gruposSelecionadas(); track grupo.modulo) {
                      <div>
                        <div class="mb-1 flex justify-between px-1"><span class="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">{{ grupo.modulo }}</span><button type="button" (click)="removerModulo(grupo.modulo)" class="text-[10px] font-bold text-red-500">Remover</button></div>
                        <div class="space-y-1">
                          @for (item of grupo.itens; track item.id) {
                            <div class="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-medium dark:border-emerald-900 dark:bg-gray-900">
                              <span class="truncate">{{ item.titulo }}</span>
                              <button type="button" (click)="removerPermissao(item.id)" [attr.aria-label]="'Remover ' + item.titulo" class="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-red-100 text-red-600 hover:bg-red-500 hover:text-white">
                                <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5m6 6-6-6 6-6"/></svg>
                              </button>
                            </div>
                          }
                        </div>
                      </div>
                    } @empty { <p class="py-6 text-center text-xs text-gray-400">Nenhuma selecionada.</p> }
                  </div>
                </div>
              </div>
            </div>

            <app-alerta [texto]="erroModal()" />
            <div class="flex justify-end gap-3 border-t border-gray-100 pt-3 dark:border-gray-800">
              <button type="button" class="rounded-xl border border-gray-200 px-4 py-2 text-xs font-bold text-gray-600 dark:border-gray-700 dark:text-gray-300" (click)="modalConvite.set(false)">Cancelar</button>
              <button class="btn-primary" type="submit" [disabled]="salvando()">{{ salvando() ? 'Gerando…' : 'Gerar link de convite' }} ({{ permissoesSel().length }})</button>
            </div>
          </form>
        }
      </app-modal>
    }

    @if (alvoRemocao(); as u) {
      <app-confirmar titulo="Remover usuário"
                     [mensagem]="'Deseja remover o acesso de ' + u.nome + ' (' + u.email + ')?'"
                     [carregando]="removendo()"
                     (cancelar)="alvoRemocao.set(null)"
                     (confirmar)="confirmarRemocao()" />
    }`,
})
export class Usuarios {
  private api = inject(Api);
  auth = inject(Auth);
  perfis = PERFIS;
  funcoes = FUNCOES;
  usuarios = signal<Usuario[]>([]);
  colaboradores = signal<Colaborador[]>([]);
  convites = signal<ConviteUsuario[]>([]);
  catalogo = signal<string[]>([]);
  mapaPerfis = signal<Record<string, string[]>>({});
  erro = signal(''); aviso = signal(''); erroModal = signal('');
  aberto = signal(false); modalConvite = signal(false); salvando = signal(false);
  editandoId = signal<string | null>(null);
  editandoColaboradorExistente = signal<Usuario['colaborador']>(null);
  alvoRemocao = signal<Usuario | null>(null); removendo = signal(false);
  linkGerado = signal('');

  modoCampo = signal<ModoCampo>('criar');
  buscaColab = signal('');
  dropdownColabAberto = signal(false);
  indiceColabAtivo = signal(0);
  colabSelecionado = signal<Colaborador | null>(null);
  permissoesSel = signal<string[]>([]);
  buscaPerm = signal('');

  colaboradoresSemLogin = computed(() => this.colaboradores().filter((c) => !c.temLogin && !c.user_id));

  colaboradoresSemLoginFiltrados = computed(() => {
    const q = this.buscaColab().trim().toLowerCase();
    const lista = this.colaboradoresSemLogin();
    if (!q) return lista;
    return lista.filter((c) =>
      (c.nome ?? '').toLowerCase().includes(q)
      || c.funcao.toLowerCase().includes(q),
    );
  });

  catalogoItens = computed<PermItem[]>(() =>
    this.catalogo().map((id) => ({
      id,
      modulo: METADADOS_PERMISSOES[id]?.modulo ?? id.split(':')[0],
      titulo: METADADOS_PERMISSOES[id]?.titulo ?? id,
    })),
  );

  private filtrar = (lista: PermItem[]) => {
    const q = this.buscaPerm().trim().toLowerCase();
    if (!q) return lista;
    return lista.filter((p) => p.titulo.toLowerCase().includes(q) || p.modulo.toLowerCase().includes(q) || p.id.toLowerCase().includes(q));
  };

  disponiveisFiltradas = computed(() => {
    const sel = new Set(this.permissoesSel());
    return this.filtrar(this.catalogoItens().filter((p) => !sel.has(p.id)));
  });

  selecionadasFiltradas = computed(() => {
    const sel = new Set(this.permissoesSel());
    return this.filtrar(this.catalogoItens().filter((p) => sel.has(p.id)));
  });

  gruposDisponiveis = computed(() => agrupar(this.disponiveisFiltradas()));
  gruposSelecionadas = computed(() => agrupar(this.selecionadasFiltradas()));

  f: any = { nome: '', email: '', perfil: 'TECNICO_CAMPO', senha: '', enviarLinkSenha: true, ativo: true, colaboradorId: '', funcaoCampo: 'Técnico', horaInicioCampo: 8 };
  fc = { nome: '', email: '', perfil: 'TECNICO_CAMPO' };

  constructor() {
    this.carregar();
    this.api.get<{ permissoes: string[]; perfis: Record<string, string[]> }>('usuarios/permissoes/catalogo').subscribe({
      next: (r) => { this.catalogo.set(r.permissoes); this.mapaPerfis.set(r.perfis); },
      error: () => {},
    });
  }

  rotuloPerfil(id: string) { return PERFIS.find((p) => p.id === id)?.rotulo ?? id; }

  carregar() {
    this.api.list<Usuario>('usuarios').subscribe({ next: (r) => this.usuarios.set(r), error: (e) => this.erro.set(mensagemErro(e)) });
    this.api.list<ConviteUsuario>('usuarios/convites').subscribe({ next: (r) => this.convites.set(r), error: () => {} });
    if (this.auth.temPermissao('colaboradores:ver')) {
      this.api.list<Colaborador>('colaboradores').subscribe({ next: (r) => this.colaboradores.set(r), error: () => {} });
    }
  }

  abrirNovo() {
    this.editandoId.set(null);
    this.editandoColaboradorExistente.set(null);
    this.buscaPerm.set('');
    this.limparEstadoAutocompleteColab();
    this.modoCampo.set('criar'); // Perfil inicial é Técnico de Campo -> sugere já cadastrar em campo!
    this.f = { nome: '', email: '', perfil: 'TECNICO_CAMPO', senha: '', enviarLinkSenha: true, ativo: true, colaboradorId: '', funcaoCampo: 'Técnico', horaInicioCampo: 8 };
    this.permissoesSel.set([...(this.mapaPerfis()['TECNICO_CAMPO'] ?? [])]);
    this.erroModal.set(''); this.aberto.set(true);
  }

  editar(u: Usuario) {
    this.editandoId.set(u.id);
    this.editandoColaboradorExistente.set(u.colaborador ?? null);
    this.buscaPerm.set('');
    this.limparEstadoAutocompleteColab();
    this.modoCampo.set('nenhum');
    this.f = { nome: u.nome, email: u.email, perfil: u.perfil, senha: '', enviarLinkSenha: false, ativo: u.ativo !== false, colaboradorId: '', funcaoCampo: 'Técnico', horaInicioCampo: 8 };
    this.permissoesSel.set([...(u.permissoes ?? [])]);
    this.erroModal.set(''); this.aberto.set(true);
  }

  private limparEstadoAutocompleteColab() {
    this.buscaColab.set('');
    this.dropdownColabAberto.set(false);
    this.indiceColabAtivo.set(0);
    this.colabSelecionado.set(null);
  }

  mudarModoCampo(m: ModoCampo) {
    this.modoCampo.set(m);
    if (m === 'existente') {
      if (!this.colabSelecionado()) {
        this.buscaColab.set('');
        this.indiceColabAtivo.set(0);
        this.dropdownColabAberto.set(true);
      }
    } else {
      this.f.colaboradorId = '';
      this.limparEstadoAutocompleteColab();
    }
  }

  abrirDropdownColab() {
    this.indiceColabAtivo.set(0);
    this.dropdownColabAberto.set(true);
  }

  fecharDropdownColab() {
    this.dropdownColabAberto.set(false);
  }

  aoDigitarBuscaColab(valor: string) {
    this.buscaColab.set(valor);
    this.indiceColabAtivo.set(0);
    this.dropdownColabAberto.set(true);
  }

  selecionarColaborador(c: Colaborador) {
    this.colabSelecionado.set(c);
    this.f.colaboradorId = c.id;
    if (c.nome) this.f.nome = c.nome;
    this.buscaColab.set(c.nome ?? '');
    this.dropdownColabAberto.set(false);
    this.erroModal.set('');
  }

  limparColaboradorSelecionado() {
    this.colabSelecionado.set(null);
    this.f.colaboradorId = '';
    this.buscaColab.set('');
    this.indiceColabAtivo.set(0);
    this.dropdownColabAberto.set(true);
  }

  aoTeclarBuscaColab(ev: KeyboardEvent) {
    const lista = this.colaboradoresSemLoginFiltrados();
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      this.dropdownColabAberto.set(true);
      if (lista.length) this.indiceColabAtivo.set((this.indiceColabAtivo() + 1) % lista.length);
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      this.dropdownColabAberto.set(true);
      if (lista.length) this.indiceColabAtivo.set((this.indiceColabAtivo() - 1 + lista.length) % lista.length);
    } else if (ev.key === 'Enter' && this.dropdownColabAberto()) {
      ev.preventDefault();
      const escolhido = lista[this.indiceColabAtivo()];
      if (escolhido) this.selecionarColaborador(escolhido);
    } else if (ev.key === 'Escape') {
      this.dropdownColabAberto.set(false);
    }
  }

  aoMudarPerfil(perfil: string) {
    this.permissoesSel.set([...(this.mapaPerfis()[perfil] ?? [])]);
    if (!this.editandoId() && this.modoCampo() !== 'existente') {
      this.modoCampo.set(perfil === 'TECNICO_CAMPO' ? 'criar' : 'nenhum');
    }
  }

  adicionarPermissao(id: string) {
    this.permissoesSel.update((lista) => (lista.includes(id) ? lista : [...lista, id]));
  }

  removerPermissao(id: string) {
    this.permissoesSel.update((lista) => lista.filter((p) => p !== id));
  }

  adicionarModulo(modulo: string) {
    const ids = this.catalogoItens().filter((p) => p.modulo === modulo).map((p) => p.id);
    this.permissoesSel.update((lista) => [...new Set([...lista, ...ids])]);
  }

  removerModulo(modulo: string) {
    const remover = new Set(this.catalogoItens().filter((p) => p.modulo === modulo).map((p) => p.id));
    this.permissoesSel.update((lista) => lista.filter((p) => !remover.has(p)));
  }

  selecionarTodas() { this.permissoesSel.set([...this.catalogo()]); }
  limparTodas() { this.permissoesSel.set([]); }

  salvar() {
    if (!this.editandoColaboradorExistente() && this.modoCampo() === 'existente' && !this.f.colaboradorId) {
      this.erroModal.set('Pesquise e selecione um colaborador sem acesso na lista.');
      return;
    }
    this.salvando.set(true); this.erroModal.set('');
    const id = this.editandoId();
    const corpo: any = { nome: this.f.nome, email: this.f.email, perfil: this.f.perfil, permissoes: this.permissoesSel() };
    if (!id && this.f.enviarLinkSenha) {
      corpo.enviarLinkSenha = true;
    } else if (this.f.senha) {
      corpo.senha = this.f.senha;
    }
    if (id) corpo.ativo = this.f.ativo;

    if (!this.editandoColaboradorExistente()) {
      if (this.modoCampo() === 'existente' && this.f.colaboradorId) {
        corpo.colaboradorId = this.f.colaboradorId;
      } else if (this.modoCampo() === 'criar') {
        corpo.criarColaborador = { funcao: this.f.funcaoCampo, horaInicioExpediente: Number(this.f.horaInicioCampo) };
      }
    }

    const req = id ? this.api.update('usuarios', id, corpo) : this.api.create<any>('usuarios', corpo);
    req.subscribe({
      next: (r) => {
        this.aberto.set(false);
        this.salvando.set(false);
        if (!id && this.f.enviarLinkSenha) {
          this.aviso.set(r?.emailStatus === 'SIMULADO'
            ? 'Usuário criado! Link de definição de senha gerado em modo simulado.'
            : 'Usuário criado e link de definição de senha enviado por e-mail!');
        }
        this.carregar();
      },
      error: (e) => { this.erroModal.set(mensagemErro(e)); this.salvando.set(false); },
    });
  }

  reenviarLinkSenha(u: Usuario) {
    this.erro.set('');
    this.aviso.set('');
    this.api.create<{ message: string }>(`usuarios/${u.id}/reenviar-link-senha`, {}).subscribe({
      next: (r) => this.aviso.set(r.message),
      error: (e) => this.erro.set(mensagemErro(e)),
    });
  }

  abrirConvite() {
    this.fc = { nome: '', email: '', perfil: 'TECNICO_CAMPO' };
    this.buscaPerm.set('');
    this.permissoesSel.set([...(this.mapaPerfis()['TECNICO_CAMPO'] ?? [])]);
    this.linkGerado.set(''); this.erroModal.set(''); this.modalConvite.set(true);
  }

  enviarConvite() {
    this.salvando.set(true); this.erroModal.set('');
    this.api.create<ConviteUsuario>('usuarios/convites', { ...this.fc, permissoes: this.permissoesSel() }).subscribe({
      next: (r) => {
        this.salvando.set(false);
        this.linkGerado.set(`${window.location.origin}${r.linkConvite}`);
        this.carregar();
      },
      error: (e) => { this.erroModal.set(mensagemErro(e)); this.salvando.set(false); },
    });
  }

  copiarLink() {
    navigator.clipboard?.writeText(this.linkGerado());
    this.aviso.set('Link de convite copiado para a área de transferência.');
    this.modalConvite.set(false);
  }

  cancelarConvite(id: string) {
    this.api.remove('usuarios/convites', id).subscribe({ next: () => this.carregar(), error: (e) => this.erro.set(mensagemErro(e)) });
  }

  confirmarRemocao() {
    const u = this.alvoRemocao();
    if (!u) return;
    this.removendo.set(true);
    this.api.remove('usuarios', u.id).subscribe({
      next: () => { this.removendo.set(false); this.alvoRemocao.set(null); this.carregar(); },
      error: (e) => { this.removendo.set(false); this.alvoRemocao.set(null); this.erro.set(mensagemErro(e)); },
    });
  }
}
