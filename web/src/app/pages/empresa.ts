import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, OnDestroy, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, mensagemErro } from '../core/api';
import { Auth } from '../core/auth';
import { EmpresaResumo, TarifaRegionalSugestao } from '../core/models';
import { COR_PRIMARIA_PADRAO, COR_SECUNDARIA_PADRAO, ThemeService } from '../core/theme';
import { Alerta, ColorPickerOpten, Modal } from '../shared/ui';

const UFS_LISTA: { uf: string; estado: string }[] = [
  { uf: 'AC', estado: 'Acre' }, { uf: 'AL', estado: 'Alagoas' }, { uf: 'AM', estado: 'Amazonas' },
  { uf: 'AP', estado: 'Amapá' }, { uf: 'BA', estado: 'Bahia' }, { uf: 'CE', estado: 'Ceará' },
  { uf: 'DF', estado: 'Distrito Federal' }, { uf: 'ES', estado: 'Espírito Santo' }, { uf: 'GO', estado: 'Goiás' },
  { uf: 'MA', estado: 'Maranhão' }, { uf: 'MG', estado: 'Minas Gerais' }, { uf: 'MS', estado: 'Mato Grosso do Sul' },
  { uf: 'MT', estado: 'Mato Grosso' }, { uf: 'PA', estado: 'Pará' }, { uf: 'PB', estado: 'Paraíba' },
  { uf: 'PE', estado: 'Pernambuco' }, { uf: 'PI', estado: 'Piauí' }, { uf: 'PR', estado: 'Paraná' },
  { uf: 'RJ', estado: 'Rio de Janeiro' }, { uf: 'RN', estado: 'Rio Grande do Norte' }, { uf: 'RO', estado: 'Rondônia' },
  { uf: 'RR', estado: 'Roraima' }, { uf: 'RS', estado: 'Rio Grande do Sul' }, { uf: 'SC', estado: 'Santa Catarina' },
  { uf: 'SE', estado: 'Sergipe' }, { uf: 'SP', estado: 'São Paulo' }, { uf: 'TO', estado: 'Tocantins' },
];

const PALETAS = [
  { nome: 'Opt.en Esmeralda', primaria: '#10b981', secundaria: '#059669' },
  { nome: 'Azul Solar', primaria: '#2563eb', secundaria: '#1d4ed8' },
  { nome: 'Índigo Pro', primaria: '#4f46e5', secundaria: '#4338ca' },
  { nome: 'Âmbar Energia', primaria: '#f59e0b', secundaria: '#d97706' },
  { nome: 'Roxo Tech', primaria: '#7c3aed', secundaria: '#6d28d9' },
  { nome: 'Grafite Executivo', primaria: '#334155', secundaria: '#0f172a' },
];

