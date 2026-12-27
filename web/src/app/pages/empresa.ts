import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, mensagemErro } from '../core/api';
import { Auth } from '../core/auth';
import { EmpresaResumo } from '../core/models';
import { Alerta } from '../shared/ui';

@Component({
  selector: 'app-empresa',
  imports: [FormsModule, Alerta],
  template: `
    <div class="mb-6">
      <h2 class="text-lg font-bold text-gray-800 dark:text-white">Minha Empresa & Assinatura</h2>
      <p class="text-xs text-gray-400">Configure o depósito padrão das rotas, identidade e acompanhe o consumo do plano.</p>
    </div>

    <app-alerta [texto]="erro()" />
    <app-alerta [texto]="sucesso()" tipo="aviso" />

    @if (emp(); as e) {
      <div class="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div class="card space-y-4 p-6">
          <div>
            <p class="label">Assinatura Atual</p>
            <p class="text-2xl font-black text-emerald-600 dark:text-emerald-400">Plano {{ e.plano }}</p>
            <span class="badge mt-1 inline-block">{{ e.status }}</span>
          </div>
          @if (e.uso; as u) {
            <div class="space-y-3 border-t border-gray-100 pt-4 text-xs dark:border-gray-800">
              <div>
                <div class="mb-1 flex justify-between"><span class="text-gray-500">Veículos</span><b>{{ u.veiculos }} / {{ e.limites.maxVeiculos }}</b></div>
                <div class="h-2 rounded-full bg-gray-100 dark:bg-gray-800"><div class="h-2 rounded-full bg-emerald-500" [style.width.%]="pct(u.veiculos, e.limites.maxVeiculos)"></div></div>
              </div>
              <div>
                <div class="mb-1 flex justify-between"><span class="text-gray-500">Usuários com login</span><b>{{ u.usuarios }} / {{ e.limites.maxUsuarios }}</b></div>
                <div class="h-2 rounded-full bg-gray-100 dark:bg-gray-800"><div class="h-2 rounded-full bg-emerald-500" [style.width.%]="pct(u.usuarios, e.limites.maxUsuarios)"></div></div>
              </div>
              <div>
                <div class="mb-1 flex justify-between"><span class="text-gray-500">Rotas no mês</span><b>{{ u.rotasMes }} / {{ e.limites.maxRotasMes }}</b></div>
                <div class="h-2 rounded-full bg-gray-100 dark:bg-gray-800"><div class="h-2 rounded-full bg-emerald-500" [style.width.%]="pct(u.rotasMes, e.limites.maxRotasMes)"></div></div>
              </div>
            </div>
          }
          <p class="text-[11px] text-gray-400">Colaboradores sem login são ilimitados em todos os planos.</p>
        </div>

        <form class="card space-y-5 p-6 lg:col-span-2" (ngSubmit)="salvar()">
          <h3 class="text-sm font-bold text-gray-800 dark:text-white">Dados da Empresa e Depósito</h3>
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div><label class="label" for="nf">Nome fantasia</label><input id="nf" class="input" name="nf" [(ngModel)]="f.nomeFantasia" required /></div>
            <div><label class="label" for="rs">Razão social</label><input id="rs" class="input" name="rs" [(ngModel)]="f.razaoSocial" required /></div>
            <div><label class="label" for="cnpj">CNPJ</label><input id="cnpj" class="input" name="cnpj" [(ngModel)]="f.cnpj" /></div>
            <div><label class="label" for="cor">Cor primária do dashboard</label><input id="cor" class="input h-10 p-1" type="color" name="cor" [(ngModel)]="f.corPrimaria" /></div>
          </div>

          <div class="border-t border-gray-100 pt-4 dark:border-gray-800">
            <h4 class="mb-3 text-xs font-black uppercase tracking-widest text-gray-400">Base / Depósito Operacional</h4>
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div class="sm:col-span-2"><label class="label" for="dn">Nome do depósito</label><input id="dn" class="input" name="dn" [(ngModel)]="f.depositoNome" required /></div>
              <div><label class="label" for="dlat">Latitude</label><input id="dlat" class="input" type="number" step="any" name="dlat" [(ngModel)]="f.latitude" required /></div>
              <div><label class="label" for="dlng">Longitude</label><input id="dlng" class="input" type="number" step="any" name="dlng" [(ngModel)]="f.longitude" required /></div>
            </div>
          </div>

          <button class="btn-primary" type="submit" [disabled]="salvando()">{{ salvando() ? 'Salvando…' : 'Salvar configurações' }}</button>
        </form>
      </div>
    }`,
})
export class EmpresaPage {
  private api = inject(Api);
  private http = inject(HttpClient);
  private auth = inject(Auth);
  emp = signal<EmpresaResumo | null>(null);
  erro = signal(''); sucesso = signal(''); salvando = signal(false);
  f = { nomeFantasia: '', razaoSocial: '', cnpj: '', corPrimaria: '#10b981', depositoNome: '', latitude: -5.843444, longitude: -35.199407 };

  constructor() { this.carregar(); }

  pct(a: number, b: number) { return b > 0 ? Math.min(100, Math.round((a / b) * 100)) : 0; }

  carregar() {
    this.api.get<EmpresaResumo>('empresa').subscribe({
      next: (r) => {
        this.emp.set(r);
        this.f = {
          nomeFantasia: r.nomeFantasia,
          razaoSocial: r.razaoSocial,
          cnpj: r.cnpj ?? '',
          corPrimaria: r.tema?.corPrimaria ?? '#10b981',
          depositoNome: r.deposito?.nome ?? 'Depósito Principal',
          latitude: r.deposito?.latitude ?? -5.843444,
          longitude: r.deposito?.longitude ?? -35.199407,
        };
      },
      error: (e) => this.erro.set(mensagemErro(e)),
    });
  }

  salvar() {
    this.salvando.set(true); this.erro.set(''); this.sucesso.set('');
    this.http.patch<EmpresaResumo>('/api/empresa', {
      nomeFantasia: this.f.nomeFantasia,
      razaoSocial: this.f.razaoSocial,
      cnpj: this.f.cnpj,
      deposito: { nome: this.f.depositoNome, latitude: Number(this.f.latitude), longitude: Number(this.f.longitude) },
      tema: { corPrimaria: this.f.corPrimaria },
    }).subscribe({
      next: (r) => {
        this.salvando.set(false);
        this.sucesso.set('Configurações da empresa atualizadas com sucesso.');
        this.auth.atualizarEmpresa(r);
        this.carregar();
      },
      error: (e) => { this.erro.set(mensagemErro(e)); this.salvando.set(false); },
    });
  }
}
