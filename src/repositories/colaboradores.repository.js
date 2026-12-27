import Colaborador from '../models/colaboradores.model.js';
import { crudRepository } from './crud.repository.js';

const POPULATE = { path: 'user_id', select: 'nome email perfil ativo' };

export default class ColaboradorRepository extends crudRepository(Colaborador) {
    static findAll(filtro = {}) { return Colaborador.find(filtro).populate(POPULATE); }
    static findById(id) { return Colaborador.findById(id).populate(POPULATE); }
    static findByIdInEmpresa(id, empresaId) {
        return Colaborador.findOne({ _id: id, empresa: empresaId }).populate(POPULATE);
    }
    static findByUserId(userId, empresaId) {
        const filtro = empresaId ? { user_id: userId, empresa: empresaId } : { user_id: userId };
        return Colaborador.findOne(filtro);
    }
    static unlinkUserId(userId) { return Colaborador.updateMany({ user_id: userId }, { $set: { user_id: null } }); }
    static deleteByUserId(userId) { return Colaborador.deleteOne({ user_id: userId }); }
    static async create(data) {
        const novo = await new Colaborador(data).save();
        return novo.populate(POPULATE);
    }
    static update(data, id) {
        return Colaborador.findByIdAndUpdate(id, data, { new: true, runValidators: true }).populate(POPULATE);
    }
    static updateInEmpresa(data, id, empresaId) {
        return Colaborador.findOneAndUpdate({ _id: id, empresa: empresaId }, data, { new: true, runValidators: true }).populate(POPULATE);
    }
}