@Component({
  selector: 'app-empresa',
  imports: [FormsModule, DatePipe, RouterLink, Alerta, ColorPickerOpten, Modal],
  template: `
    <div class="mb-5 flex flex-wrap items-center justify-between gap-4">
      <div>
        <h2 class="text-xl font-bold tracking-tight text-slate-900 dark:text-white">Minha Empresa & White-Label</h2>
        <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Personalize identidade visual com preview ao vivo, tarifas regionais, depósito padrão e privacidade LGPD.</p>
      </div>
      @if (aba() !== 'lgpd') {
        <button class="btn-primary" type="button" [disabled]="salvando()" (click)="salvar()">
          {{ salvando() ? 'Salvando…' : 'Salvar alterações' }}
        </button>
      }
    </div>

    <app-alerta [texto]="erro()" />
    <app-alerta [texto]="sucesso()" tipo="aviso" />

    <!-- Abas segmentadas -->
    <div class="mb-5 inline-flex flex-wrap rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
      <button type="button" (click)="aba.set('marca')"
              class="rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors"
              [class]="aba() === 'marca' ? 'bg-slate-900 text-white dark:bg-emerald-600' : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'">
        Marca & White-Label
      </button>
      <button type="button" (click)="aba.set('operacao')"
              class="rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors"
              [class]="aba() === 'operacao' ? 'bg-slate-900 text-white dark:bg-emerald-600' : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'">
        Tarifas & Depósito
      </button>
      <button type="button" (click)="aba.set('lgpd')"
              class="rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors"
              [class]="aba() === 'lgpd' ? 'bg-slate-900 text-white dark:bg-emerald-600' : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'">
        Privacidade & LGPD
      </button>
    </div>

    @if (emp(); as e) {
      <div class="grid grid-cols-1 items-start gap-5 lg:grid-cols-3">
        <!-- Coluna principal (2/3): conteúdo da aba ativa -->
        <div class="space-y-5 lg:col-span-2">
          @if (aba() === 'marca') {
            <!-- Upload de Logos -->
            <div class="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/90">
              <div>
                <h3 class="text-sm font-semibold text-slate-900 dark:text-white">Logos da Empresa</h3>
                <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">PNG, JPEG ou WebP (máx. 2 MB) com validação de assinatura e remoção automática de metadados EXIF.</p>
              </div>
              <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <!-- Logo Dashboard -->
                <div class="flex flex-col justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                  <div class="flex items-center gap-3">
                    <div class="flex h-12 w-16 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 dark:border-slate-700 dark:bg-slate-900">
                      <img [src]="e.tema.logoDashboardUrl || 'logo.png'" alt="Logo do dashboard" class="max-h-full max-w-full object-contain" />
                    </div>
                    <div class="min-w-0">
                      <p class="text-xs font-semibold text-slate-900 dark:text-white">Logo do Dashboard</p>
                      <p class="text-[11px] text-slate-500 dark:text-slate-400">Exibida na barra lateral.</p>
                    </div>
                  </div>
                  <div class="flex flex-wrap gap-2">
                    <label class="btn-primary cursor-pointer py-1.5! text-[11px]">
                      {{ enviandoLogo() === 'dashboard' ? 'Enviando…' : 'Enviar logo' }}
                      <input type="file" accept="image/png,image/jpeg,image/webp" class="sr-only" [disabled]="!!enviandoLogo()" (change)="aoEnviarLogo($event, 'dashboard')" />
                    </label>
                    @if (e.tema.logoDashboardUrl) {
                      <button type="button" [disabled]="!!enviandoLogo()" (click)="removerLogo('dashboard')"
                              class="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-600 hover:border-red-300 hover:text-red-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        Remover
                      </button>
                    }
                  </div>
                </div>

                <!-- Logo Relatórios PDF -->
                <div class="flex flex-col justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                  <div class="flex items-center gap-3">
                    <div class="flex h-12 w-16 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 dark:border-slate-700 dark:bg-slate-900">
                      <img [src]="e.tema.logoRelatorioUrl || e.tema.logoDashboardUrl || 'logo.png'" alt="Logo dos relatórios" class="max-h-full max-w-full object-contain" />
                    </div>
                    <div class="min-w-0">
                      <p class="text-xs font-semibold text-slate-900 dark:text-white">Logo dos Relatórios PDF</p>
                      <p class="text-[11px] text-slate-500 dark:text-slate-400">Cabeçalho dos PDFs assinados.</p>
                    </div>
                  </div>
                  <div class="flex flex-wrap gap-2">
                    <label class="btn-primary cursor-pointer py-1.5! text-[11px]">
                      {{ enviandoLogo() === 'relatorio' ? 'Enviando…' : 'Enviar logo PDF' }}
                      <input type="file" accept="image/png,image/jpeg,image/webp" class="sr-only" [disabled]="!!enviandoLogo()" (change)="aoEnviarLogo($event, 'relatorio')" />
                    </label>
                    @if (e.tema.logoRelatorioUrl) {
                      <button type="button" [disabled]="!!enviandoLogo()" (click)="removerLogo('relatorio')"
                              class="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-600 hover:border-red-300 hover:text-red-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        Remover
                      </button>
                    }
                  </div>
                </div>
              </div>
            </div>

            <!-- Cores & Dados Cadastrais -->
            <form class="space-y-5 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/90" (ngSubmit)="salvar()">
              <div class="space-y-4">
                <h3 class="text-sm font-semibold text-slate-900 dark:text-white">Cores do Dashboard & Relatórios</h3>
                <div class="flex flex-wrap gap-1.5">
                  @for (pal of paletas; track pal.nome) {
                    <button type="button" (click)="aplicarPaleta(pal)"
                            class="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors"
                            [class]="f.corPrimaria.toLowerCase() === pal.primaria.toLowerCase()
                              ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'">
                      <span class="h-2.5 w-2.5 rounded-full" [style.background-color]="pal.primaria"></span>
                      {{ pal.nome }}
                    </button>
                  }
                </div>

                <div class="grid grid-cols-1 items-end gap-4 sm:grid-cols-3">
                  <div>
                    <label class="label" for="corP">Cor primária</label>
                    <app-color-picker inputId="corP" rotulo="Cor primária" [valor]="f.corPrimaria" (valorChange)="f.corPrimaria = $event; atualizarPreview()" />
                  </div>
                  <div>
                    <label class="label" for="corS">Cor secundária</label>
                    <app-color-picker inputId="corS" rotulo="Cor secundária" [valor]="f.corSecundaria" (valorChange)="f.corSecundaria = $event; atualizarPreview()" />
                  </div>
                  <div>
                    <label class="label" for="modo">Modo padrão</label>
                    <select id="modo" class="input" name="modo" [(ngModel)]="f.modoPadrao">
                      <option value="claro">Claro</option>
                      <option value="escuro">Escuro</option>
                    </select>
                  </div>
                </div>
              </div>

              <div class="border-t border-slate-100 pt-5 dark:border-slate-800">
                <h4 class="mb-3 text-xs font-semibold text-slate-700 dark:text-slate-300">Dados Cadastrais</h4>
                <div class="grid grid-cols-1 items-end gap-4 sm:grid-cols-3">
                  <div><label class="label" for="nf">Nome fantasia</label><input id="nf" class="input" name="nf" [(ngModel)]="f.nomeFantasia" required /></div>
                  <div><label class="label" for="rs">Razão social</label><input id="rs" class="input" name="rs" [(ngModel)]="f.razaoSocial" required /></div>
                  <div><label class="label" for="cnpj">CNPJ</label><input id="cnpj" class="input" name="cnpj" [(ngModel)]="f.cnpj" placeholder="00.000.000/0001-00" /></div>
                </div>
              </div>

              <div class="flex justify-end border-t border-slate-100 pt-4 dark:border-slate-800">
                <button class="btn-primary" type="submit" [disabled]="salvando()">{{ salvando() ? 'Salvando…' : 'Salvar identidade visual' }}</button>
              </div>
            </form>
          }

          @if (aba() === 'operacao') {
            <form class="space-y-6 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/90" (ngSubmit)="salvar()">
              <!-- Tarifas Regionais -->
              <div class="space-y-4">
                <div>
                  <h3 class="text-sm font-semibold text-slate-900 dark:text-white">Tarifas de Combustível & Energia</h3>
                  <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Usadas pelo algoritmo de otimização para comparar custo por km de veículos a combustão e elétricos.</p>
                </div>

                <div class="flex flex-col gap-3 sm:flex-row sm:items-end">
                  <div class="sm:w-64">
                    <label class="label" for="uf">Estado da operação (UF)</label>
                    <select id="uf" class="input" name="uf" [(ngModel)]="f.uf">
                      @for (u of ufs; track u.uf) {
                        <option [value]="u.uf">{{ u.uf }} — {{ u.estado }}</option>
                      }
                    </select>
                  </div>
                  <button type="button" (click)="sugerirTarifasRegiao()" [disabled]="carregandoSugestao()"
                          class="inline-flex h-[42px] items-center justify-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 disabled:opacity-60 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                    <svg class="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M12 2v4m0 12v4m10-10h-4M6 12H2m15.364-6.364l-2.828 2.828M9.464 14.536l-2.828 2.828m0-11.314l2.828 2.828m5.072 5.072l2.828 2.828" />
                    </svg>
                    {{ carregandoSugestao() ? 'Consultando ANP / ANEEL…' : 'Sugerir médias da região (ANP + ANEEL)' }}
                  </button>
                </div>

                <div class="grid grid-cols-2 items-end gap-4 lg:grid-cols-4">
                  <div>
                    <label class="label whitespace-nowrap" for="gas">Gasolina (R$/L)</label>
                    <input id="gas" class="input tabular-nums" type="number" step="0.01" min="0" name="gas" [(ngModel)]="f.gasolinaPorLitro" required />
                  </div>
                  <div>
                    <label class="label whitespace-nowrap" for="eta">Etanol (R$/L)</label>
                    <input id="eta" class="input tabular-nums" type="number" step="0.01" min="0" name="eta" [(ngModel)]="f.etanolPorLitro" required />
                  </div>
                  <div>
                    <label class="label whitespace-nowrap" for="die">Diesel (R$/L)</label>
                    <input id="die" class="input tabular-nums" type="number" step="0.01" min="0" name="die" [(ngModel)]="f.dieselPorLitro" required />
                  </div>
                  <div>
                    <label class="label whitespace-nowrap" for="kwh">Energia (R$/kWh)</label>
                    <input id="kwh" class="input tabular-nums" type="number" step="0.01" min="0" name="kwh" [(ngModel)]="f.energiaKwh" required />
                  </div>
                </div>

                @if (sugestaoAplicada(); as sug) {
                  <div class="flex items-start gap-2.5 rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-3 text-xs text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-200">
                    <svg class="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <div class="space-y-0.5">
                      <p class="font-semibold">Sugestão aplicada para {{ sug.estado }} ({{ sug.uf }}) · Distribuidora: {{ sug.distribuidora }}</p>
                      <p class="text-[11px] opacity-85">{{ sug.fonteCombustivel }} · {{ sug.fonteEnergia }}. Ajuste livremente e clique em salvar.</p>
                    </div>
                  </div>
                }
              </div>

              <!-- Base / Depósito -->
              <div class="border-t border-slate-100 pt-5 dark:border-slate-800">
                <h3 class="mb-3 text-sm font-semibold text-slate-900 dark:text-white">Base / Depósito Operacional</h3>
                <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div class="sm:col-span-2"><label class="label" for="dn">Nome do depósito</label><input id="dn" class="input" name="dn" [(ngModel)]="f.depositoNome" required /></div>
                  <div class="sm:col-span-2">
                    <label class="label" for="dmaps">Link do Google Maps do depósito (opcional — preenche lat/lng ao salvar)</label>
                    <input id="dmaps" class="input text-xs" name="dmaps" [(ngModel)]="f.urlMaps" placeholder="https://www.google.com/maps/place/..." />
                  </div>
                  <div><label class="label" for="dlat">Latitude</label><input id="dlat" class="input tabular-nums" type="number" step="any" name="dlat" [(ngModel)]="f.latitude" required /></div>
                  <div><label class="label" for="dlng">Longitude</label><input id="dlng" class="input tabular-nums" type="number" step="any" name="dlng" [(ngModel)]="f.longitude" required /></div>
                </div>
              </div>

              <div class="flex justify-end border-t border-slate-100 pt-4 dark:border-slate-800">
                <button class="btn-primary" type="submit" [disabled]="salvando()">{{ salvando() ? 'Salvando…' : 'Salvar tarifas e depósito' }}</button>
              </div>
            </form>
          }

          @if (aba() === 'lgpd') {
            <div class="space-y-5 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/90">
              <div>
                <h3 class="text-sm font-semibold text-slate-900 dark:text-white">Privacidade, Portabilidade & Compliance (LGPD)</h3>
                <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Consulte os documentos jurídicos, exporte os dados da empresa ou agende o encerramento seguro da conta.</p>
              </div>

              <div class="flex flex-wrap gap-2">
                <a routerLink="/legal/termos" target="_blank" class="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-slate-300 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">Termos de Uso</a>
                <a routerLink="/legal/privacidade" target="_blank" class="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-slate-300 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">Política de Privacidade</a>
                <a routerLink="/legal/dpa" target="_blank" class="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-slate-300 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">Acordo de Dados (DPA)</a>
              </div>

              <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                <div>
                  <p class="text-xs font-semibold text-slate-900 dark:text-white">Exportar dados da empresa (JSON)</p>
                  <p class="text-[11px] text-slate-500 dark:text-slate-400">Baixa um pacote estruturado com os cadastros e histórico operacional.</p>
                </div>
                <button type="button" (click)="exportarDadosLgpd()" [disabled]="exportandoLgpd()"
                        class="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  {{ exportandoLgpd() ? 'Gerando pacote…' : 'Exportar JSON' }}
                </button>
              </div>

              @if (e.lgpd?.encerramentoAgendadoPara) {
                <div class="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                  <p class="font-semibold">Encerramento agendado para {{ e.lgpd?.encerramentoAgendadoPara | date: 'dd/MM/yyyy' }}</p>
                  <p class="mt-0.5 opacity-85">Seus dados serão anonimizados após a janela de retenção de 30 dias.</p>
                  <button type="button" (click)="cancelarEncerramento()" class="mt-2 font-semibold underline">
                    Cancelar solicitação de encerramento
                  </button>
                </div>
              } @else {
                <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200/70 bg-red-50/40 p-4 dark:border-red-900/50 dark:bg-red-950/20">
                  <div>
                    <p class="text-xs font-semibold text-red-700 dark:text-red-300">Encerramento & Anonimização LGPD</p>
                    <p class="text-[11px] text-red-600/80 dark:text-red-400/80">Agenda a exclusão definitiva da conta com janela de segurança de 30 dias.</p>
                  </div>
                  <button type="button" (click)="abrirModalEncerramento()"
                          class="rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-600 transition-colors hover:bg-red-50 dark:border-red-900 dark:bg-slate-900 dark:text-red-400">
                    Solicitar encerramento
                  </button>
                </div>
              }
            </div>
          }
        </div>

        <!-- Coluna lateral fixa (1/3): Preview White-Label + Cotas -->
        <div class="space-y-5 lg:sticky lg:top-6">
          <!-- Preview ao vivo do cabeçalho do relatório PDF + elementos da marca -->
          <div class="space-y-3.5 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/90">
            <div class="flex items-center justify-between">
              <p class="text-xs font-semibold text-slate-900 dark:text-white">Preview White-Label (ao vivo)</p>
              <button type="button" (click)="restaurarCoresPadrao()" class="text-[11px] font-semibold text-slate-400 hover:text-slate-700 dark:hover:text-slate-200">Restaurar</button>
            </div>

            <div class="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
              <div class="p-4 text-white" [style.background-color]="f.corPrimaria" [style.border-bottom]="'3px solid ' + f.corSecundaria">
                <div class="flex items-center gap-3">
                  @if (e.tema.logoRelatorioUrl || e.tema.logoDashboardUrl; as logo) {
                    <img [src]="logo" alt="Logo preview" class="h-9 w-14 rounded-lg bg-white object-contain p-1" />
                  } @else {
                    <div class="flex h-9 w-9 items-center justify-center rounded-lg bg-white/20 text-sm font-bold">
                      {{ (f.nomeFantasia || 'O').charAt(0).toUpperCase() }}
                    </div>
                  }
                  <div class="min-w-0">
                    <p class="truncate text-sm font-bold leading-tight">{{ f.nomeFantasia || 'Sua Empresa' }}</p>
                    <p class="truncate text-[10px] opacity-85">Relatório ESG Assinado Digitalmente</p>
                  </div>
                </div>
              </div>
              <div class="space-y-2.5 bg-white p-3.5 text-xs dark:bg-slate-900">
                <div class="flex items-center justify-between">
                  <span class="text-[11px] font-medium text-slate-500">Paleta ativa</span>
                  <span class="font-mono text-[10.5px] text-slate-500">{{ f.corPrimaria }} / {{ f.corSecundaria }}</span>
                </div>
                <div class="flex items-center justify-between rounded-lg px-2.5 py-2 text-[11px] font-semibold"
                     style="background-color: var(--brand-soft); color: var(--brand-secondary)">
                  <span>Item ativo no menu</span>
                  <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
                </div>
              </div>
            </div>
          </div>

          <!-- Assinatura & Cotas -->
          <div class="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/90">
            <div class="flex items-center justify-between">
              <div>
                <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400">Plano Atual</p>
                <p class="text-base font-bold text-slate-900 dark:text-white">Opt.en {{ e.plano }}</p>
              </div>
              <span class="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[10.5px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <span class="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
                {{ e.status }}
              </span>
            </div>
            @if (e.uso; as u) {
              <div class="space-y-3 border-t border-slate-100 pt-3.5 text-xs tabular-nums dark:border-slate-800">
                <div>
                  <div class="mb-1 flex justify-between"><span class="text-slate-500">Veículos</span><b class="text-slate-800 dark:text-slate-200">{{ u.veiculos }} / {{ e.limites.maxVeiculos }}</b></div>
                  <div class="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800"><div class="h-1.5 rounded-full" style="background-color: var(--brand-primary)" [style.width.%]="pct(u.veiculos, e.limites.maxVeiculos)"></div></div>
                </div>
                <div>
                  <div class="mb-1 flex justify-between"><span class="text-slate-500">Usuários com login</span><b class="text-slate-800 dark:text-slate-200">{{ u.usuarios }} / {{ e.limites.maxUsuarios }}</b></div>
                  <div class="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800"><div class="h-1.5 rounded-full" style="background-color: var(--brand-primary)" [style.width.%]="pct(u.usuarios, e.limites.maxUsuarios)"></div></div>
                </div>
                <div>
                  <div class="mb-1 flex justify-between"><span class="text-slate-500">Rotas no mês</span><b class="text-slate-800 dark:text-slate-200">{{ u.rotasMes }} / {{ e.limites.maxRotasMes }}</b></div>
                  <div class="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800"><div class="h-1.5 rounded-full" style="background-color: var(--brand-primary)" [style.width.%]="pct(u.rotasMes, e.limites.maxRotasMes)"></div></div>
                </div>
              </div>
            }
            <a routerLink="/assinatura" class="btn-dark w-full justify-center py-2! text-xs!">
              Gerenciar Plano & Faturas
            </a>
          </div>
        </div>
      </div>
    }

    @if (modalEncerramentoAberto()) {
      <app-modal titulo="Solicitar Encerramento & Anonimização (LGPD)"
                 subtitulo="Aplica-se uma janela de retenção de 30 dias antes da anonimização definitiva dos dados pessoais."
                 (fechar)="modalEncerramentoAberto.set(false)">
        <form class="space-y-4" (ngSubmit)="confirmarEncerramento()">
          <div>
            <label class="label" for="motEnc">Motivo (opcional)</label>
            <textarea id="motEnc" class="input" rows="3" name="motEnc" [(ngModel)]="motivoEncerramento"
                      placeholder="Ex.: Encerramento das operações / migração de sistema"></textarea>
          </div>
          <div class="flex justify-end gap-2">
            <button type="button" (click)="modalEncerramentoAberto.set(false)" class="rounded-xl border border-gray-200 px-4 py-2 text-xs font-bold text-gray-500 dark:border-gray-700">Cancelar</button>
            <button type="submit" [disabled]="processandoLgpd()" class="rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50">
              {{ processandoLgpd() ? 'Agendando…' : 'Confirmar agendamento (30 dias)' }}
            </button>
          </div>
        </form>
      </app-modal>
    }`,
})
export class EmpresaPage implements OnDestroy {
  private api = inject(Api);
  private http = inject(HttpClient);
  private auth = inject(Auth);
  private theme = inject(ThemeService);

