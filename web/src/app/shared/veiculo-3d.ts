import { TipoVeiculo } from '../core/models';

export function anguloDirecaoGraus(de: [number, number], para: [number, number]): number {
  const rad = Math.PI / 180;
  const lat1 = de[0] * rad;
  const lat2 = para[0] * rad;
  const dLng = (para[1] - de[1]) * rad;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

// Ícones 3D Realistas Top-Down (estilo Uber / Google Maps) na cor da empresa
export function svgVeiculoTopDown(tipo: TipoVeiculo | undefined, cor: string, corSec: string): string {
  const uid = `ov${tipo || 'CARRO'}`;
  switch (tipo) {
    case 'MOTO':
      return `<svg width="56" height="56" viewBox="0 0 64 64" fill="none">
        <defs>
          <radialGradient id="${uid}b" cx="50%" cy="100%" r="100%">
            <stop offset="0%" stop-color="#fef08a" stop-opacity="0.62"/><stop offset="100%" stop-color="#fef08a" stop-opacity="0"/>
          </radialGradient>
          <filter id="${uid}s" x="-30%" y="-20%" width="160%" height="150%">
            <feDropShadow dx="0" dy="4" stdDeviation="2.8" flood-color="#0f172a" flood-opacity="0.42"/>
          </filter>
        </defs>
        <path d="M27 12 L20 0 L44 0 L37 12 Z" fill="url(#${uid}b)"/>
        <g filter="url(#${uid}s)">
          <rect x="29" y="8" width="6" height="11" rx="3" fill="#0f172a"/>
          <rect x="28.5" y="45" width="7" height="11" rx="3.2" fill="#0f172a"/>
          <path d="M18 22 C24 19 40 19 46 22" stroke="#334155" stroke-width="3.6" stroke-linecap="round"/>
          <circle cx="18" cy="22" r="2.2" fill="#0f172a"/><circle cx="46" cy="22" r="2.2" fill="#0f172a"/>
          <path d="M26 16 C26 12 38 12 38 16 L40 31 C40 38 38 47 32 48 C26 47 24 38 24 31 Z" fill="${cor}" stroke="#ecfdf5" stroke-width="1.3"/>
          <path d="M27.5 16 C29.5 13.5 34.5 13.5 36.5 16 L35.5 20.5 L28.5 20.5 Z" fill="#1e293b"/>
          <rect x="26.5" y="37" width="11" height="10" rx="3" fill="${corSec}" stroke="#ffffff" stroke-opacity="0.5" stroke-width="1"/>
          <circle cx="32" cy="30" r="6.8" fill="#ffffff" stroke="#0f172a" stroke-width="1.5"/>
          <path d="M26.8 27.5 C29 24.8 35 24.8 37.2 27.5 C35 28.8 29 28.8 26.8 27.5 Z" fill="#0f172a"/>
          <rect x="29.5" y="10.5" width="5" height="2" rx="1" fill="#fef9c3"/>
        </g>
      </svg>`;
    case 'CAMINHAO':
      return `<svg width="56" height="56" viewBox="0 0 64 64" fill="none">
        <defs>
          <linearGradient id="${uid}c" x1="16" y1="5" x2="48" y2="21" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="${cor}"/><stop offset="100%" stop-color="${corSec}"/>
          </linearGradient>
          <linearGradient id="${uid}g" x1="20" y1="8" x2="44" y2="16" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#e0f2fe"/><stop offset="45%" stop-color="#1e293b"/><stop offset="100%" stop-color="#0f172a"/>
          </linearGradient>
          <linearGradient id="${uid}v" x1="14" y1="22" x2="50" y2="60" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#f8fafc"/><stop offset="55%" stop-color="#e2e8f0"/><stop offset="100%" stop-color="#cbd5e1"/>
          </linearGradient>
          <radialGradient id="${uid}b" cx="50%" cy="100%" r="100%">
            <stop offset="0%" stop-color="#fef08a" stop-opacity="0.58"/><stop offset="100%" stop-color="#fef08a" stop-opacity="0"/>
          </radialGradient>
          <filter id="${uid}s" x="-25%" y="-15%" width="150%" height="140%">
            <feDropShadow dx="0" dy="4" stdDeviation="3" flood-color="#0f172a" flood-opacity="0.42"/>
          </filter>
        </defs>
        <path d="M19 8 L12 0 L52 0 L45 8 Z" fill="url(#${uid}b)"/>
        <g filter="url(#${uid}s)">
          <rect x="11.5" y="10" width="5" height="3.2" rx="1.2" fill="${corSec}"/>
          <rect x="47.5" y="10" width="5" height="3.2" rx="1.2" fill="${corSec}"/>
          <rect x="16.5" y="5.5" width="31" height="15" rx="5.5" fill="url(#${uid}c)" stroke="#ecfdf5" stroke-width="1.3"/>
          <path d="M19.5 11.5 C19.5 9.2 23 8.5 32 8.5 C41 8.5 44.5 9.2 44.5 11.5 L43.5 15.5 L20.5 15.5 Z" fill="url(#${uid}g)"/>
          <rect x="19" y="6.6" width="6" height="2.2" rx="1" fill="#fef9c3"/>
          <rect x="39" y="6.6" width="6" height="2.2" rx="1" fill="#fef9c3"/>
          <rect x="27" y="20" width="10" height="3.5" fill="#1e293b"/>
          <rect x="14.5" y="22.5" width="35" height="37" rx="4" fill="url(#${uid}v)" stroke="#0f172a" stroke-width="1.5"/>
          <rect x="17.5" y="25.5" width="29" height="31" rx="2" fill="#ffffff"/>
          <rect x="21" y="28.5" width="22" height="5" rx="2" fill="${cor}"/>
          <line x1="19" y1="38" x2="45" y2="38" stroke="#cbd5e1" stroke-width="1.6"/>
          <line x1="19" y1="44" x2="45" y2="44" stroke="#cbd5e1" stroke-width="1.6"/>
          <line x1="19" y1="50" x2="45" y2="50" stroke="#cbd5e1" stroke-width="1.6"/>
          <rect x="17" y="57.2" width="7" height="1.8" rx="0.9" fill="#ef4444"/>
          <rect x="40" y="57.2" width="7" height="1.8" rx="0.9" fill="#ef4444"/>
        </g>
      </svg>`;
    case 'VAN':
      return `<svg width="56" height="56" viewBox="0 0 64 64" fill="none">
        <defs>
          <linearGradient id="${uid}v" x1="16" y1="6" x2="48" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#f8fafc"/><stop offset="50%" stop-color="#e2e8f0"/><stop offset="100%" stop-color="#cbd5e1"/>
          </linearGradient>
          <linearGradient id="${uid}g" x1="20" y1="14" x2="44" y2="24" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#e0f2fe"/><stop offset="45%" stop-color="#1e293b"/><stop offset="100%" stop-color="#0f172a"/>
          </linearGradient>
          <radialGradient id="${uid}b" cx="50%" cy="100%" r="100%">
            <stop offset="0%" stop-color="#fef08a" stop-opacity="0.58"/><stop offset="100%" stop-color="#fef08a" stop-opacity="0"/>
          </radialGradient>
          <filter id="${uid}s" x="-25%" y="-20%" width="150%" height="150%">
            <feDropShadow dx="0" dy="4" stdDeviation="3" flood-color="#0f172a" flood-opacity="0.4"/>
          </filter>
        </defs>
        <path d="M20 10 L13 0 L51 0 L44 10 Z" fill="url(#${uid}b)"/>
        <g filter="url(#${uid}s)">
          <rect x="13" y="16" width="4.5" height="3.2" rx="1.4" fill="${corSec}"/>
          <rect x="46.5" y="16" width="4.5" height="3.2" rx="1.4" fill="${corSec}"/>
          <rect x="17" y="7" width="30" height="50" rx="8.5" fill="url(#${uid}v)" stroke="${corSec}" stroke-width="1.8"/>
          <rect x="21" y="25" width="22" height="27" rx="3.5" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/>
          <rect x="25" y="29" width="14" height="4" rx="2" fill="${cor}"/>
          <line x1="23" y1="38" x2="41" y2="38" stroke="#e2e8f0" stroke-width="1.6" stroke-linecap="round"/>
          <line x1="23" y1="43" x2="41" y2="43" stroke="#e2e8f0" stroke-width="1.6" stroke-linecap="round"/>
          <line x1="23" y1="48" x2="41" y2="48" stroke="#e2e8f0" stroke-width="1.6" stroke-linecap="round"/>
          <path d="M18.5 14 C18.5 9.5 22 8.2 32 8.2 C42 8.2 45.5 9.5 45.5 14 L45.5 16.5 L18.5 16.5 Z" fill="${cor}"/>
          <path d="M20 17.5 C20 15 24 14 32 14 C40 14 44 15 44 17.5 L42.5 23 C39 22 25 22 21.5 23 Z" fill="url(#${uid}g)"/>
          <rect x="19.5" y="8.5" width="6" height="2.4" rx="1.2" fill="#fef9c3"/>
          <rect x="38.5" y="8.5" width="6" height="2.4" rx="1.2" fill="#fef9c3"/>
          <rect x="19.5" y="54.2" width="6" height="2" rx="1" fill="#ef4444"/>
          <rect x="38.5" y="54.2" width="6" height="2" rx="1" fill="#ef4444"/>
        </g>
      </svg>`;
    default: // CARRO
      return `<svg width="56" height="56" viewBox="0 0 64 64" fill="none">
        <defs>
          <linearGradient id="${uid}c" x1="20" y1="8" x2="44" y2="56" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="${cor}"/><stop offset="100%" stop-color="${corSec}"/>
          </linearGradient>
          <linearGradient id="${uid}g" x1="22" y1="18" x2="42" y2="30" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#e0f2fe"/><stop offset="45%" stop-color="#1e293b"/><stop offset="100%" stop-color="#0f172a"/>
          </linearGradient>
          <radialGradient id="${uid}b" cx="50%" cy="100%" r="100%">
            <stop offset="0%" stop-color="#fef08a" stop-opacity="0.58"/><stop offset="100%" stop-color="#fef08a" stop-opacity="0"/>
          </radialGradient>
          <filter id="${uid}s" x="-25%" y="-20%" width="150%" height="150%">
            <feDropShadow dx="0" dy="4" stdDeviation="3" flood-color="#0f172a" flood-opacity="0.4"/>
          </filter>
        </defs>
        <path d="M21 12 L14 0 L50 0 L43 12 Z" fill="url(#${uid}b)"/>
        <g filter="url(#${uid}s)">
          <rect x="14" y="21" width="5" height="3" rx="1.5" fill="${corSec}"/>
          <rect x="45" y="21" width="5" height="3" rx="1.5" fill="${corSec}"/>
          <rect x="18" y="9" width="28" height="46" rx="11" fill="url(#${uid}c)" stroke="#ecfdf5" stroke-width="1.4"/>
          <path d="M23 12 L25 21 M41 12 L39 21" stroke="#ffffff" stroke-width="1" stroke-opacity="0.55" stroke-linecap="round"/>
          <path d="M22 23 C22 19 25 18 32 18 C39 18 42 19 42 23 L40.5 29 C38 28 26 28 23.5 29 Z" fill="url(#${uid}g)"/>
          <rect x="23.5" y="28.5" width="17" height="14" rx="4.5" fill="${cor}" stroke="#ffffff" stroke-opacity="0.45" stroke-width="1"/>
          <path d="M24 43.5 L40 43.5 L41 48.5 C38 50 26 50 23 48.5 Z" fill="#1e293b"/>
          <rect x="20.5" y="10" width="5.5" height="2.4" rx="1.2" fill="#fef9c3"/>
          <rect x="38" y="10" width="5.5" height="2.4" rx="1.2" fill="#fef9c3"/>
          <rect x="21" y="52.2" width="5.5" height="2" rx="1" fill="#f87171"/>
          <rect x="37.5" y="52.2" width="5.5" height="2" rx="1" fill="#f87171"/>
        </g>
      </svg>`;
  }
}
