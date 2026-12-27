"""Solver Opt.en Fleet (Fase 4): VRP Multi-Custo + Prioridade Elétricos + Alocação Ótima de Equipes (CP-SAT).

Arquitetura em 2 estágios encadeados no mesmo processo OR-Tools:
  Estágio 1 (pywrapcp — VRPTW + CVRP):
    - Minimiza Custo Operacional Total (R$ combustível vs. R$ energia elétrica + penalidade de emissões CO2),
      favorecendo naturalmente veículos elétricos dentro da autonomia (com margem de reserva de bateria).
    - Respeita prioridade de veículo por Tipo de Serviço (ELETRICO, CARGA, PESSOAS), restrição de altura máxima,
      capacidade de carga, janelas de atendimento, prazos e teto de jornada.
    - Aceita matriz pré-calculada (HERE / OSRM com cache + fator de trânsito) ou calcula via OSRM / Haversine.
  Estágio 2 (CP-SAT — Alocação de Força de Trabalho):
    - Aloca colaboradores disponíveis às rotas geradas respeitando ausências, conflitos de dia,
      motorista habilitado (CNH) e capacidade de assentos.
    - Otimiza cobertura de habilidades/funções, faixa saudável de utilização (meta 75%–85%),
      rotatividade (Min-Max Fairness anti-ociosidade) e custo/hora.
"""
import json
import math
import sys
import urllib.request

from ortools.constraint_solver import pywrapcp, routing_enums_pb2
from ortools.sat.python import cp_model

PENALIDADE_NAO_ATENDER = 50_000_000   # milésimos de real: atender sempre vale mais que economizar
CUSTO_FIXO_SLOT_BASE = 25_000         # R$ 25,00 equivalentes: concentra em menos veículos/dias
BONUS_SLOT_ELETRICO = 8_000           # R$ 8,00 de preferência operacional para ativar EVs primeiro
CUSTO_POR_DIA_ADIADO = 3_500          # R$ 3,50/dia: antecipa atendimentos para os primeiros dias
PENALIDADE_PRIORIDADE_PCT = 0.22      # +22% no custo do arco quando veículo não bate com prioridade do serviço
PESO_PENALIDADE_CO2_REAIS_KG = 0.45   # R$/kg CO2 interno para desempatar a favor de menor emissão
RESERVA_BATERIA_EV = 0.85             # usa até 85% da autonomia nominal do EV (15% reserva de segurança)
VELOCIDADE_MEDIA_KMH = 30.0
FATOR_DESVIO = 1.3
BLOCO_OSRM = 50


def haversine_m(a, b):
    r = 6371000.0
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    dphi, dl = p2 - p1, math.radians(b[1] - a[1])
    h = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


def matriz_haversine(coords, fator_transito=1.0):
    n = len(coords)
    dist = [[0] * n for _ in range(n)]
    tempo = [[0] * n for _ in range(n)]
    for i in range(n):
        for j in range(n):
            if i != j:
                d = haversine_m(coords[i], coords[j]) * FATOR_DESVIO
                dist[i][j] = round(d)
                tempo[i][j] = round((d / (VELOCIDADE_MEDIA_KMH / 3.6)) * fator_transito)
    return dist, tempo


def matriz_osrm(coords, base_url, fator_transito=1.0):
    n = len(coords)
    dist = [[0] * n for _ in range(n)]
    tempo = [[0] * n for _ in range(n)]
    blocos = [list(range(i, min(i + BLOCO_OSRM, n))) for i in range(0, n, BLOCO_OSRM)]
    for origens in blocos:
        for destinos in blocos:
            pts = [coords[i] for i in origens] + [coords[j] for j in destinos]
            path = ";".join(f"{lng},{lat}" for lat, lng in pts)
            src = ";".join(str(i) for i in range(len(origens)))
            dst = ";".join(str(len(origens) + j) for j in range(len(destinos)))
            url = f"{base_url.rstrip('/')}/table/v1/driving/{path}?sources={src}&destinations={dst}&annotations=duration,distance"
            with urllib.request.urlopen(url, timeout=20) as resp:
                data = json.load(resp)
            if data.get("code") != "Ok":
                raise RuntimeError(f"OSRM: {data.get('code')}")
            for a, o in enumerate(origens):
                for b, d in enumerate(destinos):
                    dd, tt = data["distances"][a][b], data["durations"][a][b]
                    if dd is None or tt is None:
                        raise RuntimeError("OSRM: trecho sem rota")
                    dist[o][d], tempo[o][d] = round(dd), round(tt * fator_transito)
    return dist, tempo