  paletas = PALETAS;
  ufs = UFS_LISTA;
  aba = signal<'marca' | 'operacao' | 'lgpd'>('marca');
  emp = signal<EmpresaResumo | null>(null);
  erro = signal(''); sucesso = signal('');
  salvando = signal(false);
  enviandoLogo = signal<'dashboard' | 'relatorio' | null>(null);
  carregandoSugestao = signal(false);
  sugestaoAplicada = signal<TarifaRegionalSugestao | null>(null);
  exportandoLgpd = signal(false);
  modalEncerramentoAberto = signal(false);
  processandoLgpd = signal(false);
  motivoEncerramento = '';

  f = {
    nomeFantasia: '', razaoSocial: '', cnpj: '',
    corPrimaria: COR_PRIMARIA_PADRAO, corSecundaria: COR_SECUNDARIA_PADRAO,
    modoPadrao: 'claro' as 'claro' | 'escuro',
    uf: 'RN',
    gasolinaPorLitro: 6.29, etanolPorLitro: 4.59, dieselPorLitro: 6.09, energiaKwh: 0.89,
    depositoNome: '', urlMaps: '', latitude: -5.843444, longitude: -35.199407,
  };

  constructor() { this.carregar(); }

  ngOnDestroy() {
    // Reverte qualquer preview não salvo para as cores persistidas da empresa.
    this.theme.aplicarDaEmpresa(this.auth.empresa(), this.auth.ehOptenAdmin());
  }

