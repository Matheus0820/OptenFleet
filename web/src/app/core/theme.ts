import { Injectable } from '@angular/core';
import { EmpresaResumo } from './models';

export const COR_PRIMARIA_PADRAO = '#10b981';
export const COR_SECUNDARIA_PADRAO = '#059669';

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

const hexParaRgb = (hex: string) => {
  const limpo = hex.replace('#', '');
  const r = parseInt(limpo.slice(0, 2), 16);
  const g = parseInt(limpo.slice(2, 4), 16);
  const b = parseInt(limpo.slice(4, 6), 16);
  return { r, g, b };
};

@Injectable({ providedIn: 'root' })
export class ThemeService {
  aplicarCores(primaria?: string | null, secundaria?: string | null) {
    const p = primaria && HEX_RE.test(primaria) ? primaria : COR_PRIMARIA_PADRAO;
    const s = secundaria && HEX_RE.test(secundaria) ? secundaria : COR_SECUNDARIA_PADRAO;
    const { r, g, b } = hexParaRgb(p);

    const root = document.documentElement.style;
    root.setProperty('--brand-primary', p);
    root.setProperty('--brand-secondary', s);
    root.setProperty('--brand-soft', `rgba(${r}, ${g}, ${b}, 0.12)`);
    root.setProperty('--brand-soft-dark', `rgba(${r}, ${g}, ${b}, 0.22)`);
    root.setProperty('--brand-ring', `rgba(${r}, ${g}, ${b}, 0.28)`);
  }

  aplicarDaEmpresa(empresa: EmpresaResumo | null, ehOptenAdmin: boolean) {
    if (ehOptenAdmin || !empresa?.tema) {
      this.resetar();
      return;
    }
    this.aplicarCores(empresa.tema.corPrimaria, empresa.tema.corSecundaria);
  }

  resetar() {
    this.aplicarCores(COR_PRIMARIA_PADRAO, COR_SECUNDARIA_PADRAO);
  }
}