def obter_matriz(entrada, coords):
    pre = entrada.get("matrizPrecalculada")
    if pre and pre.get("distM") and pre.get("tempoS") and len(pre["distM"]) == len(coords):
        return pre["distM"], pre["tempoS"], pre.get("fonte", "osrm")

    fator_transito = float(entrada.get("fatorTransito", 1.0) or 1.0)
    osrm_url = entrada.get("osrmUrl", "")
    if osrm_url:
        try:
            d, t = matriz_osrm(coords, osrm_url, fator_transito)
            return d, t, "osrm"
        except Exception as exc:
            print(f"[solver] OSRM indisponível ({exc}); usando haversine", file=sys.stderr)
    d, t = matriz_haversine(coords, fator_transito)
    return d, t, "haversine"


def custo_por_km_veiculo(v, tarifas, config_op=None):
    """Retorna custo composto (R$/km) = energia/combustível específico por propulsão + penalidade ambiental."""
    comb_padrao = float(tarifas.get("combustivelPorLitro", 6.29) or 6.29)
    gasolina_l = float(tarifas.get("gasolinaPorLitro") if tarifas.get("gasolinaPorLitro") is not None else comb_padrao)
    etanol_l = float(tarifas.get("etanolPorLitro") if tarifas.get("etanolPorLitro") is not None else 4.59)
    diesel_l = float(tarifas.get("dieselPorLitro") if tarifas.get("dieselPorLitro") is not None else comb_padrao)
    energia_kwh = float(tarifas.get("energiaKwh", 0.89) or 0.89)
    peso_co2 = float(
        config_op.get("pesoCo2ReaisKg")
        if (config_op and config_op.get("pesoCo2ReaisKg") is not None)
        else PESO_PENALIDADE_CO2_REAIS_KG
    )
    prop = (v.get("propulsao") or "COMBUSTAO").upper()

    if prop == "ELETRICO":
        kwh_km = float(v.get("consumoKwhPorKm") or 0.2)
        return max(0.05, kwh_km * energia_kwh)

    if prop == "DIESEL":
        preco_l = diesel_l
    elif prop == "ETANOL":
        preco_l = etanol_l
    else:
        preco_l = gasolina_l

    kml = float(v.get("quilometroPorLitro") or 10.0)
    custo_comb = preco_l / max(kml, 1.0)
    co2_kg_km = float(v.get("emissaoCo2KgPorKm") if v.get("emissaoCo2KgPorKm") is not None else (2.3 / max(kml, 1.0)))
    return max(0.10, custo_comb + max(0.0, peso_co2) * co2_kg_km)


def veiculo_bate_prioridade(v, prioridade):
    if not prioridade or prioridade == "INDIFERENTE":
        return True
    prop = (v.get("propulsao") or "COMBUSTAO").upper()
    cat = v.get("categoria") or "Insumos"
    if prioridade == "ELETRICO":
        return prop == "ELETRICO"
    if prioridade == "CARGA":
        return cat == "Insumos"
    if prioridade == "PESSOAS":
        return cat == "Pessoas"
    return True


def calcular_margem_imprevisto_min(tempo_min, n_paradas, config_op):
    pct = float(config_op.get("margemImprevistoPct", 15) or 0)
    por_parada = float(config_op.get("margemMinPorParada", 10) or 0)
    if pct <= 0 and por_parada <= 0:
        return 0
    return max(15, round((pct / 100.0) * tempo_min + por_parada * n_paradas))