  pct(a: number, b: number) { return b > 0 ? Math.min(100, Math.round((a / b) * 100)) : 0; }

  carregar() {
    this.api.get<EmpresaResumo>('empresa').subscribe({
      next: (r) => {
        this.emp.set(r);
        this.f = {
          nomeFantasia: r.nomeFantasia,
          razaoSocial: r.razaoSocial,
          cnpj: r.cnpj ?? '',
          corPrimaria: r.tema?.corPrimaria ?? COR_PRIMARIA_PADRAO,
          corSecundaria: r.tema?.corSecundaria ?? COR_SECUNDARIA_PADRAO,
          modoPadrao: r.tema?.modoPadrao ?? 'claro',
          uf: r.deposito?.uf ?? 'RN',
          gasolinaPorLitro: r.tarifas?.gasolinaPorLitro ?? r.tarifas?.combustivelPorLitro ?? 6.29,
          etanolPorLitro: r.tarifas?.etanolPorLitro ?? 4.59,
          dieselPorLitro: r.tarifas?.dieselPorLitro ?? r.tarifas?.combustivelPorLitro ?? 6.09,
          energiaKwh: r.tarifas?.energiaKwh ?? 0.89,
          depositoNome: r.deposito?.nome ?? 'Depósito Principal',
          urlMaps: '',
          latitude: r.deposito?.latitude ?? -5.843444,
          longitude: r.deposito?.longitude ?? -35.199407,
        };
        this.theme.aplicarCores(this.f.corPrimaria, this.f.corSecundaria);
      },
      error: (e) => this.erro.set(mensagemErro(e)),
    });
  }

