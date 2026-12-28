import { co2KgPorKm, arredondar } from '../utils/co2.js';
import { inferirTipoVeiculo } from '../models/frota.model.js';

export class FrotaDto {
    constructor(frota) {
        const ehEletrico = frota.propulsao === 'ELETRICO';
        const autonomiaCalculada = frota.autonomiaBaseKm && frota.autonomiaBaseKm > 0
            ? frota.autonomiaBaseKm
            : (frota.capacidadeMaximaTanque ?? 0) * (frota.quilometroPorLitro ?? 0);

        const co2KgKm = ehEletrico
            ? 0
            : frota.emissoes?.co2GPorKm !== null && frota.emissoes?.co2GPorKm !== undefined
                ? frota.emissoes.co2GPorKm / 1000
                : co2KgPorKm(frota.quilometroPorLitro ?? 0);

        this.id = frota.id ?? String(frota._id);
        this.catalogoId = frota.catalogoId ? String(frota.catalogoId) : null;
        this.marca = frota.marca;
        this.modelo = frota.modelo;
        this.versao = frota.versao ?? '';
        this.propulsao = frota.propulsao ?? 'COMBUSTAO';
        this.tipoVeiculo = inferirTipoVeiculo(frota);
        this.categoria = frota.categoria;
        this.anoFabricacao = frota.anoFabricacao;
        this.placa = frota.placa;
        this.capacidadeCarga = frota.capacidadeCarga;
        this.capacidadeCargaKg = frota.capacidadeCargaKg ?? 600;
        this.capacidadePessoas = frota.capacidadePessoas ?? (frota.categoria === 'Pessoas' ? frota.capacidadeCarga : 2);
        this.capacidadeMaximaTanque = frota.capacidadeMaximaTanque ?? 0;
        this.quilometroPorLitro = frota.quilometroPorLitro ?? 0;
        this.capacidadeBateriaKwh = frota.capacidadeBateriaKwh ?? null;
        this.consumoKwhPorKm = frota.consumoKwhPorKm ?? null;
        this.autonomiaBaseKm = frota.autonomiaBaseKm ?? null;
        this.alturaMetros = frota.alturaMetros ?? 1.85;
        this.autonomiaKm = arredondar(autonomiaCalculada, 1);
        this.emissaoCo2KgPorKm = arredondar(co2KgKm, 3);
        this.emissoes = {
            co2GPorKm: arredondar(co2KgKm * 1000, 1),
            noxGPorKm: ehEletrico ? 0 : (frota.emissoes?.noxGPorKm ?? 0),
            coGPorKm: ehEletrico ? 0 : (frota.emissoes?.coGPorKm ?? 0),
            mpGPorKm: ehEletrico ? 0 : (frota.emissoes?.mpGPorKm ?? 0),
        };
    }
}

export default FrotaDto;
