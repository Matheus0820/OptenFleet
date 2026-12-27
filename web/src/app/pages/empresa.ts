import { HttpClient } from '@angular/common/http';
import { Component, OnDestroy, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, mensagemErro } from '../core/api';
import { Auth } from '../core/auth';
import { EmpresaResumo } from '../core/models';
import { COR_PRIMARIA_PADRAO, COR_SECUNDARIA_PADRAO, ThemeService } from '../core/theme';
import { Alerta } from '../shared/ui';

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
  imports: [FormsModule, Alerta],
  template: `
    <div class="mb-6">
      <h2 class="text-lg font-bold text-gray-800 dark:text-white">Aparência, White-Label & Configurações da Empresa</h2>
      <p class="text-xs text-gray-400">Personalize cores com preview ao vivo, envie logos do dashboard e relatórios PDF, ajuste tarifas e o depósito padrão.</p>
    </div>

    <app-alerta [texto]="erro()" />
    <app-alerta [texto]="sucesso()" tipo="aviso" />

    @if (emp(); as e) {
      <div class="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <!-- Coluna esquerda: Assinatura + Preview ao vivo do White-Label -->
        <div class="space-y-6">
          <div class="card space-y-4 p-6">
            <div>
              <p class="label">Assinatura Atual</p>
              <p class="text-2xl font-black" style="color: var(--brand-secondary)">Plano {{ e.plano }}</p>
              <span class="badge mt-1">{{ e.status }}</span>
            </div>
            @if (e.uso; as u) {
              <div class="space-y-3 border-t border-gray-100 pt-4 text-xs dark:border-gray-800">
                <div>
                  <div class="mb-1 flex justify-between"><span class="text-gray-500">Veículos</span><b>{{ u.veiculos }} / {{ e.limites.maxVeiculos }}</b></div>
                  <div class="h-2 rounded-full bg-gray-100 dark:bg-gray-800"><div class="h-2 rounded-full" style="background-color: var(--brand-primary)" [style.width.%]="pct(u.veiculos, e.limites.maxVeiculos)"></div></div>
                </div>
                <div>
                  <div class="mb-1 flex justify-between"><span class="text-gray-500">Usuários com login</span><b>{{ u.usuarios }} / {{ e.limites.maxUsuarios }}</b></div>
                  <div class="h-2 rounded-full bg-gray-100 dark:bg-gray-800"><div class="h-2 rounded-full" style="background-color: var(--brand-primary)" [style.width.%]="pct(u.usuarios, e.limites.maxUsuarios)"></div></div>
                </div>
                <div>
                  <div class="mb-1 flex justify-between"><span class="text-gray-500">Rotas no mês</span><b>{{ u.rotasMes }} / {{ e.limites.maxRotasMes }}</b></div>
                  <div class="h-2 rounded-full bg-gray-100 dark:bg-gray-800"><div class="h-2 rounded-full" style="background-color: var(--brand-primary)" [style.width.%]="pct(u.rotasMes, e.limites.maxRotasMes)"></div></div>
                </div>
              </div>
            }
            <p class="text-[11px] text-gray-400">Colaboradores sem login são ilimitados em todos os planos.</p>
          </div>

          <!-- Preview ao vivo do cabeçalho do relatório PDF + elementos da marca -->
          <div class="card space-y-4 p-5">
            <div class="flex items-center justify-between">
              <p class="label mb-0">Preview White-Label (ao vivo)</p>
              <button type="button" (click)="restaurarCoresPadrao()" class="text-[11px] font-bold text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">Restaurar padrão</button>
            </div>

            <div class="overflow-hidden rounded-2xl border border-gray-200 dark:border-gray-700">
              <div class="p-4 text-white" [style.background-color]="f.corPrimaria" [style.border-bottom]="'4px solid ' + f.corSecundaria">
                <div class="flex items-center gap-3">
                  @if (e.tema.logoRelatorioUrl || e.tema.logoDashboardUrl; as logo) {
                    <img [src]="logo" alt="Logo preview" class="h-10 w-16 rounded-lg bg-white object-contain p-1" />
                  } @else {
                    <div class="flex h-10 w-10 items-center justify-center rounded-lg bg-white/20 text-sm font-black">
                      {{ (f.nomeFantasia || 'O').charAt(0).toUpperCase() }}
                    </div>
                  }
                  <div class="min-w-0">
                    <p class="truncate text-sm font-black leading-tight">{{ f.nomeFantasia || 'Sua Empresa' }}</p>
                    <p class="truncate text-[10px] opacity-85">Relatório ESG Assinado Digitalmente</p>
                  </div>
                </div>
              </div>
              <div class="space-y-2.5 bg-white p-4 text-xs dark:bg-gray-900">
                <div class="flex items-center justify-between">
                  <span class="badge">Cor da Marca</span>
                  <span class="font-mono text-[10px] text-gray-400">{{ f.corPrimaria }} / {{ f.corSecundaria }}</span>
                </div>
                <div class="flex items-center justify-between rounded-xl p-2.5 text-[11px] font-bold"
                     style="background-color: var(--brand-soft); color: var(--brand-secondary)">
                  <span>Item ativo no menu</span>
                  <span>→</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Coluna direita: Logos + Cores + Tarifas + Depósito -->
        <div class="space-y-6 lg:col-span-2">
          <!-- Upload de Logos -->
          <div class="card space-y-4 p-6">
            <div>
              <h3 class="text-sm font-bold text-gray-800 dark:text-white">Logos da Empresa</h3>
              <p class="text-xs text-gray-400">PNG, JPEG ou WebP (máx. 2 MB). Validação de assinatura binária e remoção automática de metadados EXIF.</p>
            </div>
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <!-- Logo Dashboard -->
              <div class="flex flex-col justify-between gap-3 rounded-2xl border border-gray-100 bg-gray-50/70 p-4 dark:border-gray-800 dark:bg-gray-800/40">
                <div class="flex items-center gap-3">
                  <div class="flex h-14 w-20 shrink-0 items-center justify-center rounded-xl border border-gray-200 bg-white p-1.5 dark:border-gray-700 dark:bg-gray-900">
                    <img [src]="e.tema.logoDashboardUrl || 'logo.png'" alt="Logo do dashboard" class="max-h-full max-w-full object-contain" />
                  </div>
                  <div class="min-w-0">
                    <p class="text-xs font-bold text-gray-800 dark:text-white">Logo do Dashboard</p>
                    <p class="text-[11px] text-gray-400">Exibida na barra lateral do sistema.</p>
                  </div>
                </div>
                <div class="flex flex-wrap gap-2">
                  <label class="btn-primary cursor-pointer py-2! text-[11px]">
                    {{ enviandoLogo() === 'dashboard' ? 'Enviando…' : 'Enviar logo' }}
                    <input type="file" accept="image/png,image/jpeg,image/webp" class="sr-only" [disabled]="!!enviandoLogo()" (change)="aoEnviarLogo($event, 'dashboard')" />
                  </label>
                  @if (e.tema.logoDashboardUrl) {
                    <button type="button" [disabled]="!!enviandoLogo()" (click)="removerLogo('dashboard')"
                            class="rounded-xl border border-gray-200 px-3 py-2 text-[11px] font-bold text-gray-500 hover:border-red-300 hover:text-red-500 dark:border-gray-700 dark:text-gray-300">
                      Remover
                    </button>
                  }
                </div>
              </div>

              <!-- Logo Relatórios PDF -->
              <div class="flex flex-col justify-between gap-3 rounded-2xl border border-gray-100 bg-gray-50/70 p-4 dark:border-gray-800 dark:bg-gray-800/40">
                <div class="flex items-center gap-3">
                  <div class="flex h-14 w-20 shrink-0 items-center justify-center rounded-xl border border-gray-200 bg-white p-1.5 dark:border-gray-700 dark:bg-gray-900">
                    <img [src]="e.tema.logoRelatorioUrl || e.tema.logoDashboardUrl || 'logo.png'" alt="Logo dos relatórios" class="max-h-full max-w-full object-contain" />
                  </div>
                  <div class="min-w-0">
                    <p class="text-xs font-bold text-gray-800 dark:text-white">Logo dos Relatórios PDF</p>
                    <p class="text-[11px] text-gray-400">Aplicada no cabeçalho dos PDFs assinados.</p>
                  </div>
                </div>
                <div class="flex flex-wrap gap-2">
                  <label class="btn-primary cursor-pointer py-2! text-[11px]">
                    {{ enviandoLogo() === 'relatorio' ? 'Enviando…' : 'Enviar logo PDF' }}
                    <input type="file" accept="image/png,image/jpeg,image/webp" class="sr-only" [disabled]="!!enviandoLogo()" (change)="aoEnviarLogo($event, 'relatorio')" />
                  </label>
                  @if (e.tema.logoRelatorioUrl) {
                    <button type="button" [disabled]="!!enviandoLogo()" (click)="removerLogo('relatorio')"
                            class="rounded-xl border border-gray-200 px-3 py-2 text-[11px] font-bold text-gray-500 hover:border-red-300 hover:text-red-500 dark:border-gray-700 dark:text-gray-300">
                      Remover
                    </button>
                  }
                </div>
              </div>
            </div>
          </div>

          <!-- Formulário Principal -->
          <form class="card space-y-6 p-6" (ngSubmit)="salvar()">
            <!-- Cores & Aparência -->
            <div class="space-y-4">
              <h3 class="text-sm font-bold text-gray-800 dark:text-white">Cores do Dashboard & Relatórios</h3>
              <div class="flex flex-wrap gap-2">
                @for (pal of paletas; track pal.nome) {
                  <button type="button" (click)="aplicarPaleta(pal)"
                          class="flex items-center gap-2 rounded-xl border px-3 py-1.5 text-[11px] font-bold transition-colors"
                          [class]="f.corPrimaria.toLowerCase() === pal.primaria.toLowerCase() ? 'border-gray-900 bg-gray-900 text-white dark:border-white dark:bg-white dark:text-gray-900' : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300'">
                    <span class="h-3 w-3 rounded-full" [style.background-color]="pal.primaria"></span>
                    {{ pal.nome }}
                  </button>
                }
              </div>

              <div class="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label class="label" for="corP">Cor primária</label>
                  <div class="flex items-center gap-2">
                    <input id="corP" class="h-10 w-12 cursor-pointer rounded-xl border border-gray-200 bg-white p-1 dark:border-gray-700 dark:bg-gray-800" type="color" name="corP" [(ngModel)]="f.corPrimaria" (ngModelChange)="atualizarPreview()" />
                    <input class="input font-mono text-xs" name="corPHex" [(ngModel)]="f.corPrimaria" (ngModelChange)="atualizarPreview()" pattern="^#[0-9a-fA-F]{6}$" />
                  </div>
                </div>
                <div>
                  <label class="label" for="corS">Cor secundária (destaque/hover)</label>
                  <div class="flex items-center gap-2">
                    <input id="corS" class="h-10 w-12 cursor-pointer rounded-xl border border-gray-200 bg-white p-1 dark:border-gray-700 dark:bg-gray-800" type="color" name="corS" [(ngModel)]="f.corSecundaria" (ngModelChange)="atualizarPreview()" />
                    <input class="input font-mono text-xs" name="corSHex" [(ngModel)]="f.corSecundaria" (ngModelChange)="atualizarPreview()" pattern="^#[0-9a-fA-F]{6}$" />
                  </div>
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

            <!-- Dados cadastrais & Tarifas -->
            <div class="border-t border-gray-100 pt-5 dark:border-gray-800">
              <h4 class="mb-3 text-xs font-black uppercase tracking-widest text-gray-400">Dados Cadastrais & Tarifas Operacionais</h4>
              <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div><label class="label" for="nf">Nome fantasia</label><input id="nf" class="input" name="nf" [(ngModel)]="f.nomeFantasia" required /></div>
                <div><label class="label" for="rs">Razão social</label><input id="rs" class="input" name="rs" [(ngModel)]="f.razaoSocial" required /></div>
                <div><label class="label" for="cnpj">CNPJ</label><input id="cnpj" class="input" name="cnpj" [(ngModel)]="f.cnpj" placeholder="00.000.000/0001-00" /></div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="label" for="comb">Combustível (R$/L)</label>
                    <input id="comb" class="input" type="number" step="0.01" min="0" name="comb" [(ngModel)]="f.combustivelPorLitro" required />
                  </div>
                  <div>
                    <label class="label" for="kwh">Energia (R$/kWh)</label>
                    <input id="kwh" class="input" type="number" step="0.01" min="0" name="kwh" [(ngModel)]="f.energiaKwh" required />
                  </div>
                </div>
              </div>
            </div>

            <!-- Base / Depósito -->
            <div class="border-t border-gray-100 pt-5 dark:border-gray-800">
              <h4 class="mb-3 text-xs font-black uppercase tracking-widest text-gray-400">Base / Depósito Operacional</h4>
              <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div class="sm:col-span-2"><label class="label" for="dn">Nome do depósito</label><input id="dn" class="input" name="dn" [(ngModel)]="f.depositoNome" required /></div>
                <div class="sm:col-span-2">
                  <label class="label" for="dmaps">Link do Google Maps do depósito (opcional — preenche lat/lng ao salvar)</label>
                  <input id="dmaps" class="input text-xs" name="dmaps" [(ngModel)]="f.urlMaps" placeholder="https://www.google.com/maps/place/..." />
                </div>
                <div><label class="label" for="dlat">Latitude</label><input id="dlat" class="input" type="number" step="any" name="dlat" [(ngModel)]="f.latitude" required /></div>
                <div><label class="label" for="dlng">Longitude</label><input id="dlng" class="input" type="number" step="any" name="dlng" [(ngModel)]="f.longitude" required /></div>
              </div>
            </div>

            <div class="flex flex-wrap justify-end gap-3 border-t border-gray-100 pt-4 dark:border-gray-800">
              <button class="btn-primary" type="submit" [disabled]="salvando()">{{ salvando() ? 'Salvando…' : 'Salvar aparência e configurações' }}</button>
            </div>
          </form>
        </div>
      </div>
    }`,
})
export class EmpresaPage implements OnDestroy {
  private api = inject(Api);
  private http = inject(HttpClient);
  private auth = inject(Auth);
  private theme = inject(ThemeService);

  paletas = PALETAS;
  emp = signal<EmpresaResumo | null>(null);
  erro = signal(''); sucesso = signal('');
  salvando = signal(false);
  enviandoLogo = signal<'dashboard' | 'relatorio' | null>(null);

  f = {
    nomeFantasia: '', razaoSocial: '', cnpj: '',
    corPrimaria: COR_PRIMARIA_PADRAO, corSecundaria: COR_SECUNDARIA_PADRAO,
    modoPadrao: 'claro' as 'claro' | 'escuro',
    combustivelPorLitro: 6.19, energiaKwh: 0.89,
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
          combustivelPorLitro: r.tarifas?.combustivelPorLitro ?? 6.19,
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
        combustivelPorLitro: Number(this.f.combustivelPorLitro),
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
}