  aplicarPaleta(p: { primaria: string; secundaria: string }) {
    this.f.corPrimaria = p.primaria;
    this.f.corSecundaria = p.secundaria;
    this.atualizarPreview();
  }

  restaurarCoresPadrao() {
    this.f.corPrimaria = COR_PRIMARIA_PADRAO;
    this.f.corSecundaria = COR_SECUNDARIA_PADRAO;
    this.atualizarPreview();
  }

  atualizarPreview() {
    this.theme.aplicarCores(this.f.corPrimaria, this.f.corSecundaria);
  }

  sugerirTarifasRegiao() {
    this.carregandoSugestao.set(true);
    this.erro.set('');
    this.http.get<TarifaRegionalSugestao>(`/api/empresa/tarifas-regionais?uf=${encodeURIComponent(this.f.uf)}`).subscribe({
      next: (sug) => {
        this.carregandoSugestao.set(false);
        this.f.gasolinaPorLitro = sug.gasolinaPorLitro;
        this.f.etanolPorLitro = sug.etanolPorLitro;
        this.f.dieselPorLitro = sug.dieselPorLitro;
        this.f.energiaKwh = sug.energiaKwh;
        this.sugestaoAplicada.set(sug);
      },
      error: (e) => {
        this.carregandoSugestao.set(false);
        this.erro.set(mensagemErro(e));
      },
    });
  }