def alocar_equipes_cpsat(rotas, clientes_por_id, veiculos_por_id, colaboradores, datas_iso, config_op):
    """Estágio 2: OR-Tools CP-SAT para alocação ótima de força de trabalho às rotas geradas."""
    if not rotas or not colaboradores:
        for r in rotas:
            margem = calcular_margem_imprevisto_min(r["tempoMin"], len(r["paradas"]), config_op)
            r["margemImprevistoMin"] = margem
            r["tempoDebitadoMin"] = r["tempoMin"] + margem
            r["equipe"] = []
            r["avisosEquipe"] = []
        return

    n_e = len(colaboradores)
    n_r = len(rotas)

    # Pré-calcula requisitos e tempos debitados de cada rota
    req_rotas = []
    for r in rotas:
        v = veiculos_por_id[r["veiculoId"]]
        assentos = max(1, int(v.get("capacidadePessoas") or (v.get("capacidade") if v.get("categoria") == "Pessoas" else 2)))
        margem = calcular_margem_imprevisto_min(r["tempoMin"], len(r["paradas"]), config_op)
        debitado = r["tempoMin"] + margem

        qtd_min = 1
        funcoes_ob = set()
        skills_ob = set()
        for p in r["paradas"]:
            c = clientes_por_id[p["clienteId"]]
            eq = c.get("equipeMinima") or {}
            qtd_min = max(qtd_min, int(eq.get("quantidade") or 1))
            for fn in eq.get("funcoesObrigatorias") or []:
                funcoes_ob.add(fn)
            for sk in eq.get("habilidadesObrigatorias") or []:
                skills_ob.add(sk.lower())

        qtd_min = min(assentos, max(1, qtd_min))
        data_iso = datas_iso[r["dia"] - 1] if r["dia"] - 1 < len(datas_iso) else ""
        req_rotas.append({
            "assentos": assentos,
            "qtd_min": qtd_min,
            "funcoes_ob": sorted(funcoes_ob),
            "skills_ob": sorted(skills_ob),
            "margem": margem,
            "debitado": debitado,
            "data_iso": data_iso,
        })

    model = cp_model.CpModel()
    x = {}
    for e in range(n_e):
        ausencias = set(colaboradores[e].get("ausenciasDatas") or [])
        for r in range(n_r):
            var = model.NewBoolVar(f"x_{e}_{r}")
            if req_rotas[r]["data_iso"] and req_rotas[r]["data_iso"] in ausencias:
                model.Add(var == 0)
            x[(e, r)] = var

    # Hard 1: nenhum colaborador em duas rotas no mesmo dia
    rotas_por_dia = {}
    for r_idx, r in enumerate(rotas):
        rotas_por_dia.setdefault(r["dia"], []).append(r_idx)
    for d_rotas in rotas_por_dia.values():
        if len(d_rotas) > 1:
            for e in range(n_e):
                model.Add(sum(x[(e, r)] for r in d_rotas) <= 1)

    penalidades = []

    # Hard 2 & Softs por rota: assentos, equipe mínima, motorista, funções e habilidades
    for r in range(n_r):
        req = req_rotas[r]
        total_alocados = sum(x[(e, r)] for e in range(n_e))
        model.Add(total_alocados <= req["assentos"])

        # Faltou pessoa para atingir equipe mínima -> penalidade muito alta (soft para nunca dar INFEASIBLE)
        falta_pessoas = model.NewIntVar(0, req["qtd_min"], f"falta_p_{r}")
        model.Add(total_alocados + falta_pessoas >= req["qtd_min"])
        penalidades.append(falta_pessoas * 20_000)

        # Evita alocar gente extra sem necessidade além da equipe mínima (+1 permitido se precisar cobrir skills)
        excesso_pessoas = model.NewIntVar(0, req["assentos"], f"exc_p_{r}")
        model.Add(excesso_pessoas >= total_alocados - req["qtd_min"])
        penalidades.append(excesso_pessoas * 1_500)

        # Pelo menos 1 motorista habilitado por rota
        motoristas = [e for e in range(n_e) if colaboradores[e].get("podeDirigir")]
        if motoristas:
            sem_mot = model.NewBoolVar(f"sem_mot_{r}")
            model.Add(sum(x[(e, r)] for e in motoristas) + sem_mot >= 1)
            penalidades.append(sem_mot * 15_000)

        # Funções obrigatórias
        for idx_f, fn in enumerate(req["funcoes_ob"]):
            aptos = [e for e in range(n_e) if colaboradores[e].get("funcao") == fn]
            if aptos:
                falta_fn = model.NewBoolVar(f"falta_fn_{r}_{idx_f}")
                model.Add(sum(x[(e, r)] for e in aptos) + falta_fn >= 1)
                penalidades.append(falta_fn * 8_000)

        # Habilidades obrigatórias
        for idx_s, sk in enumerate(req["skills_ob"]):
            aptos = [e for e in range(n_e) if sk in [h.lower() for h in (colaboradores[e].get("habilidades") or [])]]
            if aptos:
                falta_sk = model.NewBoolVar(f"falta_sk_{r}_{idx_s}")
                model.Add(sum(x[(e, r)] for e in aptos) + falta_sk >= 1)
                penalidades.append(falta_sk * 7_000)

    # Ocupação projetada (%) + Faixa Saudável (metaUtilizacaoPct) + Rotatividade (Min-Max Fairness)
    ocup_vars = []
    for e in range(n_e):
        col = colaboradores[e]
        contratado_min = max(60, int(round(float(col.get("horasContratadasMes") or 160) * 60)))
        ja_deb_min = max(0, int(round(float(col.get("horasJaDebitadasMes") or 0) * 60)))
        meta_pct = int(col.get("metaUtilizacaoPct") or config_op.get("utilizacaoAlvoMaxPct") or 85)
        custo_h = float(col.get("custoHora") or 0)

        novos_min = sum(x[(e, r)] * req_rotas[r]["debitado"] for r in range(n_r))
        total_min = ja_deb_min + novos_min

        # Ocupação em décimos de % (0..2000 = 0.0%..200.0%)
        ocup_dec = model.NewIntVar(0, 2000, f"ocup_{e}")
        # ocup_dec ~= total_min * 1000 / contratado_min
        model.Add(ocup_dec * contratado_min >= total_min * 1000 - contratado_min)
        model.Add(ocup_dec * contratado_min <= total_min * 1000 + contratado_min)
        ocup_vars.append(ocup_dec)

        # Penalidade crescente acima da meta saudável (ex.: > 85%)
        acima_meta = model.NewIntVar(0, 2000, f"acima_meta_{e}")
        model.Add(acima_meta >= ocup_dec - meta_pct * 10)
        penalidades.append(acima_meta * 25)

        # Penalidade forte para hora extra (> 100%)
        hora_extra = model.NewIntVar(0, 2000, f"he_{e}")
        model.Add(hora_extra >= ocup_dec - 1000)
        penalidades.append(hora_extra * 120)

        # Custo de mão de obra (desempate racional preservando especialistas mais caros)
        if custo_h > 0:
            custo_var = sum(x[(e, r)] * int(round((req_rotas[r]["debitado"] / 60.0) * custo_h)) for r in range(n_r))
            penalidades.append(custo_var * 2)

    # Min-Max Fairness (rotatividade — combate ociosidade)
    max_ocup = model.NewIntVar(0, 2000, "max_ocup")
    min_ocup = model.NewIntVar(0, 2000, "min_ocup")
    model.AddMaxEquality(max_ocup, ocup_vars)
    model.AddMinEquality(min_ocup, ocup_vars)
    penalidades.append((max_ocup - min_ocup) * 18)
    penalidades.append(max_ocup * 6)

    model.Minimize(sum(penalidades))

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = 2.5
    status = solver.Solve(model)

    alocou = status in (cp_model.OPTIMAL, cp_model.FEASIBLE)
    for r_idx, r in enumerate(rotas):
        req = req_rotas[r_idx]
        r["margemImprevistoMin"] = req["margem"]
        r["tempoDebitadoMin"] = req["debitado"]
        equipe = []
        avisos = []
        if alocou:
            escolhidos = [colaboradores[e] for e in range(n_e) if solver.Value(x[(e, r_idx)]) == 1]
            motorista_escolhido = next((c["id"] for c in escolhidos if c.get("podeDirigir")), None)
            for c in escolhidos:
                equipe.append({
                    "colaboradorId": c["id"],
                    "nome": c["nome"],
                    "funcao": c["funcao"],
                    "motorista": c["id"] == motorista_escolhido,
                    "habilidades": c.get("habilidades") or [],
                    "custoHora": float(c.get("custoHora") or 0),
                })
            if not motorista_escolhido and equipe:
                avisos.append("Nenhum motorista com CNH disponível nesta data; verifique realocação.")
            if len(equipe) < req["qtd_min"]:
                avisos.append(f"Equipe alocada ({len(equipe)}) abaixo do mínimo recomendado ({req['qtd_min']}).")
            skills_equipe = {h.lower() for c in escolhidos for h in (c.get("habilidades") or [])}
            faltantes = [sk for sk in req["skills_ob"] if sk not in skills_equipe]
            if faltantes:
                avisos.append(f"Certificações pendentes na equipe: {', '.join(faltantes).upper()}.")
        r["equipe"] = equipe
        r["avisosEquipe"] = avisos


