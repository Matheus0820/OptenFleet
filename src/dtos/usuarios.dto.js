import { resolverPermissoes } from '../config/permissoes.js';

// Nunca expõe senha/hash.
export class UsuarioDto {
    constructor(usuario) {
        this.id = usuario.id ?? String(usuario._id);
        this.nome = usuario.nome;
        this.email = usuario.email;
        this.escopo = usuario.escopo ?? 'EMPRESA';
        this.empresaId = usuario.empresa ? String(usuario.empresa._id ?? usuario.empresa) : null;
        this.nivelAcesso = usuario.nivelAcesso; // Colaborador, Gestor
        this.perfil = usuario.perfil ?? (usuario.escopo === 'OPTEN_ADMIN' ? 'OPTEN_ADMIN' : (usuario.nivelAcesso === 'Gestor' ? 'ADMIN_EMPRESA' : 'TECNICO_CAMPO'));
        this.permissoes = resolverPermissoes(usuario);
        this.ativo = usuario.ativo ?? true;
        this.createdAt = usuario.createdAt;
    }
}

export default UsuarioDto;