  aoEnviarLogo(ev: Event, tipo: 'dashboard' | 'relatorio') {
    const input = ev.target as HTMLInputElement;
    const arquivo = input.files?.[0];
    input.value = '';
    if (!arquivo) return;

    this.enviandoLogo.set(tipo); this.erro.set(''); this.sucesso.set('');
    const fd = new FormData();
    fd.append('arquivo', arquivo);
    this.http.post<EmpresaResumo>(`/api/empresa/logo/${tipo}`, fd).subscribe({
      next: (r) => {
        this.enviandoLogo.set(null);
        this.sucesso.set(tipo === 'dashboard' ? 'Logo do dashboard atualizada!' : 'Logo dos relatórios PDF atualizada!');
        this.auth.atualizarEmpresa(r);
        this.emp.set({ ...r, uso: this.emp()?.uso });
      },
      error: (e) => { this.erro.set(mensagemErro(e)); this.enviandoLogo.set(null); },
    });
  }

  removerLogo(tipo: 'dashboard' | 'relatorio') {
    this.enviandoLogo.set(tipo); this.erro.set(''); this.sucesso.set('');
    this.http.delete<EmpresaResumo>(`/api/empresa/logo/${tipo}`).subscribe({
      next: (r) => {
        this.enviandoLogo.set(null);
        this.sucesso.set('Logo removida com sucesso.');
        this.auth.atualizarEmpresa(r);
        this.emp.set({ ...r, uso: this.emp()?.uso });
      },
      error: (e) => { this.erro.set(mensagemErro(e)); this.enviandoLogo.set(null); },
    });
  }