def resolver(entrada):
    depot = entrada["depot"]
    clientes = entrada["clientes"]
    veiculos = entrada["veiculos"]
    colaboradores = entrada.get("colaboradores") or []
    datas_iso = entrada.get("datasIso") or []
    tarifas = entrada.get("tarifas") or {}
    config_op = entrada.get("configOperacao") or {}
    dias = max(1, int(entrada.get("dias", 1)))
    turno_ini, turno_fim = entrada["turno"]["inicioMin"] * 60, entrada["turno"]["fimMin"] * 60
    limite = int(entrada.get("timeLimit", 10))

    coords = [(depot["lat"], depot["lng"])] + [(c["lat"], c["lng"]) for c in clientes]
    dist_m, tempo_s, fonte = obter_matriz(entrada, coords)
    n = len(coords)

    n_veic = len(veiculos)
    n_slots = n_veic * dias
    capacidades = [int(veiculos[k % n_veic]["capacidade"]) for k in range(n_slots)]

    alcances = []
    for k in range(n_slots):
        v = veiculos[k % n_veic]
        alcance_km = float(v["alcanceKm"])
        if (v.get("propulsao") or "").upper() == "ELETRICO":
            alcance_km = alcance_km * RESERVA_BATERIA_EV
        alcances.append(max(100, int(alcance_km * 1000)))

    manager = pywrapcp.RoutingIndexManager(n, n_slots, 0)
    routing = pywrapcp.RoutingModel(manager)

    def cb_dist(i, j):
        return dist_m[manager.IndexToNode(i)][manager.IndexToNode(j)]

    idx_dist = routing.RegisterTransitCallback(cb_dist)

    # Estágio 1: Custo por arco específico para cada veículo (R$ combustível/energia + CO2 + prioridade serviço)
    prioridades_no = [None] + [c.get("veiculoPrioritario") or "INDIFERENTE" for c in clientes]
    for v_idx, v in enumerate(veiculos):
        custo_km = custo_por_km_veiculo(v, tarifas, config_op)

        def make_cb_custo(veic_ref, c_km):
            def cb_custo(i, j):
                a, b = manager.IndexToNode(i), manager.IndexToNode(j)
                d = dist_m[a][b]
                if d == 0:
                    return 0
                fator = 1.0
                if b != 0 and not veiculo_bate_prioridade(veic_ref, prioridades_no[b]):
                    fator = 1.0 + PENALIDADE_PRIORIDADE_PCT
                # milésimos de real (ex.: 1000m * R$ 0.70/km = 700 milésimos)
                return max(1, round(d * c_km * fator))
            return cb_custo

        idx_custo_v = routing.RegisterTransitCallback(make_cb_custo(v, custo_km))
        eh_ev = (v.get("propulsao") or "").upper() == "ELETRICO"
        for d_idx in range(dias):
            slot = d_idx * n_veic + v_idx
            routing.SetArcCostEvaluatorOfVehicle(idx_custo_v, slot)
            custo_fixo = CUSTO_FIXO_SLOT_BASE - (BONUS_SLOT_ELETRICO if eh_ev else 0) + d_idx * CUSTO_POR_DIA_ADIADO
            routing.SetFixedCostOfVehicle(max(1_000, custo_fixo), slot)

    # Capacidade (CVRP)
    demandas = [0] + [int(c["demanda"]) for c in clientes]
    idx_dem = routing.RegisterUnaryTransitCallback(lambda i: demandas[manager.IndexToNode(i)])
    routing.AddDimensionWithVehicleCapacity(idx_dem, 0, capacidades, True, "Demanda")

    # Autonomia por slot (recarrega / reabastece à noite; EVs já com margem de reserva de 15%)
    routing.AddDimensionWithVehicleCapacity(idx_dist, 0, alcances, True, "Distancia")

    # Tempo (VRPTW): deslocamento + serviço na origem
    servico = [0] + [int(c["servicoMin"]) * 60 for c in clientes]

    def cb_tempo(i, j):
        a, b = manager.IndexToNode(i), manager.IndexToNode(j)
        return tempo_s[a][b] + servico[a]

    idx_tempo = routing.RegisterTransitCallback(cb_tempo)
    routing.AddDimension(idx_tempo, 3600 * 6, turno_fim, False, "Tempo")
    dim_t = routing.GetDimensionOrDie("Tempo")

    nao_atendiveis = []
    for pos, c in enumerate(clientes, start=1):
        ini = max(turno_ini, int(c["janelaInicioMin"]) * 60)
        fim = min(turno_fim, int(c["janelaFimMin"]) * 60)
        idx = manager.NodeToIndex(pos)
        ultima_saida_viavel = turno_fim - servico[pos] - tempo_s[pos][0]
        fim = min(fim, ultima_saida_viavel)
        if ini > fim or tempo_s[0][pos] + turno_ini > fim:
            nao_atendiveis.append((pos, "Fora da janela/turno ou longe demais para o expediente"))
            routing.AddDisjunction([idx], 0)
            routing.VehicleVar(idx).SetValues([-1])
            continue
        dim_t.CumulVar(idx).SetRange(ini, fim)

        # Restrição de prazo (dias úteis)
        slots_bloqueados = set()
        prazo = c.get("prazoDia")
        if prazo:
            for k in range(n_slots):
                if k // n_veic >= int(prazo):
                    slots_bloqueados.add(k)

        # Restrição opcional de altura vertical na via de acesso do cliente
        altura_max = c.get("alturaMaxM")
        if altura_max:
            for k in range(n_slots):
                alt_v = float(veiculos[k % n_veic].get("alturaMetros") or 1.85)
                if alt_v > float(altura_max):
                    slots_bloqueados.add(k)

        if len(slots_bloqueados) == n_slots:
            nao_atendiveis.append((pos, "Nenhum veículo da frota atende às restrições de altura/prazo"))
            routing.AddDisjunction([idx], 0)
            routing.VehicleVar(idx).SetValues([-1])
            continue
        if slots_bloqueados:
            routing.VehicleVar(idx).RemoveValues(sorted(slots_bloqueados))

        routing.AddDisjunction([idx], PENALIDADE_NAO_ATENDER)

    for k in range(n_slots):
        dim_t.CumulVar(routing.Start(k)).SetRange(turno_ini, turno_fim)
        dim_t.CumulVar(routing.End(k)).SetRange(turno_ini, turno_fim)
        routing.AddVariableMinimizedByFinalizer(dim_t.CumulVar(routing.Start(k)))
        routing.AddVariableMinimizedByFinalizer(dim_t.CumulVar(routing.End(k)))

    params = pywrapcp.DefaultRoutingSearchParameters()
    params.first_solution_strategy = routing_enums_pb2.FirstSolutionStrategy.PATH_CHEAPEST_ARC
    params.local_search_metaheuristic = routing_enums_pb2.LocalSearchMetaheuristic.GUIDED_LOCAL_SEARCH
    params.time_limit.seconds = limite

    solucao = routing.SolveWithParameters(params)
    if solucao is None:
        return {"status": "SEM_SOLUCAO", "fonteMatriz": fonte, "rotas": [],
                "naoAtendidos": [{"clienteId": c["id"], "motivo": "Sem solução viável"} for c in clientes]}

    rotas, atendidos = [], set()
    for k in range(n_slots):
        idx = routing.Start(k)
        paradas, dist_total = [], 0
        while not routing.IsEnd(idx):
            nxt = solucao.Value(routing.NextVar(idx))
            no = manager.IndexToNode(idx)
            if no != 0:
                chegada = solucao.Value(dim_t.CumulVar(idx))
                paradas.append({
                    "clienteId": clientes[no - 1]["id"],
                    "chegadaMin": round(chegada / 60),
                    "saidaMin": round((chegada + servico[no]) / 60),
                })
                atendidos.add(no)
            dist_total += dist_m[no][manager.IndexToNode(nxt)]
            idx = nxt
        if not paradas:
            continue
        rotas.append({
            "veiculoId": veiculos[k % n_veic]["id"],
            "dia": k // n_veic + 1,
            "paradas": paradas,
            "distanciaM": dist_total,
            "tempoMin": round((solucao.Value(dim_t.CumulVar(idx)) - solucao.Value(dim_t.CumulVar(routing.Start(k)))) / 60),
        })

    # Estágio 2: Alocação Ótima de Equipes (CP-SAT)
    clientes_por_id = {c["id"]: c for c in clientes}
    veiculos_por_id = {v["id"]: v for v in veiculos}
    alocar_equipes_cpsat(rotas, clientes_por_id, veiculos_por_id, colaboradores, datas_iso, config_op)

    motivos = dict(nao_atendiveis)
    nao_atendidos = [
        {"clienteId": clientes[p - 1]["id"],
         "motivo": motivos.get(p, "Sem capacidade, autonomia ou janela disponível no horizonte")}
        for p in range(1, n) if p not in atendidos
    ]
    base_m = sum(dist_m[0][p] + dist_m[p][0] for p in atendidos)

    return {"status": "OK", "fonteMatriz": fonte, "rotas": rotas,
            "naoAtendidos": nao_atendidos, "baselineDistanciaM": base_m}


if __name__ == "__main__":
    try:
        print(json.dumps(resolver(json.load(sys.stdin))))
    except Exception as exc:
        print(json.dumps({"status": "ERRO", "mensagem": str(exc)}))
        sys.exit(1)
