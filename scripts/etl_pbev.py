#!/usr/bin/env python3
"""
ETL para normalização da tabela oficial INMETRO PBEV (CSV/JSON) para o catálogo
de veículos do Opt.en Fleet (`src/data/catalogo-pbev.json`).

Uso:
  python scripts/etl_pbev.py --validar
  python scripts/etl_pbev.py --entrada pbev_2025.csv --saida src/data/catalogo-pbev.json
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from pathlib import Path

PROPULSOES_VALIDAS = {"ELETRICO", "HIBRIDO", "FLEX", "GASOLINA", "DIESEL"}
CATEGORIAS_VALIDAS = {"Insumos", "Pessoas"}


def normalizar_propulsao(bruto: str) -> str:
    txt = (bruto or "").strip().upper()
    if "ELÉTR" in txt or "ELETR" in txt or txt == "EV":
        return "ELETRICO"
    if "HÍBR" in txt or "HIBR" in txt or "PLUG" in txt:
        return "HIBRIDO"
    if "DIESEL" in txt:
        return "DIESEL"
    if "FLEX" in txt or "ETANOL" in txt:
        return "FLEX"
    return "GASOLINA"


def parse_float(valor, default=None):
    if valor is None:
        return default
    txt = str(valor).strip().replace(",", ".")
    if not txt or txt == "-":
        return default
    try:
        return round(float(txt), 4)
    except ValueError:
        return default


def validar_registro(reg: dict, idx: int) -> list[str]:
    erros = []
    for campo in ("marca", "modelo", "versao", "ano", "propulsao", "categoriaSugerida"):
        if not reg.get(campo):
            erros.append(f"[{idx}] campo obrigatório ausente: {campo}")
    if reg.get("propulsao") not in PROPULSOES_VALIDAS:
        erros.append(f"[{idx}] propulsao inválida: {reg.get('propulsao')}")
    if reg.get("categoriaSugerida") not in CATEGORIAS_VALIDAS:
        erros.append(f"[{idx}] categoriaSugerida inválida: {reg.get('categoriaSugerida')}")
    if not (reg.get("autonomiaBaseKm") and float(reg["autonomiaBaseKm"]) > 0):
        erros.append(f"[{idx}] autonomiaBaseKm deve ser > 0")
    em = reg.get("emissoes") or {}
    for gas in ("co2GPorKm", "noxGPorKm", "coGPorKm", "mpGPorKm"):
        if gas not in em or em[gas] is None or float(em[gas]) < 0:
            erros.append(f"[{idx}] emissoes.{gas} inválido")
    return erros


def importar_csv(caminho_csv: Path) -> list[dict]:
    itens = []
    with caminho_csv.open("r", encoding="utf-8-sig", newline="") as f:
        leitor = csv.DictReader(f, delimiter=";")
        for linha in leitor:
            prop = normalizar_propulsao(linha.get("Propulsao") or linha.get("Combustivel") or "")
            consumo = parse_float(linha.get("Consumo_Urbano_KmL") or linha.get("km_l"))
            tanque = parse_float(linha.get("Tanque_L"), 55.0 if prop != "ELETRICO" else None)
            bateria = parse_float(linha.get("Bateria_kWh"))
            autonomia = parse_float(linha.get("Autonomia_Km")) or (
                round(tanque * consumo, 1) if tanque and consumo else 250.0
            )
            co2 = 0.0 if prop == "ELETRICO" else (parse_float(linha.get("CO2_g_km"), 140.0) or 140.0)
            itens.append({
                "marca": (linha.get("Marca") or "").strip(),
                "modelo": (linha.get("Modelo") or "").strip(),
                "versao": (linha.get("Versao") or "Padrão").strip(),
                "ano": int(parse_float(linha.get("Ano"), 2025)),
                "propulsao": prop,
                "categoriaSugerida": "Insumos" if "FURG" in (linha.get("Categoria") or "").upper() or "PICAPE" in (linha.get("Categoria") or "").upper() else "Pessoas",
                "capacidadeCargaUnidades": int(parse_float(linha.get("Capacidade_Unidades"), 6)),
                "capacidadeCargaKg": int(parse_float(linha.get("Carga_Kg"), 500)),
                "capacidadePessoas": int(parse_float(linha.get("Passageiros"), 5)),
                "capacidadeTanqueL": tanque,
                "capacidadeBateriaKwh": bateria,
                "consumoKmPorL": consumo,
                "consumoKwhPorKm": parse_float(linha.get("Consumo_kWh_km")),
                "autonomiaBaseKm": autonomia,
                "alturaMetros": parse_float(linha.get("Altura_m"), 1.65),
                "emissoes": {
                    "co2GPorKm": co2,
                    "noxGPorKm": 0.0 if prop == "ELETRICO" else (parse_float(linha.get("NOx_g_km"), 0.025) or 0.025),
                    "coGPorKm": 0.0 if prop == "ELETRICO" else (parse_float(linha.get("CO_g_km"), 0.30) or 0.30),
                    "mpGPorKm": 0.0 if prop == "ELETRICO" else (parse_float(linha.get("MP_g_km"), 0.002) or 0.002),
                },
            })
    return itens


def main() -> int:
    parser = argparse.ArgumentParser(description="ETL Catálogo INMETRO PBEV -> Opt.en Fleet")
    parser.add_argument("--entrada", type=Path, help="Arquivo CSV oficial do INMETRO PBEV")
    parser.add_argument("--saida", type=Path, default=Path("src/data/catalogo-pbev.json"))
    parser.add_argument("--validar", action="store_true", help="Valida integridade do arquivo de saída atual")
    args = parser.parse_args()

    if args.entrada:
        dados = importar_csv(args.entrada)
        args.saida.write_text(json.dumps(dados, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"Importados {len(dados)} veículos para {args.saida}")

    if args.validar or not args.entrada:
        dados = json.loads(args.saida.read_text(encoding="utf-8"))
        erros = []
        for idx, reg in enumerate(dados):
            erros.extend(validar_registro(reg, idx))
        if erros:
            print("\n".join(erros), file=sys.stderr)
            return 1
        print(f"Catálogo válido: {len(dados)} veículos (elétricos: {sum(1 for d in dados if d['propulsao'] == 'ELETRICO')})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