  salvar() {
    this.salvando.set(true); this.erro.set(''); this.sucesso.set('');
    const deposito: Record<string, unknown> = {
      nome: this.f.depositoNome,
      uf: this.f.uf,
      latitude: Number(this.f.latitude),
      longitude: Number(this.f.longitude),
    };
    if (this.f.urlMaps.trim()) deposito['urlMaps'] = this.f.urlMaps.trim();

    this.http.patch<EmpresaResumo>('/api/empresa', {
      nomeFantasia: this.f.nomeFantasia,
      razaoSocial: this.f.razaoSocial,
      cnpj: this.f.cnpj,
      deposito,
      tema: {
        corPrimaria: this.f.corPrimaria,
        corSecundaria: this.f.corSecundaria,
        modoPadrao: this.f.modoPadrao,
      },
      tarifas: {
        combustivelPorLitro: Number(this.f.gasolinaPorLitro),
        gasolinaPorLitro: Number(this.f.gasolinaPorLitro),
        etanolPorLitro: Number(this.f.etanolPorLitro),
        dieselPorLitro: Number(this.f.dieselPorLitro),
        energiaKwh: Number(this.f.energiaKwh),
      },
    }).subscribe({
      next: (r) => {
        this.salvando.set(false);
        this.sucesso.set('Aparência e configurações da empresa salvas com sucesso.');
        this.auth.atualizarEmpresa(r);
        this.theme.aplicarCores(r.tema.corPrimaria, r.tema.corSecundaria);
        this.carregar();
      },
      error: (e) => { this.erro.set(mensagemErro(e)); this.salvando.set(false); },
    });
  }

