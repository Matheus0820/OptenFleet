// CRUD genérico com suporte a isolamento multi-tenant por empresaId.
// runValidators garante que PUT/PATCH respeitem as regras do schema (o Mongoose ignora por padrão).
export const crudRepository = (Model) =>
    class {
        static findAll(filtro = {}) { return Model.find(filtro); }
        static findOne(filtro = {}) { return Model.findOne(filtro); }
        static findById(id) { return Model.findById(id); }
        static findByIdInEmpresa(id, empresaId) { return Model.findOne({ _id: id, empresa: empresaId }); }
        static create(data) { return new Model(data).save(); }
        static update(data, id) {
            return Model.findByIdAndUpdate(id, data, { new: true, runValidators: true });
        }
        static updateInEmpresa(data, id, empresaId) {
            return Model.findOneAndUpdate({ _id: id, empresa: empresaId }, data, { new: true, runValidators: true });
        }
        static delete(id) { return Model.findByIdAndDelete(id); }
        static deleteInEmpresa(id, empresaId) { return Model.findOneAndDelete({ _id: id, empresa: empresaId }); }
        static count(filtro = {}) { return Model.countDocuments(filtro); }
    };
