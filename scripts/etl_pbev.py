#!/usr/bin/env python3
"""
ETL para normalização da tabela oficial INMETRO PBEV (PDF, CSV ou JSON) para o
catálogo de veículos do Opt.en Fleet (`src/data/catalogo-pbev.json`).

Uso:
  python scripts/etl_pbev.py --validar
  python scripts/etl_pbev.py --entrada pbev_2026.pdf --ano 2026 --mesclar
  python scripts/etl_pbev.py --entrada pbev_2026.pdf --stdout-json
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from pathlib import Path

PROPULSOES_VALIDAS = {"ELETRICO", "HIBRIDO", "FLEX", "GASOLINA", "DIESEL"}
CATEGORIAS_VALIDAS = {"Insumos", "Pessoas"}

# Categorias válidas conhecidas na tabela oficial INMETRO PBEV (1ª coluna).
CATEGORIAS_PBEV = [
    "Utilitário Esportivo Compacto",
    "Utilitário Esportivo Grande",
    "Utilitário Esportivo Médio",
    "Utilitário Esportivo",
    "Fora-de-Estrada",
    "Fora de Estrada",
    "Sub Compacto",
    "Subcompacto",
    "Compacto",
    "Extra Grande",
    "Grande",
    "Médio",
    "Comercial",
    "Picape",
    "Minivan",
    "Furgão",
    "Esportivo",
    "Carga",
]

ESTIMATIVAS_CATEGORIA = {
    "picape": ("Insumos", 10, 950, 5, 72.0, 1.82),
    "comercial": ("Insumos", 12, 1100, 3, 68.0, 2.05),
    "furg": ("Insumos", 12, 1100, 3, 68.0, 2.05),
    "carga": ("Insumos", 12, 1100, 3, 68.0, 2.05),
    "fora": ("Insumos", 8, 700, 5, 70.0, 1.85),
    "utilitário esportivo grande": ("Pessoas", 7, 580, 7, 65.0, 1.78),
    "utilitário esportivo": ("Pessoas", 5, 480, 5, 55.0, 1.66),
    "minivan": ("Pessoas", 7, 560, 7, 56.0, 1.72),
    "sub": ("Pessoas", 4, 380, 4, 42.0, 1.54),
    "compacto": ("Pessoas", 5, 420, 5, 48.0, 1.52),
    "médio": ("Pessoas", 5, 460, 5, 52.0, 1.50),
    "grande": ("Pessoas", 5, 500, 5, 58.0, 1.52),
    "esportivo": ("Pessoas", 2, 320, 2, 58.0, 1.38),
}


def normalizar_propulsao(bruto: str, combustivel: str = "") -> str:
    txt = (bruto or "").strip().upper()
    comb = (combustivel or "").strip().upper()
    if "ELÉTR" in txt or "ELETR" in txt or txt == "EV" or comb == "E":
        return "ELETRICO"
    if "HÍBR" in txt or "HIBR" in txt or "PLUG" in txt:
        return "HIBRIDO"
    if "DIESEL" in txt or comb == "D":
        return "DIESEL"
    if "FLEX" in txt or "ETANOL" in txt or comb in ("F", "EHR"):
        return "FLEX"
    return "GASOLINA"


def parse_float(valor, default=None):
    if valor is None:
        return default
    txt = str(valor).strip().replace("\n", " ").replace(",", ".")
    if not txt or txt in ("-", "\\", "/", "ND", "N.A.", "NA"):
        return default
    m = re.search(r"-?\d+(?:\.\d+)?", txt)
    if not m:
        return default
    try:
        return round(float(m.group(0)), 4)
    except ValueError:
        return default


def capitalizar_marca(marca: str) -> str:
    m = " ".join((marca or "").split()).strip()
    siglas = {"BYD", "BMW", "GWM", "JAC", "JMC", "RAM", "GMC", "VW", "BAIC", "CAOA", "KIA", "GAC", "MG", "GEELY", "OMODA", "JAECOO"}
    if m.upper() in siglas:
        return m.upper()
    return " ".join(p.upper() if p.upper() in siglas else p.capitalize() for p in m.split())


def estimar_por_categoria(categoria_pbev: str, modelo: str = ""):
    chave = f"{categoria_pbev} {modelo}".lower()
    for padrao, spec in ESTIMATIVAS_CATEGORIA.items():
        if padrao in chave:
            return spec
    return ("Pessoas", 5, 450, 5, 52.0, 1.58)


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


def montar_registro_pbev(
    *,
    categoria: str,
    marca: str,
    modelo: str,
    versao: str,
    motor: str,
    prop_bruta: str,
    combustivel: str,
    nmog_nox_mg: float | None,
    co_mg: float | None,
    co2_total_g: float | None,
    co2_fossil_g: float | None,
    km_l_comb: float | None,
    mj_km: float | None,
    autonomia_ev_km: float | None,
    ano: int,
    fonte: str,
) -> dict | None:
    marca_ok = capitalizar_marca(marca)
    modelo_ok = " ".join((modelo or "").split()).strip()
    versao_parts = [p for p in [" ".join((versao or "").split()), " ".join((motor or "").split())] if p and p not in ("-", "N.A.")]
    versao_ok = " ".join(versao_parts).strip() or "Padrão"
    if not marca_ok or not modelo_ok:
        return None
    if marca_ok.upper() in ("MARCA", "CATEGORIA") or modelo_ok.upper() == "MODELO":
        return None

    prop = normalizar_propulsao(prop_bruta, combustivel)
    cat_sug, cap_un, cap_kg, cap_pess, tanque_padrao, altura = estimar_por_categoria(categoria, modelo_ok)

    # Emissões oficiais PROCONVE: NMOG+NOx (mg/km) -> g/km; CO (mg/km) -> g/km
    nox_g = 0.0 if prop == "ELETRICO" else round((nmog_nox_mg or 25.0) / 1000.0, 4)
    co_g = 0.0 if prop == "ELETRICO" else round((co_mg or 220.0) / 1000.0, 4)
    mp_g = 0.0 if prop == "ELETRICO" else (0.005 if prop == "DIESEL" else 0.0015)

    if prop == "ELETRICO":
        consumo_kwh = round((mj_km or 0.58) / 3.6, 3)
        consumo_kwh = max(0.08, min(0.65, consumo_kwh))
        autonomia = round(autonomia_ev_km, 1) if (autonomia_ev_km and autonomia_ev_km >= 60) else 280.0
        bateria = round(autonomia * consumo_kwh * 1.08, 1)
        return {
            "marca": marca_ok,
            "modelo": modelo_ok,
            "versao": versao_ok,
            "ano": ano,
            "propulsao": "ELETRICO",
            "categoriaSugerida": cat_sug,
            "capacidadeCargaUnidades": cap_un,
            "capacidadeCargaKg": cap_kg,
            "capacidadePessoas": cap_pess,
            "capacidadeTanqueL": None,
            "capacidadeBateriaKwh": bateria,
            "consumoKmPorL": None,
            "consumoKwhPorKm": consumo_kwh,
            "autonomiaBaseKm": autonomia,
            "alturaMetros": altura,
            "emissoes": {"co2GPorKm": 0.0, "noxGPorKm": 0.0, "coGPorKm": 0.0, "mpGPorKm": 0.0},
            "fonte": fonte,
        }

    consumo_kml = km_l_comb if (km_l_comb and km_l_comb > 2.0) else (10.5 if prop == "DIESEL" else 12.2)
    co2 = co2_total_g if (co2_total_g is not None and co2_total_g > 0) else (
        co2_fossil_g if (co2_fossil_g is not None and co2_fossil_g > 0) else round(2300.0 / consumo_kml, 1)
    )
    bateria_hev = round((autonomia_ev_km * 0.2), 1) if (prop == "HIBRIDO" and autonomia_ev_km and autonomia_ev_km > 15) else None
    autonomia = round(tanque_padrao * consumo_kml + (autonomia_ev_km or 0.0), 1)

    return {
        "marca": marca_ok,
        "modelo": modelo_ok,
        "versao": versao_ok,
        "ano": ano,
        "propulsao": prop,
        "categoriaSugerida": cat_sug,
        "capacidadeCargaUnidades": cap_un,
        "capacidadeCargaKg": cap_kg,
        "capacidadePessoas": cap_pess,
        "capacidadeTanqueL": tanque_padrao,
        "capacidadeBateriaKwh": bateria_hev,
        "consumoKmPorL": round(consumo_kml, 2),
        "consumoKwhPorKm": round((mj_km or 0.55) / 3.6, 3) if bateria_hev else None,
        "autonomiaBaseKm": autonomia,
        "alturaMetros": altura,
        "emissoes": {
            "co2GPorKm": round(co2, 1),
            "noxGPorKm": nox_g,
            "coGPorKm": co_g,
            "mpGPorKm": mp_g,
        },
        "fonte": fonte,
    }


def _parsear_linhas_texto_inmetro(texto: str, ano: int, fonte: str) -> list[dict]:
    """Parser de fallback ultra-rápido para páginas do PDF PBEV sem bordas de tabela detectadas."""
    linhas = [l.strip() for l in texto.splitlines() if l.strip()]
    cat_set = {c.lower(): c for c in CATEGORIAS_PBEV}
    itens = []
    i = 0
    n = len(linhas)
    while i < n:
        low = linhas[i].lower()
        if low in cat_set and i + 30 < n:
            # Uma linha de registro tem 33 células sequenciais no PDF oficial PBEV 2025/2026
            bloco = linhas[i : i + 33]
            if bloco[5] in ("Combustão", "Híbrido", "Plug-in", "Elétrico") and bloco[7] in ("S", "N"):
                reg = montar_registro_pbev(
                    categoria=bloco[0],
                    marca=bloco[1],
                    modelo=bloco[2],
                    versao=bloco[3],
                    motor=bloco[4],
                    prop_bruta=bloco[5],
                    combustivel=bloco[9],
                    nmog_nox_mg=parse_float(bloco[10]),
                    co_mg=parse_float(bloco[11]),
                    co2_total_g=parse_float(bloco[15]),
                    co2_fossil_g=parse_float(bloco[16]),
                    km_l_comb=parse_float(bloco[23]) or parse_float(bloco[21]) or parse_float(bloco[20]),
                    mj_km=parse_float(bloco[28]),
                    autonomia_ev_km=parse_float(bloco[29]),
                    ano=ano,
                    fonte=fonte,
                )
                if reg:
                    itens.append(reg)
                i += 33
                continue
        i += 1
    return itens


def importar_pdf(caminho_pdf: Path, ano: int) -> list[dict]:
    try:
        import pymupdf  # type: ignore
    except ImportError as exc:
        raise RuntimeError("PyMuPDF (pymupdf) é necessário para importar PDFs do INMETRO PBEV.") from exc

    fonte = f"INMETRO PBEV {ano}"
    doc = pymupdf.open(caminho_pdf)
    itens = []
    for page in doc:
        # Primeiro tenta o parser estrutural rápido por blocos de texto (funciona em todas as páginas PBEV 2025/2026!)
        extraidos = _parsear_linhas_texto_inmetro(page.get_text("text"), ano, fonte)
        if extraidos:
            itens.extend(extraidos)
            continue

        # Fallback via detecção de tabela PyMuPDF caso o layout do PDF varie
        tabs = page.find_tables()
        for tab in tabs.tables:
            for row in tab.extract():
                if not row or len(row) < 30:
                    continue
                prop_cell = (row[5] or "").strip()
                if prop_cell not in ("Combustão", "Híbrido", "Plug-in", "Elétrico"):
                    continue
                reg = montar_registro_pbev(
                    categoria=(row[0] or "").strip(),
                    marca=(row[1] or "").strip(),
                    modelo=(row[2] or "").strip(),
                    versao=(row[3] or "").strip(),
                    motor=(row[4] or "").strip(),
                    prop_bruta=prop_cell,
                    combustivel=(row[9] or "").strip(),
                    nmog_nox_mg=parse_float(row[10]),
                    co_mg=parse_float(row[11]),
                    co2_total_g=parse_float(row[15]),
                    co2_fossil_g=parse_float(row[16]),
                    km_l_comb=parse_float(row[23]) or parse_float(row[21]) or parse_float(row[20]),
                    mj_km=parse_float(row[28]),
                    autonomia_ev_km=parse_float(row[29]),
                    ano=ano,
                    fonte=fonte,
                )
                if reg:
                    itens.append(reg)

    return deduplicar(itens)


def importar_csv(caminho_csv: Path, ano_padrao: int) -> list[dict]:
    itens = []
    with caminho_csv.open("r", encoding="utf-8-sig", newline="") as f:
        amostra = f.read(2048)
        f.seek(0)
        delim = ";" if amostra.count(";") >= amostra.count(",") else ","
        leitor = csv.DictReader(f, delimiter=delim)
        for linha in leitor:
            ano = int(parse_float(linha.get("Ano"), ano_padrao) or ano_padrao)
            prop = normalizar_propulsao(linha.get("Propulsao") or linha.get("Tipo de Propulsão") or "", linha.get("Combustivel") or "")
            consumo = parse_float(linha.get("Consumo_Combinado_KmL") or linha.get("Consumo_Urbano_KmL") or linha.get("km_l"))
            tanque = parse_float(linha.get("Tanque_L"), 55.0 if prop != "ELETRICO" else None)
            bateria = parse_float(linha.get("Bateria_kWh"))
            autonomia = parse_float(linha.get("Autonomia_Km")) or (
                round(tanque * consumo, 1) if tanque and consumo else 250.0
            )
            co2 = 0.0 if prop == "ELETRICO" else (parse_float(linha.get("CO2_g_km"), 140.0) or 140.0)
            cat = (linha.get("Categoria") or "").upper()
            reg = {
                "marca": capitalizar_marca(linha.get("Marca") or ""),
                "modelo": (linha.get("Modelo") or "").strip(),
                "versao": (linha.get("Versao") or "Padrão").strip(),
                "ano": ano,
                "propulsao": prop,
                "categoriaSugerida": "Insumos" if any(k in cat for k in ("FURG", "PICAPE", "COMERC", "CARGA", "INSUMO")) else "Pessoas",
                "capacidadeCargaUnidades": int(parse_float(linha.get("Capacidade_Unidades"), 6) or 6),
                "capacidadeCargaKg": int(parse_float(linha.get("Carga_Kg"), 500) or 500),
                "capacidadePessoas": int(parse_float(linha.get("Passageiros"), 5) or 5),
                "capacidadeTanqueL": tanque,
                "capacidadeBateriaKwh": bateria,
                "consumoKmPorL": consumo,
                "consumoKwhPorKm": parse_float(linha.get("Consumo_kWh_km")),
                "autonomiaBaseKm": autonomia,
                "alturaMetros": parse_float(linha.get("Altura_m"), 1.65) or 1.65,
                "emissoes": {
                    "co2GPorKm": co2,
                    "noxGPorKm": 0.0 if prop == "ELETRICO" else (parse_float(linha.get("NOx_g_km"), 0.025) or 0.025),
                    "coGPorKm": 0.0 if prop == "ELETRICO" else (parse_float(linha.get("CO_g_km"), 0.30) or 0.30),
                    "mpGPorKm": 0.0 if prop == "ELETRICO" else (parse_float(linha.get("MP_g_km"), 0.002) or 0.002),
                },
                "fonte": (linha.get("Fonte") or f"INMETRO PBEV {ano} (CSV)").strip(),
            }
            if reg["marca"] and reg["modelo"]:
                itens.append(reg)
    return deduplicar(itens)


def deduplicar(itens: list[dict]) -> list[dict]:
    vistos: dict[tuple, dict] = {}
    for item in itens:
        chave = (
            item["marca"].strip().upper(),
            item["modelo"].strip().upper(),
            item["versao"].strip().upper(),
            int(item["ano"]),
        )
        vistos[chave] = item
    return sorted(vistos.values(), key=lambda x: (x["marca"].upper(), x["modelo"].upper(), x["versao"].upper(), -int(x["ano"])))


def detectar_ano_arquivo(caminho: Path, fallback: int = 2026) -> int:
    m = re.search(r"(202[0-9])", caminho.name)
    return int(m.group(1)) if m else fallback


def carregar_entrada(caminho: Path, ano_arg: int | None) -> list[dict]:
    ext = caminho.suffix.lower()
    ano = ano_arg or detectar_ano_arquivo(caminho)
    if ext == ".pdf":
        return importar_pdf(caminho, ano)
    if ext == ".csv":
        return importar_csv(caminho, ano)
    if ext == ".json":
        bruto = json.loads(caminho.read_text(encoding="utf-8"))
        if not isinstance(bruto, list):
            raise ValueError("O JSON de importação deve ser um array de veículos.")
        return deduplicar(bruto)
    raise ValueError(f"Formato não suportado: {ext}. Use .pdf, .csv ou .json.")


def main() -> int:
    parser = argparse.ArgumentParser(description="ETL Catálogo INMETRO PBEV -> Opt.en Fleet")
    parser.add_argument("--entrada", type=Path, help="Arquivo oficial INMETRO PBEV (.pdf, .csv ou .json)")
    parser.add_argument("--saida", type=Path, default=Path("src/data/catalogo-pbev.json"))
    parser.add_argument("--ano", type=int, default=None, help="Ano-modelo da tabela importada (ex.: 2026)")
    parser.add_argument("--mesclar", action="store_true", help="Mescla com os veículos já existentes no arquivo de saída")
    parser.add_argument("--stdout-json", action="store_true", help="Imprime os veículos normalizados em JSON no stdout")
    parser.add_argument("--validar", action="store_true", help="Valida integridade do arquivo de saída atual")
    args = parser.parse_args()

    if args.entrada:
        novos = carregar_entrada(args.entrada, args.ano)
        if args.stdout_json:
            print(json.dumps(novos, ensure_ascii=False))
            return 0
        finais = novos
        if args.mesclar and args.saida.exists():
            existentes = json.loads(args.saida.read_text(encoding="utf-8"))
            finais = deduplicar(existentes + novos)
        args.saida.write_text(json.dumps(finais, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"Processados {len(novos)} registros de {args.entrada.name} -> total salvo: {len(finais)} veículos em {args.saida}")

    if args.validar or not args.entrada:
        dados = json.loads(args.saida.read_text(encoding="utf-8"))
        erros = []
        for idx, reg in enumerate(dados):
            erros.extend(validar_registro(reg, idx))
        if erros:
            print("Falhas de validação:\n" + "\n".join(erros[:20]), file=sys.stderr)
            return 1
        eletricos = sum(1 for d in dados if d["propulsao"] == "ELETRICO")
        hibridos = sum(1 for d in dados if d["propulsao"] == "HIBRIDO")
        print(f"Catálogo válido: {len(dados)} veículos (elétricos: {eletricos}, híbridos: {hibridos})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