  exportarDadosLgpd() {
    this.exportandoLgpd.set(true); this.erro.set('');
    this.http.get('/api/empresa/lgpd/exportar', { responseType: 'blob' }).subscribe({
      next: (blob) => {
        this.exportandoLgpd.set(false);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `opten-fleet-lgpd-${(this.f.nomeFantasia || 'empresa').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        this.sucesso.set('Pacote de portabilidade LGPD (JSON) baixado com sucesso.');
      },
      error: (e) => { this.exportandoLgpd.set(false); this.erro.set(mensagemErro(e)); },
    });
  }

  abrirModalEncerramento() {
    this.motivoEncerramento = '';
    this.modalEncerramentoAberto.set(true);
  }

  confirmarEncerramento() {
    this.processandoLgpd.set(true); this.erro.set('');
    this.http.post('/api/empresa/lgpd/encerramento', { motivo: this.motivoEncerramento }).subscribe({
      next: () => {
        this.processandoLgpd.set(false);
        this.modalEncerramentoAberto.set(false);
        this.sucesso.set('Encerramento agendado com janela de retenção de 30 dias (LGPD).');
        this.carregar();
      },
      error: (e) => { this.processandoLgpd.set(false); this.erro.set(mensagemErro(e)); },
    });
  }

  cancelarEncerramento() {
    this.processandoLgpd.set(true); this.erro.set('');
    this.http.delete('/api/empresa/lgpd/encerramento').subscribe({
      next: () => {
        this.processandoLgpd.set(false);
        this.sucesso.set('Solicitação de encerramento cancelada com sucesso.');
        this.carregar();
      },
      error: (e) => { this.processandoLgpd.set(false); this.erro.set(mensagemErro(e)); },
    });
  }
}
